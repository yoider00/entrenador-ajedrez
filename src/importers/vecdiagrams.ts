/**
 * Libros en PDF cuyos diagramas son texto en una fuente de ajedrez Type3 (como los de
 * Quality Chess): se reconoce cada glifo por la huella de su dibujo, se arma la posición
 * de cada diagrama y se le une la solución que el libro da más adelante.
 */
import { Chess } from 'chess.js';
import { uid, type BookMove, type Chapter, type Study } from '../db';
import { VecPdf, type Inflate, type Run } from './vecpdf';

// Huellas de los glifos de la fuente de diagramas. Pieza + color de la casilla
// (l = clara, d = oscura); L y D son casillas vacías.
const PIECES: Record<string, string> = {
  '36628115': 'Rl', f2d41754: 'rl', '7a61aaaa': 'D', '0792a7eb': 'L', '2fbbcc1e': 'rd', '34304cfd': 'kd',
  c94c5603: 'pd', '2a163cf3': 'pl', '6af67799': 'nd', f6f873b9: 'Nd', '290358b5': 'Bl', '0619a950': 'bl',
  '37cdef72': 'Pd', '9e0c9964': 'Rd', c148eb64: 'Pl', f1f78ddf: 'Kd', '5dc71cf3': 'kl', '191bb641': 'qd',
  '70fda1e1': 'Qd', '1d94fcfa': 'ql', '273a60b3': 'Bd', ca6f4323: 'nl', ec3089eb: 'Nl', '84d682ad': 'Kl',
  f3f568f2: 'Ql', '8e1c5202': 'bd',
};
const DIGITS: Record<string, number> = {
  '6e671f3c': 1, e387537b: 2, ecd3f2cd: 3, f51ca9c9: 4, '7e47b995': 5, a573954d: 6, '8b31af04': 7, '9018ff72': 8, d547f22f: 9, '8657fbe5': 0,
};
/** Triángulos de turno: ▼ juegan negras, △ juegan blancas. */
const MARKS: Record<string, 'w' | 'b'> = { '8f4cd1fa': 'b', '422e0785': 'w' };
/** Glifo sin dibujo (o dibujo vacío): casilla vacía. */
const BLANK = new Set(['', '811c9dc5']);

export interface Diagram {
  n: number | null;
  page: number;
  /** Primera parte de un FEN: la colocación de las piezas. */
  place: string;
  mark: 'w' | 'b' | null;
}

const square = (g: string) => (BLANK.has(g) ? 'L' : PIECES[g]);

/**
 * Une trozos de una misma fila que el PDF escribió por separado: misma altura y
 * cuerpo, y lo bastante cerca como para ser el mismo tablero (10 casillas de ancho).
 */
function joinRuns(runs: Run[]): Run[] {
  const sorted = [...runs].sort((a, b) => b.y - a.y || a.x - b.x);
  const out: Run[] = [];
  for (const r of sorted) {
    const prev = out[out.length - 1];
    const end = prev ? prev.xs[prev.xs.length - 1] + prev.size : 0;
    if (prev && Math.abs(prev.y - r.y) < 0.5 && Math.abs(prev.size - r.size) < 0.5
      && r.x > end - prev.size * 0.6 && r.xs[r.xs.length - 1] - prev.xs[0] < prev.size * 10.5) {
      out[out.length - 1] = { ...prev, glyphs: [...prev.glyphs, ...r.glyphs], xs: [...prev.xs, ...r.xs], ws: [...prev.ws, ...r.ws] };
    } else out.push(r);
  }
  return out;
}

/**
 * Las 8 casillas de una fila del tablero, o null si el trozo no es una fila. El primer
 * glifo es el borde con el número de fila; cada casilla mide lo mismo que el cuerpo de
 * letra, y una casilla clara vacía puede no dibujarse (queda un hueco).
 */
function rankSquares(r: Run): string[] | null {
  if (r.glyphs.length < 2 || r.size < 8) return null;
  const sq: string[] = Array(8).fill('L');
  let pieces = 0;
  // Ancho de casilla: el avance de los glifos de casilla dibujados (todos miden lo mismo).
  const ws = r.ws.filter((w, k) => k > 0 && PIECES[r.glyphs[k]] && w > 0).sort((a, b) => a - b);
  const pitch = ws.length ? ws[ws.length >> 1] : r.size;
  for (let k = 1; k < r.glyphs.length; k++) {
    const pos = (r.xs[k] - r.xs[0]) / pitch;
    const i = Math.round(pos);
    if (Math.abs(pos - i) > 0.2) return null;
    if (i > 8) break; // borde derecho
    if (i < 1) return null;
    const s = square(r.glyphs[k]);
    if (!s) return null;
    sq[i - 1] = s;
    if (PIECES[r.glyphs[k]]) pieces++;
  }
  return pieces ? sq : null;
}

