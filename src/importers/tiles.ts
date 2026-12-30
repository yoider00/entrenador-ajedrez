// Reconocimiento de las piezas de todos los diagramas de un libro escaneado.
// Cada libro imprime siempre las mismas figuras, así que las casillas se agrupan
// por parecido: con poner nombre a cada grupo una vez, se leen todos los diagramas.
import type { Rect } from './boards';

import { TILE, clusterFine, fineEmpty, inferredFine, looksEmptyFine, type FineCluster } from './tiles-fine';
export { TILE };
const MARGIN = 0.08;

export interface BoardTiles {
  page: number;
  rect: Rect;
  /** Tamaño de la imagen de la página en la que se midió rect. */
  pageSize: { w: number; h: number };
  /** 64 casillas de a8 a h1: tinta 0..1, TILE×TILE (vacías: sin datos). */
  tiles: Float32Array[];
  /** Casilla vacía. */
  empty: boolean[];
  /** Lo mismo para la agrupación fina (tiles-fine.ts). */
  fine: { empty: boolean[]; bg: Float32Array[] };
  /** Paridad de las casillas oscuras de este tablero (0 o 1). */
  dark: number;
  /** El tablero en color, pequeño (JPEG), para enseñar las casillas tal como se ven en el libro. */
  thumb?: string;
}

/** Paridad de una casilla: 0 para a8, 1 para b8… */
export const parityOf = (sq: number) => (Math.floor(sq / 8) + (sq % 8)) % 2;

/** Recorta las 64 casillas de un tablero de la imagen en gris (0..255). */
export function cutTiles(gray: Uint8ClampedArray, w: number, r: Rect): { tiles: Float32Array[]; empty: boolean[]; dark: number; fine: { empty: boolean[]; bg: Float32Array[] } } {
  const cell = r.w / 8;
  const tiles: Float32Array[] = [];
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const t = new Float32Array(TILE * TILE);
      const x0 = r.x + col * cell + cell * MARGIN; const y0 = r.y + row * cell + cell * MARGIN;
      const span = cell * (1 - 2 * MARGIN);
      for (let ty = 0; ty < TILE; ty++) {
        for (let tx = 0; tx < TILE; tx++) {
          // media de un bloque de píxeles
          const ax = Math.floor(x0 + (tx / TILE) * span); const bx = Math.max(ax + 1, Math.floor(x0 + ((tx + 1) / TILE) * span));
          const ay = Math.floor(y0 + (ty / TILE) * span); const by = Math.max(ay + 1, Math.floor(y0 + ((ty + 1) / TILE) * span));
          let s = 0; let n = 0;
          for (let y = ay; y < by; y++) for (let x = ax; x < bx; x++) { s += gray[y * w + x]; n++; }
          t[ty * TILE + tx] = 1 - s / n / 255;
        }
      }
      tiles.push(t);
    }
  }
  // Las casillas oscuras son las de la paridad con más tinta (mediana: resiste a las piezas).
  const med = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1];
  const level = [0, 1].map((p) => med(tiles.flatMap((t, i) => (parityOf(i) === p ? [mean(t)] : []))));
  const dark = level[1] >= level[0] ? 1 : 0;
  const empty = tiles.map((t, i) => inkOf(pieceFeature(t, parityOf(i) === dark)) < EMPTY);
  return { tiles, empty, dark, fine: fineEmpty(tiles) };
}

const mean = (a: Float32Array) => { let s = 0; for (const v of a) s += v; return s / a.length; };

/** Suaviza una casilla con una ventana de 3×3: borra el rayado fino y el grano del escaneo. */
function smooth(t: Float32Array): Float32Array {
  const out = new Float32Array(t.length);
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      let s = 0; let n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const yy = y + dy; const xx = x + dx;
        if (yy < 0 || xx < 0 || yy >= TILE || xx >= TILE) continue;
        s += t[yy * TILE + xx]; n++;
      }
      out[y * TILE + x] = s / n;
    }
  }
  return out;
}

