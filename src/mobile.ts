// Puente del móvil: da a la app lo que en Windows hace Electron (red, enlaces, copias) y el botón Atrás de Android.
import { CapacitorHttp, registerPlugin } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import type { Puzzle } from './db';
import './mobile.css';

const HOSTS = ['lichess.org', 'api.chess.com', 'tablebase.lichess.org', 'explorer.lichess.org'];

/** Consulta sin límites de CORS, solo a los mismos servidores que permite la app de Windows. */
async function netGet(url: string, accept?: string, token?: string) {
  const u = new URL(url);
  if (u.protocol !== 'https:' || !HOSTS.includes(u.hostname)) return { ok: false, status: 403, text: '' };
  try {
    const headers: Record<string, string> = { Accept: accept || '*/*', 'User-Agent': `EntrenadorAjedrez/${__APP_VERSION__} (+https://github.com/yoider00/entrenador-ajedrez)` };
    if (token && u.hostname === 'explorer.lichess.org') headers.Authorization = `Bearer ${token}`;
    const r = await CapacitorHttp.get({ url: u.toString(), headers, responseType: 'text', connectTimeout: 15000, readTimeout: 60000 });
    const ok = r.status >= 200 && r.status < 300;
    // Capacitor convierte por su cuenta las respuestas JSON en objetos.
    return { ok, status: r.status, text: ok ? (typeof r.data === 'string' ? r.data : JSON.stringify(r.data)) : '' };
  } catch {
    return { ok: false, status: 0, text: '' };
  }
}

const base64 = (b: Blob) => new Promise<string>((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
  r.onerror = () => reject(r.error);
  r.readAsDataURL(b);
});

/** Escribe la copia en un archivo temporal y abre «Compartir» para guardarla en Drive, Archivos, etc. */
async function shareBackup(blob: Blob, name: string, onStep?: (msg: string) => void) {
  const at = { path: `copias/${name}`, directory: Directory.Cache };
  // Las copias anteriores ya se compartieron: no hace falta que ocupen sitio.
  await Filesystem.rmdir({ path: 'copias', directory: Directory.Cache, recursive: true }).catch(() => { /* aún no existe */ });
  const step = 3 * 1024 * 1024; // múltiplo de 3 para que los trozos en base64 encajen
  await Filesystem.writeFile({ ...at, data: await base64(blob.slice(0, step)), recursive: true });
  for (let o = step; o < blob.size; o += step) {
    onStep?.(`Guardando… ${Math.round((100 * o) / blob.size)} %`);
    await Filesystem.appendFile({ ...at, data: await base64(blob.slice(o, o + step)) });
  }
  const { uri } = await Filesystem.getUri(at);
  try { await Share.share({ title: name, files: [uri] }); } catch { throw new Error('No se guardó la copia: cerraste la ventana de compartir.'); }
}

/** Los problemas que vienen dentro de la app. */
async function bundledPuzzles(): Promise<Puzzle[]> {
  const rows: [string, string, string, number, string, string][] = await (await fetch('./puzzles.json')).json();
  return rows.map(([id, fen, moves, rating, themes, link]) => ({
    id, fen, moves: moves.split(' '), rating, themes: themes ? themes.split(' ') : [], url: link ? `https://lichess.org/${link}` : '',
  }));
}

(window as any).desktop = {
  netGet, shareBackup, bundledPuzzles,
  openExternal: (url: string) => (/^https:\/\//.test(url) ? Browser.open({ url }) : Promise.resolve()),
};

// La pantalla no se apaga mientras piensas una jugada (hasta 8 minutos sin tocar) ni mientras se lee un libro.
const Pantalla = registerPlugin<{ mantener(o: { on: boolean }): Promise<void> }>('Pantalla');
let touched = Date.now();
let awake = false;
const checkAwake = () => {
  const on = Date.now() - touched < 8 * 60_000 || !!document.querySelector('[data-busy]');
  if (on !== awake) { awake = on; Pantalla.mantener({ on }).catch(() => { /* sin plugin: se apaga como siempre */ }); }
};
document.addEventListener('pointerdown', () => { touched = Date.now(); checkAwake(); }, true);
setInterval(checkAwake, 20_000);
checkAwake();

/** Botón Atrás: cierra lo que esté abierto, vuelve dentro de la pantalla, luego a Inicio y al final deja la app. */
export function setupBack(goHome: () => void) {
  App.addListener('backButton', () => {
    const open = document.querySelector('.modal-back, .pm, .promo-pick');
    if (open) { document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return; }
    const page = document.getElementById('page')!;
    const back = page.querySelector<HTMLElement>('.back, .eg-back');
    if (back && back.offsetParent) back.click();
    else if (page.dataset.view !== 'home') goHome();
    else App.minimizeApp();
  });
}
