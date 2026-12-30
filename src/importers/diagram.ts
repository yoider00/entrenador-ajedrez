// Reconocimiento de diagramas impresos.
// Cada libro usa siempre el mismo dibujo de piezas, así que la app aprende de tus
// correcciones: guarda la "huella" de cada casilla confirmada y compara las nuevas con ellas.
import type { Template } from '../db';

const SIZE = 32; // cada casilla se reduce a 32×32 en escala de grises
const MARGIN = 0.1; // ignora el borde de la casilla para no confundir las líneas del tablero
const GRID = 6; // la huella es una rejilla 6×6 de "cantidad de tinta": tolera pequeños desplazamientos
const MAX_PER_LABEL = 16;

export type SquareLabel = string; // 'e' vacía, o 'wK', 'bP'...

/** Huellas de las 64 casillas (de a8 a h1, fila a fila) del recorte. */
export function squareVectors(src: HTMLCanvasElement, rect: { x: number; y: number; w: number; h: number }): number[][] {
  const tmp = document.createElement('canvas');
  tmp.width = SIZE * 8; tmp.height = SIZE * 8;
  const ctx = tmp.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, rect.x, rect.y, rect.w, rect.h, 0, 0, SIZE * 8, SIZE * 8);
  const img = ctx.getImageData(0, 0, SIZE * 8, SIZE * 8).data;
  const gray = new Float32Array(SIZE * SIZE * 64);
  for (let p = 0; p < gray.length; p++) gray[p] = (img[p * 4] * 0.299 + img[p * 4 + 1] * 0.587 + img[p * 4 + 2] * 0.114) / 255;
  // Ajuste de contraste de todo el diagrama: páginas más claras u oscuras se comparan igual.
  const sorted = Array.from(gray).sort((a, b) => a - b);
  const lo = sorted[Math.floor(sorted.length * 0.02)];
  const hi = sorted[Math.floor(sorted.length * 0.98)];
  const span = Math.max(0.05, hi - lo);
  const ink = (g: number) => 1 - Math.min(1, Math.max(0, (g - lo) / span));

  const out: number[][] = [];
  const m = Math.round(SIZE * MARGIN);
  const inner = SIZE - 2 * m;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cells = new Array(GRID * GRID).fill(0);
      const counts = new Array(GRID * GRID).fill(0);
      let solid = 0; let total = 0;
      for (let y = 0; y < inner; y++) {
        for (let x = 0; x < inner; x++) {
          const v = ink(gray[(r * SIZE + m + y) * SIZE * 8 + (c * SIZE + m + x)]);
          const k = Math.min(GRID - 1, Math.floor((y / inner) * GRID)) * GRID + Math.min(GRID - 1, Math.floor((x / inner) * GRID));
          cells[k] += v; counts[k]++;
          if (v > 0.7) solid++;
          total++;
        }
      }
      const vec = cells.map((v, k) => v / counts[k]);
      // Proporción de tinta sólida: separa las piezas negras (rellenas) de las blancas (contorno).
      const solidRatio = solid / total;
      for (let i = 0; i < 6; i++) vec.push(solidRatio * 2);
      out.push(vec);
    }
  }
  return out;
}

function distance(a: number[], b: number[]) {
  if (a.length !== b.length) return Infinity;
  let s = 0;
  for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) ** 2;
  return s / a.length;
}

/** Distancia de cada casilla a una casilla vacía típica de su mismo color en este diagrama. */
function emptiness(vectors: number[][]): number[] {
  const d = new Array(64).fill(0);
  for (const parity of [0, 1]) {
    const idx = [...Array(64).keys()].filter((i) => (Math.floor(i / 8) + (i % 8)) % 2 === parity);
    const len = vectors[idx[0]].length;
    const median = Array.from({ length: len }, (_, k) => {
      const col = idx.map((i) => vectors[i][k]).sort((a, b) => a - b);
      return col[Math.floor(col.length * 0.25)]; // la mayoría de casillas vacías tienen menos tinta
    });
    for (const i of idx) d[i] = distance(vectors[i], median);
  }
  return d;
}

/** Propone una etiqueta para cada casilla. Sin ejemplos, solo distingue vacías de ocupadas. */
export function classify(vectors: number[][], templates: Template[]): { labels: SquareLabel[]; unsure: boolean[] } {
  const labels: SquareLabel[] = []; const unsure: boolean[] = [];
  const empt = emptiness(vectors);
  const usable = templates.filter((t) => t.vec.length === vectors[0].length);
  vectors.forEach((v, i) => {
    if (usable.length === 0) {
      labels.push('e');
      unsure.push(empt[i] > 0.01); // probablemente hay una pieza
      return;
    }
    // Vecino más cercano entre los ejemplos; la duda se mide contra la mejor etiqueta distinta.
    const bestByLabel = new Map<string, number>();
    for (const t of usable) {
      const d = distance(v, t.vec);
      if (d < (bestByLabel.get(t.label) ?? Infinity)) bestByLabel.set(t.label, d);
    }
    if (!bestByLabel.has('e')) bestByLabel.set('e', empt[i]);
    const ranked = [...bestByLabel.entries()].sort((a, b) => a[1] - b[1]);
    const [best, bestD] = ranked[0];
    const second = ranked[1]?.[1] ?? Infinity;
    labels.push(best);
    unsure.push(best !== 'e' && (bestD > 0.02 || bestD > second * 0.6));
  });
  return { labels, unsure };
}

/** Añade las casillas confirmadas a los ejemplos del libro. */
export function learn(templates: Template[], vectors: number[][], labels: SquareLabel[]): Template[] {
  const next = [...templates];
  vectors.forEach((v, i) => {
    const label = labels[i];
    // No repitas ejemplos casi idénticos.
    if (next.some((t) => t.label === label && distance(t.vec, v) < 0.0008)) return;
    next.push({ label, vec: v.map((x) => Math.round(x * 1000) / 1000) });
    const same = next.filter((t) => t.label === label);
    if (same.length > MAX_PER_LABEL) next.splice(next.indexOf(same[0]), 1);
  });
  return next;
}

const ORDER = 'abcdefgh';
/** Etiquetas (a8…h1) → posición FEN. */
export function labelsToFen(labels: SquareLabel[], whiteToMove: boolean): string {
  const rows: string[] = [];
  for (let r = 0; r < 8; r++) {
    let row = ''; let empty = 0;
    for (let c = 0; c < 8; c++) {
      const l = labels[r * 8 + c];
      if (!l || l === 'e') { empty++; continue; }
      if (empty) { row += empty; empty = 0; }
      row += l[0] === 'w' ? l[1].toUpperCase() : l[1].toLowerCase();
    }
    if (empty) row += empty;
    rows.push(row);
  }
  return `${rows.join('/')} ${whiteToMove ? 'w' : 'b'} - - 0 1`;
}

export function fenToLabels(fen: string): SquareLabel[] {
  const out: SquareLabel[] = [];
  for (const row of fen.split(' ')[0].split('/')) {
    for (const ch of row) {
      if (/\d/.test(ch)) for (let i = 0; i < Number(ch); i++) out.push('e');
      else out.push((ch === ch.toUpperCase() ? 'w' : 'b') + ch.toUpperCase());
    }
  }
  return out;
}

export const squareName = (i: number) => `${ORDER[i % 8]}${8 - Math.floor(i / 8)}`;