/** Fondo de la casilla: la mediana de su borde, donde casi nunca llega la figura. */
function edgeLevel(t: Float32Array): number {
  const v: number[] = [];
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) if (x < 2 || y < 2 || x >= TILE - 2 || y >= TILE - 2) v.push(t[y * TILE + x]);
  v.sort((a, b) => a - b);
  return v[v.length >> 1];
}

/**
 * Huella de la figura: lo que se aparta del fondo de su propia casilla.
 * En las claras cuenta la tinta de más. En las oscuras, lo que es más claro que el fondo
 * (el cuerpo de las blancas, el contorno y los detalles de las negras) y lo que es
 * bastante más oscuro (las negras sobre un gris): el rayado de cada casilla oscura
 * cambia de un diagrama a otro y no debe contar como figura.
 */
export function pieceFeature(tile: Float32Array, dark: boolean): Float32Array {
  const s = smooth(tile);
  const bg = edgeLevel(s);
  const f = new Float32Array(s.length);
  for (let y = 1; y < TILE - 1; y++) {
    for (let x = 1; x < TILE - 1; x++) {
      const k = y * TILE + x;
      f[k] = dark ? Math.max(0, bg - s[k]) + Math.max(0, s[k] - bg - DARKER) : Math.max(0, s[k] - bg);
    }
  }
  return f;
}

/** Cuánto más oscuro que el fondo tiene que ser algo en una casilla oscura para contar como figura. */
const DARKER = 0.15;

/** Distancia entre huellas admitiendo un desplazamiento de un píxel en cada dirección. */
// Primero sin desplazar: casi siempre es el mejor y permite abandonar pronto los demás.
const SHIFTS = [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [-1, 1], [1, -1]];
/** `bound`: no interesa saber cuánto pasa de ahí; se deja de calcular en cuanto se supera. */
const dist = (a: Float32Array, b: Float32Array, bound = Infinity) => {
  let best = bound;
  for (const [dx, dy] of SHIFTS) {
    const n = (TILE - Math.abs(dx)) * (TILE - Math.abs(dy));
    const limit = best * n;
    let s = 0;
    rows: for (let y = Math.max(0, dy); y < Math.min(TILE, TILE + dy); y++) {
      for (let x = Math.max(0, dx); x < Math.min(TILE, TILE + dx); x++) {
        const d = a[y * TILE + x] - b[(y - dy) * TILE + (x - dx)];
        s += d * d;
      }
      if (s >= limit) break rows;
    }
    if (s < limit) best = s / n;
  }
  return best;
};

export interface Cluster extends FineCluster {
  /** Con qué agrupación se formó: 'fine' (tiles-fine.ts) o 'scan' (la de aquí). */
  mode: 'fine' | 'scan';
  id: number;
  parity: number;
  /** Casilla oscura (1) o clara (0) del tablero. */
  dark: boolean;
  /** Huella media del grupo. */
  centroid: Float32Array;
  /** Huella de la primera casilla: todas las del grupo se le parecen. */
  seed: Float32Array;
  seedEnergy: number;
  /** Diferencia relativa admitida en este libro para este color de casilla. */
  limit: number;
  /** Una casilla del grupo, para enseñarla. */
  sample: Float32Array;
  /** Dónde está esa casilla. */
  sampleAt?: { board: number; square: number };
  members: { board: number; square: number }[];
  label?: string; // 'wK', 'bP'… o 'x' que no es una figura
}

const EMPTY = 0.04;
/** Y la diferencia sin relativizar tampoco puede ser grande (claras, oscuras): en un escaneo malo el margen relativo sale muy ancho. */
const ABSOLUTE = [0.03, 0.02];
const energy = (a: Float32Array) => { let s = 0; for (const v of a) s += v * v; return s / a.length; };
/**
 * Diferencia relativa entre dos huellas: la distancia al lado de la tinta de las dos.
 * Así no depende del contraste de cada libro, y una mancha suelta no se parece a una figura.
 * `bound`: no interesa saber cuánto pasa de ahí.
 */
const relDist = (a: Float32Array, ea: number, b: Float32Array, eb: number, bound = Infinity) => {
  const scale = Math.max(1e-6, ea + eb);
  const limit = bound * scale;
  const d = dist(a, b, limit);
  // Sin mejora sobre el límite: nada (dividir de vuelta podría quedar una pizca por debajo).
  return d < limit ? d / scale : Infinity;
};

