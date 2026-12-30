// Agrupación "fina" de las casillas: compara cada casilla, a su tamaño completo, con el
// fondo típico de su color en el tablero. Funciona muy bien en libros digitales y escaneos
// limpios; en escaneos con grano o rayado se dispersa en miles de grupos, y entonces se usa
// la agrupación de tiles.ts.
/** Cada casilla se reduce a TILE×TILE. */
export const TILE = 20;

export interface FineBoard { tiles: Float32Array[]; fine: { empty: boolean[]; bg: Float32Array[] } }

const TOO_MANY = new Error('demasiados grupos');

/** Casillas vacías por diferencia con el fondo típico de su color, y esa huella de fondo. */
export function fineEmpty(tiles: Float32Array[]): { empty: boolean[]; bg: Float32Array[] } {
  // Fondo típico de cada color de casilla (mediana), comparado a baja resolución:
  // así el rayado de las casillas oscuras no cuenta como figura.
  const empty: boolean[] = new Array(64).fill(false);
  const coarse = tiles.map((t) => blur(t, 4));
  const sigs = tiles.map((t) => signature(t));
  const bgSig: Float32Array[] = [];
  for (const parity of [0, 1]) {
    const idx = [...Array(64).keys()].filter((i) => (Math.floor(i / 8) + (i % 8)) % 2 === parity);
    const n = coarse[0].length;
    const bg = new Float32Array(n);
    for (let k = 0; k < n; k++) {
      const col = idx.map((i) => coarse[i][k]).sort((a, b) => a - b);
      bg[k] = col[Math.floor(col.length / 2)];
    }
    const sbg = new Float32Array(sigs[0].length);
    for (let k = 0; k < sbg.length; k++) sbg[k] = idx.map((i) => sigs[i][k]).sort((a, b) => a - b)[Math.floor(idx.length / 2)];
    bgSig[parity] = sbg;
    for (const i of idx) {
      // Diferencia con el fondo en la zona central, donde está la figura.
      let diff = 0; let cnt = 0;
      for (let y = 1; y < 4; y++) for (let x = 1; x < 4; x++) { const k = y * 5 + x; diff += Math.abs(coarse[i][k] - bg[k]); cnt++; }
      empty[i] = diff / cnt < 0.06;
    }
  }
  return { empty, bg: bgSig };
}

/** Reduce una casilla TILE×TILE a (TILE/f)×(TILE/f) promediando bloques. */
function blur(t: Float32Array, f: number): Float32Array {
  const n = TILE / f;
  const out = new Float32Array(n * n);
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) out[Math.floor(y / f) * n + Math.floor(x / f)] += t[y * TILE + x] / (f * f);
  return out;
}

/** Huella para agrupar: 10×10, tolera desplazamientos y el rayado del fondo. */
function signature(t: Float32Array): Float32Array { return SIGF === 1 ? t : blur(t, SIGF); }

const SIGF = 1;
const SIG = TILE / SIGF;

/** Distancia entre huellas admitiendo un desplazamiento de una celda en cada dirección. */
// Primero sin desplazar: casi siempre es el mejor y permite abandonar pronto los demás.
const SHIFTS = [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [-1, 1], [1, -1]];
/** `bound`: no interesa saber cuánto pasa de ahí; se deja de calcular en cuanto se supera. */
const dist = (a: Float32Array, b: Float32Array, bound = Infinity) => {
  let best = bound;
  for (const [dx, dy] of SHIFTS) {
    const n = (SIG - Math.abs(dx)) * (SIG - Math.abs(dy));
    const limit = best * n;
    let s = 0;
    rows: for (let y = Math.max(0, dy); y < Math.min(SIG, SIG + dy); y++) {
      for (let x = Math.max(0, dx); x < Math.min(SIG, SIG + dx); x++) {
        const d = a[y * SIG + x] - b[(y - dy) * SIG + (x - dx)];
        s += d * d;
      }
      if (s >= limit) break rows;
    }
    if (s < limit) best = s / n;
  }
  return best;
};

