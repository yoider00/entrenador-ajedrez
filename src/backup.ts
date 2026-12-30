// Copias de seguridad: todos tus datos (libros con sus PDF, repaso, partidas, progreso y ajustes) en un archivo.
//
// Formato .ajedrez (binario, sin dependencias):
//   «EAJBK1\n» · 4 bytes (uint32 LE) con el tamaño de la cabecera · cabecera JSON · contenidos seguidos.
//   La cabecera dice, para cada clave guardada, dónde empieza su contenido, cuánto mide y cómo leerlo.
import { keys, get, set, clear } from './store';
import { current, MAIN } from './profiles';

const MAGIC = 'EAJBK1\n';
const FORMAT = 1;
const CHUNK = 8 * 1024 * 1024;

type EntryType = 'json' | 'blob' | 'bytes';
interface Entry { key: string; type: EntryType; mime?: string; offset: number; length: number }
interface Header {
  format: number;
  created: number;
  app: string;
  entries: Entry[];
  local: Record<string, string>;
  /** Resumen legible, para mostrarlo antes de restaurar. */
  summary: Summary;
}
export interface Summary { books: number; cards: number; games: number; activity: number; bytes: number }

interface DesktopBackup {
  saveDialog(name: string): Promise<string | null>;
  openDialog(): Promise<{ path: string; size: number } | null>;
  pickFolder(): Promise<string | null>;
  allowFolder(dir: string): Promise<boolean>;
  begin(file: string): Promise<number>;
  chunk(id: number, bytes: Uint8Array): Promise<void>;
  end(id: number, ok: boolean): Promise<number>;
  read(file: string, offset: number, length: number): Promise<Uint8Array>;
  prune(dir: string, prefix: string, keep: number): Promise<number>;
  reveal(p: string): Promise<void>;
}
/** API de la app de escritorio (no existe en el navegador de pruebas). */
export const desktopBackup = (): DesktopBackup | undefined => (window as any).desktop?.backup;

const enc = new TextEncoder();
const dec = new TextDecoder();
/** Claves de localStorage que no se copian: estado pasajero y la clave personal de Lichess. */
const SKIP_LOCAL = /^(rail:compact|lichess\.token)$/;
export const AUTO_KEY = 'backup.auto';
export interface AutoCfg { dir: string; every: number; last?: number; keep: number }
/** La copia automática solo existe en la app de escritorio (en el móvil no hay carpeta fija). */
export const autoCfg = (): AutoCfg | null => __MOBILE__ ? null : JSON.parse(localStorage.getItem(AUTO_KEY) ?? 'null');
export const lastBackupKey = 'backup.last';

/** Arma la copia completa como un Blob (los PDF no se copian a memoria: el Blob los referencia). */
export async function buildBackup(onStep?: (msg: string) => void): Promise<{ blob: Blob; summary: Summary }> {
  const parts: BlobPart[] = [];
  const entries: Entry[] = [];
  let offset = 0;
  const ks = (await keys()).map(String).sort();
  const summary: Summary = { books: 0, cards: 0, games: 0, activity: 0, bytes: 0 };
  for (let i = 0; i < ks.length; i++) {
    const key = ks[i];
    onStep?.(`Leyendo tus datos (${i + 1} de ${ks.length})…`);
    const v = await get(key);
    if (v === undefined) continue;
    let part: Blob | Uint8Array, type: EntryType, mime: string | undefined;
    if (v instanceof Blob) { part = v; type = 'blob'; mime = v.type; }
    else if (v instanceof ArrayBuffer || ArrayBuffer.isView(v)) { part = new Uint8Array(v instanceof ArrayBuffer ? v : v.buffer); type = 'bytes'; }
    else { part = enc.encode(JSON.stringify(v)); type = 'json'; }
    const length = part instanceof Blob ? part.size : part.byteLength;
    entries.push({ key, type, mime, offset, length });
    parts.push(part as BlobPart);
    offset += length;
    if (key === 'books' && Array.isArray(v)) summary.books = v.length;
    if (key === 'cards' && Array.isArray(v)) summary.cards = v.length;
    if ((key === 'bot-games' || key === 'my-games') && Array.isArray(v)) summary.games += v.length;
    if (key === 'history' && Array.isArray(v)) summary.activity = v.length;
  }
  const local: Record<string, string> = {};
  for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i)!; if (!SKIP_LOCAL.test(k)) local[k] = localStorage.getItem(k)!; }
  summary.bytes = offset;
  const header: Header = { format: FORMAT, created: Date.now(), app: 'Entrenador de Ajedrez', entries, local, summary };
  const hb = enc.encode(JSON.stringify(header));
  const len = new Uint8Array(4); new DataView(len.buffer).setUint32(0, hb.byteLength, true);
  return { blob: new Blob([enc.encode(MAGIC), len, hb, ...parts]), summary };
}

const slug = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'perfil';
/** Nombre base de las copias: el perfil principal conserva el de siempre. */
export const copyPrefix = () => (current().id === MAIN ? 'Entrenador-copia' : `Entrenador-${slug(current().name)}-copia`);
const autoPrefix = () => (current().id === MAIN ? 'Entrenador-auto' : `Entrenador-${slug(current().name)}-auto`);
export const backupName = (d = new Date(), prefix = copyPrefix()) =>
  `${prefix}-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}.ajedrez`;