interface Feature { f: Float32Array; e: number; dark: boolean; board: number; square: number }

/**
 * Cuánto se parecen dos casillas con la misma figura en este libro: la distancia de cada
 * casilla a su vecina más parecida, en una muestra. Un libro digital repite las figuras
 * idénticas; un escaneo con grano o rayado, no tanto.
 */
function sameFigureLimit(feats: Feature[]): number {
  if (feats.length < 2) return 0.08;
  const pick = (n: number) => Array.from({ length: Math.min(n, feats.length) }, (_, k) => feats[Math.floor((k * feats.length) / Math.min(n, feats.length))]);
  const sample = pick(150); const pool = pick(1500);
  const near = sample.map((a) => {
    let best = Infinity;
    for (const b of pool) if (b !== a) best = Math.min(best, relDist(a.f, a.e, b.f, b.e, best));
    return best;
  }).sort((x, y) => x - y);
  const q75 = near[Math.floor(near.length * 0.75)];
  return Math.min(0.5, Math.max(0.04, q75 * 8));
}

/**
 * Agrupa las casillas ocupadas de todos los tableros por parecido. Primero con la
 * agrupación fina; si el libro tiene tanto grano que se dispersa, con la de escaneos.
 */
export function clusterTiles(boards: BoardTiles[]): Cluster[] {
  const fine = clusterFine(boards, FINE_CAP);
  if (fine) return fine.map((c) => Object.assign(c, { mode: 'fine' as const, dark: false, limit: 0, seed: c.centroid, seedEnergy: 0 }));
  return clusterScan(boards);
}

/** Más grupos que esto con la agrupación fina: el escaneo es demasiado ruidoso para ella. */
const FINE_CAP = 500;

function clusterScan(boards: BoardTiles[]): Cluster[] {
  const feats: Feature[] = [];
  boards.forEach((b, bi) => b.tiles.forEach((tile, sq) => {
    if (b.empty[sq]) return;
    const dark = parityOf(sq) === b.dark;
    const f = pieceFeature(tile, dark);
    feats.push({ f, e: energy(f), dark, board: bi, square: sq });
  }));
  const limits = [false, true].map((dark) => sameFigureLimit(feats.filter((x) => x.dark === dark)));
  const clusters: Cluster[] = [];
  for (const t of feats) {
    const limit = limits[+t.dark];
    // Se compara con la primera casilla de cada grupo, no con la media: así un grupo no va
    // derivando poco a poco hacia otra figura.
    let best: Cluster | null = null; let bestD = limit;
    for (const c of clusters) {
      if (c.dark !== t.dark) continue;
      const d = relDist(t.f, t.e, c.seed, c.seedEnergy, bestD);
      if (d < bestD && d * (t.e + c.seedEnergy) < ABSOLUTE[+t.dark]) { bestD = d; best = c; }
    }
    if (best) {
      const n = best.members.length;
      for (let k = 0; k < t.f.length; k++) best.centroid[k] = (best.centroid[k] * n + t.f[k]) / (n + 1);
      best.members.push({ board: t.board, square: t.square });
    } else {
      clusters.push({ mode: 'scan', id: clusters.length, parity: parityOf(t.square), dark: t.dark, limit, centroid: Float32Array.from(t.f), seed: t.f, seedEnergy: t.e, sample: boards[t.board].tiles[t.square], members: [{ board: t.board, square: t.square }] });
    }
  }
  clusters.sort((a, b) => b.members.length - a.members.length);
  clusters.forEach((c, i) => {
    c.id = i;
    // Muestra: la casilla más típica del grupo (la más cercana a la media), no la primera que llegó.
    let bestD = Infinity;
    const step = Math.max(1, Math.floor(c.members.length / 60));
    for (let k = 0; k < c.members.length; k += step) {
      const m = c.members[k];
      const b = boards[m.board];
      const d = dist(pieceFeature(b.tiles[m.square], c.dark), c.centroid);
      if (d < bestD) { bestD = d; c.sample = b.tiles[m.square]; c.sampleAt = m; }
    }
  });
  return clusters;
}