const energy = (a: Float32Array) => { let e = 0; for (const v of a) e += v * v; return e / a.length; };
const RELATIVE = false;
/** Distancia relativa a la tinta de las dos huellas: no depende del contraste de cada libro. */
const rdist = (a: Float32Array, b: Float32Array, bound = Infinity) => {
  if (!RELATIVE) return dist(a, b, bound);
  const scale = Math.max(1e-4, (energy(a) + energy(b)) / 2);
  return dist(a, b, bound * scale) / scale;
};

/** Huella de la figura sin el fondo de la casilla, centrada por su "centro de tinta". */
const NORMALIZE = false;

export function pieceFeature(tile: Float32Array, bg: Float32Array): Float32Array {
  const f = centered(tile, bg);
  if (!NORMALIZE) return f;
  // Misma figura impresa más clara u oscura: se compara la forma, no la intensidad.
  let rms = 0;
  for (const v of f) rms += v * v;
  rms = Math.sqrt(rms / f.length);
  if (rms < 1e-6) return f;
  const k = 0.25 / rms;
  return f.map((v) => v * k);
}

function centered(tile: Float32Array, bg: Float32Array): Float32Array {
  const sig = signature(tile);
  const dev = new Float32Array(sig.length);
  let m = 0; let cx = 0; let cy = 0;
  for (let k = 0; k < sig.length; k++) {
    dev[k] = sig[k] - bg[k];
    const a = Math.abs(dev[k]);
    m += a; cx += a * (k % SIG); cy += a * Math.floor(k / SIG);
  }
  if (m === 0) return dev;
  const sx = Math.round(SIG / 2 - 0.5 - cx / m); const sy = Math.round(SIG / 2 - 0.5 - cy / m);
  if (!sx && !sy) return dev;
  const out = new Float32Array(sig.length);
  for (let y = 0; y < SIG; y++) for (let x = 0; x < SIG; x++) {
    const ox = x - sx; const oy = y - sy;
    out[y * SIG + x] = ox >= 0 && ox < SIG && oy >= 0 && oy < SIG ? dev[oy * SIG + ox] : 0;
  }
  return out;
}

export interface FineCluster {
  id: number;
  parity: number;
  /** Huella media del grupo. */
  centroid: Float32Array;
  /** Una casilla del grupo, para enseñarla. */
  sample: Float32Array;
  /** Dónde está esa casilla. */
  sampleAt?: { board: number; square: number };
  members: { board: number; square: number }[];
  label?: string; // 'wK', 'bP'… o 'e' vacía
}

const THRESHOLD = 0.015;
/**
 * Además, la forma tiene que parecerse con la tinta igualada: una figura negra sobre una
 * casilla gris se aparta poco del fondo, y sin esto todas las negras en gris caen juntas.
 */
const SHAPE = 0.02;
function shapeOf(f: Float32Array): Float32Array {
  let rms = 0;
  for (const v of f) rms += v * v;
  rms = Math.sqrt(rms / f.length);
  if (rms < 1e-6) return f;
  const k = 0.25 / rms;
  return f.map((v) => v * k);
}