/** Escribe la copia: en la app, por trozos a la ruta elegida; en el navegador, como descarga. */
export async function writeBackup(file: string | null, onStep?: (msg: string) => void): Promise<{ summary: Summary; size: number; file?: string }> {
  const { blob, summary } = await buildBackup(onStep);
  const api = desktopBackup();
  if (__MOBILE__) {
    await (window as any).desktop.shareBackup(blob, backupName(), onStep);
    localStorage.setItem(lastBackupKey, String(Date.now()));
    return { summary, size: blob.size };
  }
  if (!api || !file) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = backupName();
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    localStorage.setItem(lastBackupKey, String(Date.now()));
    return { summary, size: blob.size };
  }
  const id = await api.begin(file);
  let ok = false;
  try {
    for (let o = 0; o < blob.size; o += CHUNK) {
      onStep?.(`Guardando… ${Math.round((100 * o) / blob.size)} %`);
      await api.chunk(id, new Uint8Array(await blob.slice(o, o + CHUNK).arrayBuffer()));
    }
    ok = true;
  } finally {
    await api.end(id, ok);
  }
  localStorage.setItem(lastBackupKey, String(Date.now()));
  return { summary, size: blob.size, file };
}

/** Fuente de lectura: un archivo del disco (app) o un File elegido en el navegador. */
export type Source = { read(offset: number, length: number): Promise<Uint8Array>; size: number };
export const fileSource = (f: File): Source => ({ size: f.size, read: async (o, l) => new Uint8Array(await f.slice(o, o + l).arrayBuffer()) });
export const diskSource = (path: string, size: number): Source => ({ size, read: (o, l) => desktopBackup()!.read(path, o, l) });

/** Lee la cabecera y comprueba que el archivo es una copia válida y completa. */
export async function readHeader(src: Source): Promise<{ header: Header; base: number }> {
  const head = await src.read(0, MAGIC.length + 4);
  if (dec.decode(head.slice(0, MAGIC.length)) !== MAGIC) throw new Error('Este archivo no es una copia de seguridad del Entrenador de Ajedrez.');
  const hl = new DataView(head.buffer, head.byteOffset).getUint32(MAGIC.length, true);
  if (hl > 64 * 1024 * 1024) throw new Error('La copia está dañada (cabecera imposible).');
  const header: Header = JSON.parse(dec.decode(await src.read(MAGIC.length + 4, hl)));
  if (header.format > FORMAT) throw new Error('La copia es de una versión más nueva de la app. Actualiza la app para restaurarla.');
  const base = MAGIC.length + 4 + hl;
  const end = header.entries.reduce((m, e) => Math.max(m, e.offset + e.length), 0);
  if (base + end > src.size) throw new Error('La copia está incompleta: el archivo se cortó al guardarlo o al copiarlo.');
  return { header, base };
}

/** Sustituye todos los datos actuales por los de la copia. Lee y valida todo antes de borrar nada. */
export async function restoreBackup(src: Source, onStep?: (msg: string) => void): Promise<Summary> {
  const { header, base } = await readHeader(src);
  const values: [string, unknown][] = [];
  for (let i = 0; i < header.entries.length; i++) {
    const e = header.entries[i];
    onStep?.(`Leyendo la copia (${i + 1} de ${header.entries.length})…`);
    const bytes = await src.read(base + e.offset, e.length);
    if (bytes.byteLength !== e.length) throw new Error('La copia está incompleta.');
    values.push([e.key, e.type === 'json' ? JSON.parse(dec.decode(bytes)) : e.type === 'blob' ? new Blob([bytes as BlobPart], { type: e.mime ?? '' }) : bytes]);
  }
  onStep?.('Restaurando…');
  await clear();
  for (const [k, v] of values) {
    // La biblioteca es común: se suman los libros de la copia a los que ya hay, sin quitar los de otros perfiles.
    if (k === 'books' && Array.isArray(v)) {
      const now: { id: string }[] = (await get('books')) ?? [];
      const ids = new Set((v as { id: string }[]).map((b) => b.id));
      await set(k, [...(v as unknown[]), ...now.filter((b) => !ids.has(b.id))]);
    } else await set(k, v);
  }
  const keep = ['rail:compact', 'lichess.token', ...(header.local.theme ? [] : ['theme'])].map((k) => [k, localStorage.getItem(k)] as const);
  localStorage.clear();
  for (const [k, v] of Object.entries(header.local)) localStorage.setItem(k, v);
  for (const [k, v] of keep) if (v !== null) localStorage.setItem(k, v);
  return header.summary;
}

/** Copia automática: si toca, la hace en la carpeta elegida y deja solo las más recientes. */
export async function autoBackupIfDue(): Promise<string | null> {
  const cfg = autoCfg();
  const api = desktopBackup();
  if (!cfg || !api) return null;
  if (cfg.last && Date.now() - cfg.last < cfg.every * 86_400_000) return null;
  if (!(await api.allowFolder(cfg.dir))) return null;
  const sep = /[\\/]$/.test(cfg.dir) ? '' : '\\';
  const pre = autoPrefix();
  const file = `${cfg.dir}${sep}${backupName(new Date(), pre)}`;
  await writeBackup(file);
  await api.prune(cfg.dir, `${pre}-`, cfg.keep);
  localStorage.setItem(AUTO_KEY, JSON.stringify({ ...cfg, last: Date.now() }));
  return file;
}

export const fmtBytes = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : n < 1024 ** 3 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${(n / 1024 ** 3).toFixed(2)} GB`);
