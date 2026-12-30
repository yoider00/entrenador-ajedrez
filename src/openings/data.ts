// Catálogo de aperturas: carga la base de Lichess (public/openings.json) y la agrupa por familias.
import { familyEs, familyKey, nameEs, variationEs } from './names';
import { GUIDES, guideFor, type Guide } from './guide';

export interface OpeningLine {
  eco: string;
  /** Nombre en inglés, tal como viene en la base. */
  name: string;
  es: string;
  /** Nombre de la variante sin la familia. */
  variation: string;
  sans: string[];
}

export type GroupId = 'open' | 'semi' | 'closed' | 'indian' | 'flank';

export const GROUPS: { id: GroupId; title: string; chip: string; hint: string }[] = [
  { id: 'open', title: 'Abiertas', chip: 'Abiertas', hint: '1.e4 e5' },
  { id: 'semi', title: 'Semiabiertas', chip: 'Semiabiertas', hint: '1.e4 y otra respuesta' },
  { id: 'closed', title: 'Cerradas', chip: 'Cerradas', hint: '1.d4 d5' },
  { id: 'indian', title: 'Indias y otras contra 1.d4', chip: 'Indias', hint: '1.d4 Nf6 y demás' },
  { id: 'flank', title: 'De flanco', chip: 'De flanco', hint: '1.c4, 1.Nf3, 1.f4…' },
];

export interface Family {
  key: string;
  es: string;
  lines: OpeningLine[];
  /** La línea más corta: la que define la familia. */
  main: OpeningLine;
  eco: string;
  group: GroupId;
  guide?: Guide;
}

function groupOf(sans: string[]): GroupId {
  const [w, b] = sans;
  if (w === 'e4') return b === 'e5' ? 'open' : 'semi';
  if (w === 'd4') return b === 'd5' ? 'closed' : 'indian';
  return 'flank';
}

let cache: Promise<Family[]> | null = null;

export function loadOpenings(): Promise<Family[]> {
  cache ??= fetch(new URL('./openings.json', location.href).href)
    .then((r) => { if (!r.ok) throw new Error(`No se pudo leer la base de aperturas (${r.status})`); return r.json(); })
    .then((data: { lines: [string, string, string][] }) => {
      const byKey = new Map<string, OpeningLine[]>();
      for (const [eco, name, pgn] of data.lines) {
        const line: OpeningLine = { eco, name, es: nameEs(name), variation: variationEs(name), sans: pgn.split(' ') };
        const k = familyKey(name);
        (byKey.get(k) ?? byKey.set(k, []).get(k)!).push(line);
      }
      const families: Family[] = [];
      for (const [key, lines] of byKey) {
        lines.sort((a, b) => a.sans.length - b.sans.length || a.name.localeCompare(b.name));
        const main = lines[0];
        const ecos = [...new Set(lines.map((l) => l.eco))].sort();
        families.push({
          key, es: familyEs(key), lines, main,
          eco: ecos.length > 1 ? `${ecos[0]}–${ecos[ecos.length - 1]}` : ecos[0],
          group: groupOf(main.sans),
          guide: GUIDES[key],
        });
      }
      // Primero las que tienen guía y más variantes: son las que se juegan.
      families.sort((a, b) => Number(!!b.guide) - Number(!!a.guide) || b.lines.length - a.lines.length);
      return families;
    })
    .catch((e) => { cache = null; throw e; });
  return cache;
}

/** Guía de una línea: la de su variante si existe; si no, la de su familia. */
export const lineGuide = (line: OpeningLine) => guideFor(line.name, familyKey(line.name));

export interface VarNode {
  /** Nombre de la variante (primer tramo tras la familia). */
  title: string;
  /** Línea que define el grupo (la más corta). */
  head: OpeningLine;
  /** Sublíneas del grupo, sin la cabeza. */
  rest: OpeningLine[];
}

/** Agrupa las líneas de una familia por su primera variante: «Najdorf», «Dragón»… */
export function variationTree(f: Family): VarNode[] {
  const groups = new Map<string, OpeningLine[]>();
  for (const l of f.lines) {
    const first = l.variation.split(', ')[0];
    (groups.get(first) ?? groups.set(first, []).get(first)!).push(l);
  }
  const nodes = [...groups].map(([title, ls]) => ({ title, head: ls[0], rest: ls.slice(1) }));
  // La línea principal primero; luego por orden de jugadas.
  return nodes.sort((a, b) => Number(b.title === 'Línea principal') - Number(a.title === 'Línea principal')
    || a.head.sans.length - b.head.sans.length || a.title.localeCompare(b.title));
}

/** Búsqueda sin acentos ni mayúsculas. */
export const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function matches(f: Family, q: string): boolean {
  if (!q) return true;
  const t = fold(q);
  return fold(f.es).includes(t) || fold(f.key).includes(t) || f.eco.toLowerCase().includes(t)
    || f.lines.some((l) => fold(l.es).includes(t) || fold(l.name).includes(t) || l.eco.toLowerCase() === t);
}

export interface BookInfo {
  /** Cuántas jugadas seguidas de la partida aparecen en la base (desde el principio). */
  depth: number;
  /** La línea con nombre más larga que la partida sigue entera. */
  line?: OpeningLine;
  family?: Family;
}

let prefixes: Set<string> | null = null;

/** Apertura de una partida y hasta dónde llega la teoría conocida. */
export async function bookInfo(sans: string[]): Promise<BookInfo> {
  const families = await loadOpenings();
  if (!prefixes) {
    prefixes = new Set();
    for (const f of families) for (const l of f.lines) for (let i = 1; i <= l.sans.length; i++) prefixes.add(l.sans.slice(0, i).join(' '));
  }
  let depth = 0;
  while (depth < sans.length && prefixes.has(sans.slice(0, depth + 1).join(' '))) depth++;
  let line: OpeningLine | undefined;
  let family: Family | undefined;
  for (const f of families) for (const l of f.lines) {
    if (l.sans.length <= depth && (!line || l.sans.length > line.sans.length) && l.sans.every((m, i) => sans[i] === m)) { line = l; family = f; }
  }
  return { depth, line, family };
}