/** Agrupa las casillas ocupadas de todos los tableros por parecido. */
export function clusterFine(boards: FineBoard[], cap: number): FineCluster[] | null {
  const clusters: FineCluster[] = [];
  const shapes = new Map<FineCluster, Float32Array>();
  const sameShape = (a: FineCluster, b: FineCluster, k: number) => dist(shapeOf(a.centroid), shapeOf(b.centroid), SHAPE * k) < SHAPE * k;
  try {
  boards.forEach((b, bi) => {
    b.tiles.forEach((tile, sq) => {
      if (b.fine.empty[sq]) return;
      const parity = (Math.floor(sq / 8) + (sq % 8)) % 2;
      const t = pieceFeature(tile, b.fine.bg[parity]);
      const ts = shapeOf(t);
      let best: FineCluster | null = null; let bestD = Infinity;
      for (const c of clusters) {
        if (c.parity !== parity) continue;
        const d = rdist(t, c.centroid, Math.min(bestD, THRESHOLD));
        if (d >= bestD || d >= THRESHOLD) continue;
        if (dist(ts, shapes.get(c)!, SHAPE) >= SHAPE) continue;
        bestD = d; best = c;
      }
      if (best) {
        const n = best.members.length;
        for (let k = 0; k < t.length; k++) best.centroid[k] = (best.centroid[k] * n + t[k]) / (n + 1);
        best.members.push({ board: bi, square: sq });
        shapes.set(best, shapeOf(best.centroid));
      } else {
        const c: FineCluster = { id: clusters.length, parity, centroid: Float32Array.from(t), sample: tile, members: [{ board: bi, square: sq }] };
        clusters.push(c); shapes.set(c, ts);
        if (clusters.length > cap) throw TOO_MANY;
      }
    });
  });
  } catch (e) { if (e === TOO_MANY) return null; throw e; }
  // Une grupos cuyas huellas medias se parecen mucho (la misma figura dividida al principio).
  for (let changed = true; changed;) {
    changed = false;
    clusters.sort((a, b) => b.members.length - a.members.length);
    outer: for (let i = 0; i < clusters.length; i++) {
      for (let j = i + 1; j < clusters.length; j++) {
        const a = clusters[i]; const b = clusters[j];
        if (a.parity !== b.parity || rdist(a.centroid, b.centroid) > THRESHOLD * 0.6 || !sameShape(a, b, 0.6)) continue;
        const na = a.members.length; const nb = b.members.length;
        for (let k = 0; k < a.centroid.length; k++) a.centroid[k] = (a.centroid[k] * na + b.centroid[k] * nb) / (na + nb);
        a.members.push(...b.members);
        clusters.splice(j, 1);
        changed = true;
        break outer;
      }
    }
  }
  // Grupos de 1–2 casillas: probablemente manchas o la misma figura un poco distinta; se unen al más parecido si está cerca.
  const big = clusters.filter((c) => c.members.length >= 3);
  for (const c of clusters.filter((x) => x.members.length < 3)) {
    let best: FineCluster | null = null; let bestD = Infinity;
    for (const b of big) { if (b.parity !== c.parity) continue; const d = rdist(c.centroid, b.centroid); if (d < bestD) { bestD = d; best = b; } }
    if (best && bestD < THRESHOLD * 1.5 && sameShape(best, c, 1.5)) best.members.push(...c.members); else big.push(c);
  }
  big.sort((a, b) => b.members.length - a.members.length);
  big.forEach((c, i) => {
    c.id = i;
    // Muestra: la casilla más típica del grupo (la más cercana a la media), no la primera que llegó.
    let bestD = Infinity;
    const step = Math.max(1, Math.floor(c.members.length / 60));
    for (let k = 0; k < c.members.length; k += step) {
      const m = c.members[k];
      const b = boards[m.board];
      const d = dist(pieceFeature(b.tiles[m.square], b.fine.bg[c.parity]), c.centroid);
      if (d < bestD) { bestD = d; c.sample = b.tiles[m.square]; c.sampleAt = m; }
    }
  });
  return big;
}

/** Grupo sin figura: su huella apenas se aparta del fondo de la casilla. */
export function looksEmptyFine(c: FineCluster, limit = 0.05): boolean {
  return inkOf(c.centroid) < limit;
}

/** Tinta media de una huella, sin contar el borde (donde se cuela la línea del marco). */
function inkOf(f: Float32Array): number {
  let m = 0; let n = 0;
  for (let y = 1; y < SIG - 1; y++) for (let x = 1; x < SIG - 1; x++) { m += Math.abs(f[y * SIG + x]); n++; }
  return m / n;
}

/** Etiqueta de un grupo sin nombre: la del grupo con nombre más parecido, si se parece lo bastante. */
export function inferredFine(c: FineCluster, clusters: FineCluster[]): string | undefined {
  if (c.label) return c.label;
  let best: FineCluster | null = null; let bestD = Infinity;
  for (const o of clusters) {
    if (!o.label || o.parity !== c.parity) continue;
    const d = rdist(c.centroid, o.centroid);
    if (d < bestD) { bestD = d; best = o; }
  }
  if (best && bestD < THRESHOLD * 2.5) return best.label;
  // Poca tinta y nada parecido con nombre: una casilla vacía con suciedad del escaneo.
  if (inkOf(c.centroid) < 0.1) return 'x';
  return undefined;
}