/** Diagramas de una página, en orden de lectura (columna izquierda y luego derecha). */
export function diagramsOnPage(runs: Run[], page: number): Diagram[] {
  runs = joinRuns(runs);
  const squares = new Map<Run, string[]>();
  for (const r of runs) { const sq = rankSquares(r); if (sq) squares.set(r, sq); }
  const rows = [...squares.keys()];
  rows.sort((a, b) => b.y - a.y);
  const used = new Set<Run>();
  const found: { x: number; top: number; bottom: number; ranks: string[][] }[] = [];
  for (const r of rows) {
    if (used.has(r)) continue;
    const chain = [r];
    for (const s of rows) {
      const last = chain[chain.length - 1];
      if (used.has(s) || chain.includes(s) || Math.abs(s.x - r.x) > 1.5) continue;
      const dy = last.y - s.y;
      if (dy > 0.5 * last.size && dy < 1.5 * last.size) chain.push(s);
    }
    for (let i = 0; i + 8 <= chain.length; i += 8) {
      const ranks = chain.slice(i, i + 8);
      ranks.forEach((k) => used.add(k));
      found.push({ x: r.x, top: ranks[0].y, bottom: ranks[7].y, ranks: ranks.map((k) => squares.get(k)!) });
    }
  }

  const out: Diagram[] = [];
  for (const d of found) {
    const place = d.ranks.map((rk) => rk.map((s) => (s === 'L' || s === 'D' ? '1' : s[0])).join('').replace(/1+/g, (m) => String(m.length))).join('/');

    const digits = runs
      .filter((r) => r.x < d.x && r.x > d.x - 45 && Math.abs(r.y - d.top) < 16 && r.glyphs.every((g) => g in DIGITS || BLANK.has(g)))
      .flatMap((r) => r.glyphs.map((g, k) => ({ g, x: r.xs[k] })))
      .filter((c) => c.g in DIGITS)
      .sort((a, b) => a.x - b.x)
      .map((c) => DIGITS[c.g]);
    const mark = runs.find((r) => r.x > d.x + 150 && r.x < d.x + 270 && r.y < d.top + 30 && r.y > d.bottom - 30 && r.glyphs.some((g) => g in MARKS));
    out.push({
      n: digits.length ? Number(digits.join('')) : null,
      page,
      place,
      mark: mark ? MARKS[mark.glyphs.find((g) => g in MARKS)!] : null,
      ...{ _x: d.x, _y: d.top },
    } as Diagram);
  }
  out.sort((a: any, b: any) => Number(a._x > 200) - Number(b._x > 200) || b._y - a._y);
  return out.map(({ n, page, place, mark }) => ({ n, page, place, mark }));
}

/** Lee todos los diagramas del PDF. Devuelve [] si el libro no es de este tipo. */
export async function readDiagrams(data: Uint8Array, inflate: Inflate, onPage?: (p: number, total: number) => void): Promise<Diagram[]> {
  const pdf = new VecPdf(data, inflate);
  const all: Diagram[] = [];
  let misses = 0;
  for (let p = 1; p <= pdf.pages.length; p++) {
    onPage?.(p, pdf.pages.length);
    const ds = diagramsOnPage(await pdf.runs(p), p);
    all.push(...ds);
    // Si en las primeras 60 páginas no aparece ningún diagrama, no es un libro de este tipo.
    if (!all.length && ++misses > 60) return [];
  }
  // Números ilegibles o cortados: se deducen por el orden.
  // También hay erratas en el propio libro (un 626 impreso como 262): si el número no
  // sigue al anterior pero el siguiente diagrama sí encaja con el orden, manda el orden.
  let prev = 0;
  all.forEach((d, i) => {
    const exp = prev + 1;
    const next = all[i + 1]?.n;
    if (d.n === null || (d.n !== exp && (String(exp).startsWith(String(d.n)) || d.n <= prev || d.n > prev + 10 || next === exp + 1))) d.n = exp;
    prev = d.n;
  });
  return all;
}