/** Grupo sin figura: su huella apenas se aparta del fondo de la casilla. */
export function looksEmpty(c: Cluster, limit = EMPTY * 1.25): boolean {
  if (c.mode === 'fine') return looksEmptyFine(c);
  return inkOf(c.centroid) < limit;
}

/** Tinta media de una huella, sin contar el borde (donde se cuela la línea del marco). */
function inkOf(f: Float32Array): number {
  let m = 0; let n = 0;
  for (let y = 3; y < TILE - 3; y++) for (let x = 3; x < TILE - 3; x++) { m += f[y * TILE + x]; n++; }
  return m / n;
}

/** Etiqueta de un grupo sin nombre: la del grupo con nombre más parecido, si se parece lo bastante. */
export function inferredLabel(c: Cluster, clusters: Cluster[]): string | undefined {
  if (c.label) return c.label;
  if (c.mode === 'fine') return inferredFine(c, clusters);
  let best: Cluster | null = null; let bestD = Infinity;
  for (const o of clusters) {
    if (!o.label || o.dark !== c.dark) continue;
    const d = relDist(c.centroid, energy(c.centroid), o.centroid, energy(o.centroid), bestD);
    if (d < bestD) { bestD = d; best = o; }
  }
  if (best && bestD < c.limit * 1.5) return best.label;
  // Poca tinta y nada parecido con nombre: una casilla vacía con suciedad del escaneo.
  if (inkOf(c.centroid) < EMPTY * 2) return 'x';
  return undefined;
}

/** Etiquetas de cada tablero a partir de los grupos con nombre. */
export function boardLabels(boards: BoardTiles[], clusters: Cluster[]): string[][] {
  const out = boards.map((b) => b.empty.map(() => 'e'));
  for (const c of clusters) {
    const label = inferredLabel(c, clusters) ?? '?';
    for (const m of c.members) out[m.board][m.square] = label === 'x' ? 'e' : label;
  }
  return out;
}

/** Imagen de una casilla para mostrarla al usuario. */
export function tileImage(t: Float32Array, scale = 3): string {
  const c = document.createElement('canvas');
  c.width = TILE * scale; c.height = TILE * scale;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(TILE, TILE);
  for (let k = 0; k < t.length; k++) {
    const v = Math.round((1 - t[k]) * 255);
    img.data[k * 4] = v; img.data[k * 4 + 1] = v; img.data[k * 4 + 2] = v; img.data[k * 4 + 3] = 255;
  }
  const tmp = document.createElement('canvas');
  tmp.width = TILE; tmp.height = TILE;
  tmp.getContext('2d')!.putImageData(img, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(tmp, 0, 0, c.width, c.height);
  return c.toDataURL();
}

/** ¿La posición es posible? Un rey de cada color y sin peones en la primera u octava fila. */
/**
 * Diagrama dibujado desde el lado de las negras: los peones blancos arriba y los negros abajo.
 * Se mira dónde están los peones (y, con menos peso, los reyes).
 */
export function looksFlipped(labels: string[]): boolean {
  const rows = (l: string) => labels.flatMap((x, i) => (x === l ? [Math.floor(i / 8)] : []));
  const mean = (r: number[]) => r.reduce((a, b) => a + b, 0) / r.length;
  const wp = rows('wP'); const bp = rows('bP'); const wk = rows('wK'); const bk = rows('bK');
  let score = 0;
  if (wp.length && bp.length) score += (mean(wp) - mean(bp)) * 2;
  else if (wp.length) score += mean(wp) - 3.5;
  else if (bp.length) score += 3.5 - mean(bp);
  if (wk.length === 1 && bk.length === 1) score += (wk[0] - bk[0]) * 0.5;
  return score < -1;
}

export function plausible(labels: string[]): boolean {
  if (labels.some((l) => l === '?')) return false;
  const count = (l: string) => labels.filter((x) => x === l).length;
  if (count('wK') !== 1 || count('bK') !== 1) return false;
  for (let i = 0; i < 8; i++) if (labels[i].endsWith('P') || labels[56 + i].endsWith('P')) return false;
  if (count('wP') > 8 || count('bP') > 8) return false;
  return true;
}