const FIG: Record<string, string> = { '¢': 'K', '£': 'Q', '¤': 'N', '¥': 'B', '¦': 'R', '♔': 'K', '♕': 'Q', '♘': 'N', '♗': 'B', '♖': 'R', '♚': 'K', '♛': 'Q', '♞': 'N', '♝': 'B', '♜': 'R' };
const SAN = /^([KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?|O-O-O|O-O|0-0-0|0-0)/;
const NUM = /^(\d{1,3})\.(\.\.|…)?(.*)$/;

export interface Solution { title: string; body: string }

/** Soluciones del libro: "N. Blancas – Negras, lugar año" seguido del texto. */
export function parseSolutions(text: string, numbers: Set<number>): Map<number, Solution> {
  const sols = new Map<number, Solution>();
  let cur: Solution | null = null;
  let last = 0;
  for (const line of text.split('\n')) {
    const h = line.match(/^\s*(\d{1,4})\.\s+(\S.*(?:\s?[–—]\s?|\s-\s).*)$/);
    if (h) {
      const n = Number(h[1]);
      if (numbers.has(n) && n > last && n <= last + 30 && !sols.has(n)) {
        cur = { title: h[2].trim(), body: '' };
        sols.set(n, cur);
        last = n;
        continue;
      }
    }
    if (cur) cur.body += line + '\n';
  }
  return sols;
}

/** Convierte el texto de una solución en la línea principal con sus comentarios. */
export function solutionLine(place: string, mark: 'w' | 'b' | null, body: string): { fen: string; moves: BookMove[] } {
  const text = body.replace(/[¢£¤¥¦♔♕♘♗♖♚♛♞♝♜]/g, (c) => FIG[c]).replace(/\s+/g, ' ').trim();
  const tokens = text.split(' ');
  // El triángulo del diagrama manda; sin él, el color de la primera jugada numerada. La
  // línea empieza en la primera jugada de ese color (antes puede haber amenazas del rival).
  const numbered = (t: string) => { const m = t.match(NUM); return m && SAN.test(m[3]) ? m : null; };
  const firstAny = tokens.findIndex((t) => numbered(t));
  const turn: 'w' | 'b' = mark ?? (firstAny >= 0 && numbered(tokens[firstAny])![2] ? 'b' : 'w');
  // Además tiene que ser legal desde el diagrama y no ser un error señalado ("34.Rg1??").
  const startsLine = (t: string) => {
    const m = numbered(t);
    if (!m || (m[2] ? 'b' : 'w') !== turn) return false;
    const san = m[3].match(SAN)![1];
    if (/\?/.test(m[3].slice(san.length)) && !/!/.test(m[3].slice(san.length))) return false;
    try { new Chess(`${place} ${turn} - - 0 1`).move(san.replace(/0/g, 'O')); return true; } catch { return false; }
  };
  // Si el libro descarta primero otra jugada ("24.Rab1 es mejor, pero…") y luego da la
  // buena con "!", se arranca en la marcada.
  const starts = tokens.map((t, i) => (startsLine(t) ? i : -1)).filter((i) => i >= 0);
  const firstMoveNo = starts.length ? tokens[starts[0]].match(NUM)![1] : '';
  const good = starts.find((i) => tokens[i].match(NUM)![1] === firstMoveNo && /!/.test(tokens[i]));
  const firstNum = good ?? (starts.length ? starts[0] : -1);
  const fen = `${place} ${turn} - - 0 1`;
  let chess: Chess;
  try { chess = new Chess(fen); } catch { return { fen, moves: [] }; }

  const moves: BookMove[] = [];
  const comments: string[][] = [[]];
  let expNum = firstNum >= 0 ? Number(tokens[firstNum].match(NUM)![1]) : 0;
  let expWhite = turn === 'w';
  // El libro intercala variantes ("40...Kxf8 41.Qb8+ Qe8") y luego retoma la línea
  // principal ("41.Qd5+"). Se sigue la numeración de la variante: cuando un número no
  // la continúa y coincide con el que toca en la línea principal, esta se retoma.
  let inVar = false;
  let varNum = 0;
  let varWhite = true;
  let lastWasMove = false;
  // Lo que puede seguir a la jugada: signos de valoración y puntuación.
  const ANNOT = /^[^A-Za-z0-9]*$/;
  const advanceVar = (num: number, white: boolean) => { varNum = white ? num : num + 1; varWhite = !white; };
  tokens.forEach((tok, i) => {
    if (firstNum >= 0 && i >= firstNum) {
      const m = tok.match(NUM);
      const part = m ? m[3] : tok;
      const sm = part.match(SAN);
      const rest = sm ? part.slice(sm[1].length) : '';
      // Sin número solo vale la respuesta de las negras pegada a la jugada blanca;
      // si no, es una casilla dentro del comentario ("el alfil de c4").
      const wasMove = lastWasMove;
      lastWasMove = false;
      if (sm && ANNOT.test(rest.replace(/mate$/, ''))) {
        const num = m ? Number(m[1]) : inVar ? varNum : expNum;
        const white = m ? !m[2] : inVar ? varWhite : expWhite;
        const continuesVar = inVar && num === varNum && white === varWhite;
        const fitsMain = num === expNum && white === expWhite;
        if (!m && !wasMove) {
          // casilla citada en el texto
        } else if (fitsMain && !continuesVar) {
          try {
            const mv = chess.move(sm[1].replace(/0/g, 'O'));
            moves.push({ san: mv.san });
            comments.push([]);
            if (!expWhite) expNum++;
            expWhite = !expWhite;
            inVar = false;
            lastWasMove = true;
            return;
          } catch {
            inVar = true;
            advanceVar(num, white);
            lastWasMove = true;
          }
        } else {
          inVar = true;
          advanceVar(num, white);
          lastWasMove = true;
        }
      }
    }
    comments[comments.length - 1].push(tok.replace(/†/g, '+').replace(/‡/g, '++'));
  });
  // El texto antes de la primera jugada explica esa jugada.
  // Lo que quede sin letras ni números ("□", "+–") son signos sueltos: no es un comentario.
  const clean = (ws: string[]) => {
    const t = ws.join(' ').replace(/\s+/g, ' ').replace(/^mate\b/, '').replace(/^[!?–+=\s]+/, '').trim();
    return /[A-Za-z0-9]/.test(t) ? t : '';
  };
  if (moves.length) {
    const pre = clean(comments[0]);
    moves.forEach((m, i) => {
      const c = clean(comments[i + 1]);
      const full = i === 0 && pre ? `${pre} ${c}`.trim() : c;
      if (full) m.comment = full;
    });
  }
  return { fen, moves };
}

/** Títulos de capítulos del índice ("1 Ejercicios fáciles 31"). */
function tocTitles(text: string): string[] {
  const out: string[] = [];
  for (const line of text.split('\n')) {
    const m = line.trim().match(/^(\d{1,2})\s+(.+?)\s+(\d{1,4})$/);
    if (m && Number(m[1]) === out.length + 1 && !/soluci|solution/i.test(m[2])) out.push(m[2]);
  }
  return out;
}

export interface VectorBook { chapters: Chapter[]; positions: number; withSolution: number }

/** Arma los capítulos: los diagramas se agrupan donde hay páginas sin diagramas entre medias. */
export function buildBook(diagrams: Diagram[], fullText: string, tocText: string): VectorBook {
  const numbers = new Set(diagrams.map((d) => d.n!));
  const sols = parseSolutions(fullText, numbers);
  const groups: Diagram[][] = [];
  let lastPage = -10;
  for (const d of diagrams) {
    if (d.page > lastPage + 1 || !groups.length) groups.push([]);
    groups[groups.length - 1].push(d);
    lastPage = d.page;
  }
  // Grupos muy pequeños (una página suelta) se unen al anterior.
  for (let i = groups.length - 1; i > 0; i--) if (groups[i].length < 12) { groups[i - 1].push(...groups[i]); groups.splice(i, 1); }
  const titles = tocTitles(tocText);
  let withSolution = 0;
  const chapters: Chapter[] = groups.map((g, i) => {
    const studies: Study[] = g.map((d) => {
      const sol = sols.get(d.n!);
      const { fen, moves } = solutionLine(d.place, d.mark, sol?.body ?? '');
      if (moves.length) withSolution++;
      return { id: uid(), title: `${d.n}. ${sol?.title ?? 'Ejercicio'}`, fen, moves, page: d.page };
    });
    const range = `${g[0].n}–${g[g.length - 1].n}`;
    return { id: uid(), title: titles.length === groups.length ? `${titles[i]} (${range})` : `Parte ${i + 1} (${range})`, studies };
  });
  return { chapters, positions: diagrams.length, withSolution };
}

/** Inflado con la API del navegador. */
export const browserInflate: Inflate = async (d) => {
  const run = async (fmt: CompressionFormat, bytes: Uint8Array) =>
    new Uint8Array(await new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream(fmt))).arrayBuffer());
  try { return await run('deflate', d); } catch { return run('deflate-raw', d.subarray(2)); }
};
