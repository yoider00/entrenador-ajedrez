// Busca tableros dibujados en una página escaneada o rasterizada.
// Un diagrama impreso es un cuadrado con marco y casillas oscuras alternas:
// se buscan líneas largas horizontales y verticales que formen un cuadrado
// y se comprueba que dentro haya un damero de 8×8.

export interface Rect { x: number; y: number; w: number; h: number }

interface Seg { a: number; b: number; pos: number; thick: number }

/** Píxeles oscuros: 1, claros: 0. */
function binarize(gray: Uint8ClampedArray | Float32Array, n: number, thr: number): Uint8Array {
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = gray[i] < thr ? 1 : 0;
  return out;
}

/** Tramos largos de tinta en cada fila (horiz) o columna (vert), agrupando filas contiguas. */
function lines(dark: Uint8Array, w: number, h: number, horiz: boolean, minLen: number): Seg[] {
  const outer = horiz ? h : w; const inner = horiz ? w : h;
  const raw: Seg[] = [];
  for (let o = 0; o < outer; o++) {
    let start = -1; let gap = 0;
    for (let k = 0; k <= inner; k++) {
      const v = k < inner ? (horiz ? dark[o * w + k] : dark[k * w + o]) : 0;
      if (v) { if (start < 0) start = k; gap = 0; continue; }
      if (start >= 0) {
        gap++;
        if (gap > 6 || k === inner) {
          const end = k - gap;
          if (end - start >= minLen) raw.push({ a: start, b: end, pos: o, thick: 1 });
          start = -1; gap = 0;
        }
      }
    }
  }
  // Une los tramos de filas vecinas (líneas gruesas)
  raw.sort((p, q) => p.pos - q.pos || p.a - q.a);
  const merged: Seg[] = [];
  for (const s of raw) {
    const m = merged.find((x) => s.pos - (x.pos + x.thick - 1) <= 2 && Math.abs(x.a - s.a) < 6 && Math.abs(x.b - s.b) < 6);
    if (m) { m.thick = s.pos - m.pos + 1; m.a = Math.min(m.a, s.a); m.b = Math.max(m.b, s.b); } else merged.push({ ...s });
  }
  return merged;
}

/** Contraste del damero dentro del rectángulo: casillas "oscuras" menos "claras". */
export function checkerScore(gray: Uint8ClampedArray | Float32Array, w: number, r: Rect): number {
  const cell = r.w / 8;
  const sums = [0, 0]; const counts = [0, 0];
  const perCell: number[][] = [[], []];
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      let s = 0; let c = 0;
      const x0 = Math.round(r.x + col * cell + cell * 0.15); const x1 = Math.round(r.x + (col + 1) * cell - cell * 0.15);
      const y0 = Math.round(r.y + row * cell + cell * 0.15); const y1 = Math.round(r.y + (row + 1) * cell - cell * 0.15);
      for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) { s += 255 - gray[y * w + x]; c++; }
      const parity = (row + col) % 2;
      const v = c ? s / c / 255 : 0;
      perCell[parity].push(v);
      sums[parity] += v; counts[parity]++;
    }
  }
  // La mediana resiste a las piezas: la mayoría de casillas están vacías.
  const med = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
  return med(perCell[1]) - med(perCell[0]);
}

/**
 * Fracción de tinta a lo largo de una línea (horizontal o vertical) entre a y b.
 * Cuenta tinta en una banda de ±band píxeles: los escaneos suelen estar algo torcidos.
 */
function coverage(dark: Uint8Array, w: number, horiz: boolean, pos: number, a: number, b: number, band = 2): number {
  const h = dark.length / w;
  let n = 0; let t = 0;
  for (let k = a; k < b; k++) {
    t++;
    for (let d = -band; d <= band; d++) {
      const p = pos + d;
      if (p < 0 || p >= (horiz ? h : w)) continue;
      if (horiz ? dark[p * w + k] : dark[k * w + p]) { n++; break; }
    }
  }
  return t ? n / t : 0;
}

/** La mejor línea del marco cerca de pos (±win): devuelve su posición y cobertura. */
function bestEdge(dark: Uint8Array, w: number, horiz: boolean, pos: number, win: number, a: number, b: number, limit: number) {
  let best = { pos, cov: 0 };
  for (let p = Math.max(0, pos - win); p <= Math.min(limit - 1, pos + win); p++) {
    const c = coverage(dark, w, horiz, p, a, b);
    if (c > best.cov) best = { pos: p, cov: c };
  }
  return best;
}

/** Rectángulos de los tableros de una página (en píxeles de la imagen). */
export function findBoards(gray: Uint8ClampedArray | Float32Array, w: number, h: number): Rect[] {
  const dark = binarize(gray, w * h, 160);
  const minSide = Math.max(60, Math.round(Math.min(w, h) * 0.12));
  const hs = lines(dark, w, h, true, minSide);
  const found: (Rect & { score: number })[] = [];
  for (let i = 0; i < hs.length; i++) {
    const top = hs[i];
    const width = top.b - top.a;
    for (let j = i + 1; j < hs.length; j++) {
      const bot = hs[j];
      if (Math.abs(bot.a - top.a) > width * 0.05 || Math.abs(bot.b - top.b) > width * 0.05) continue;
      const height = bot.pos - top.pos;
      if (height < width * 0.9) continue;
      if (height > width * 1.1) break;
      const x1 = Math.round((top.a + bot.a) / 2); const x2 = Math.round((top.b + bot.b) / 2);
      // Lados: columnas con tinta en casi todo el alto
      const win = Math.max(3, Math.round(width * 0.02));
      const left = bestEdge(dark, w, false, x1 + 1, win, top.pos, bot.pos, w);
      const right = bestEdge(dark, w, false, x2 - 1, win, top.pos, bot.pos, w);
      if (left.cov < 0.8 || right.cov < 0.8) continue;
      // Interior del marco: avanza mientras la línea siga siendo marco
      let L = left.pos; while (L < right.pos && coverage(dark, w, false, L + 1, top.pos, bot.pos, 0) > 0.6) L++;
      let R = right.pos; while (R > L && coverage(dark, w, false, R - 1, top.pos, bot.pos, 0) > 0.6) R--;
      let T = top.pos; while (T < bot.pos && coverage(dark, w, true, T + 1, L, R, 0) > 0.6) T++;
      let B = bot.pos; while (B > T && coverage(dark, w, true, B - 1, L, R, 0) > 0.6) B--;
      const r: Rect = { x: L + 1, y: T + 1, w: 0, h: 0 };
      const side = Math.round(((R - L - 1) + (B - T - 1)) / 2);
      r.w = side; r.h = side;
      if (side < minSide * 0.8) continue;
      const inner = innerSquares(gray, w, r);
      const score = checkerScore(gray, w, inner);
      if (score > 0.04) found.push({ ...inner, score });
    }
  }
  // Quita duplicados y marcos dobles: se queda con el rectángulo de mejor damero.
  found.sort((a, b) => b.score - a.score);
  const out: Rect[] = [];
  for (const f of found) {
    if (out.some((o) => overlap(o, f) > 0.5)) continue;
    out.push({ x: f.x, y: f.y, w: f.w, h: f.h });
  }
  // Orden de lectura: por columnas (izquierda/derecha) y de arriba abajo.
  const mid = w / 2;
  out.sort((a, b) => {
    const ca = a.x + a.w / 2 < mid ? 0 : 1; const cb = b.x + b.w / 2 < mid ? 0 : 1;
    const wideA = a.x < mid && a.x + a.w > mid; const wideB = b.x < mid && b.x + b.w > mid;
    if (wideA || wideB || ca === cb) return a.y - b.y;
    return ca - cb;
  });
  return out;
}

/**
 * Algunos libros dibujan el marco con margen, y las coordenadas (a–h, 1–8) dentro de él.
 * Busca dentro del marco las filas y columnas que cruzan el damero: en ellas hay casillas
 * oscuras en una parte del recorrido, no en todo (una línea) ni en nada (el margen).
 */
export function innerSquares(gray: Uint8ClampedArray | Float32Array, w: number, r: Rect): Rect {
  const profile = (horiz: boolean) => {
    const out: number[] = [];
    for (let i = 0; i < r.w; i++) {
      let n = 0;
      for (let j = 0; j < r.h; j++) {
        const x = horiz ? r.x + j : r.x + i; const y = horiz ? r.y + i : r.y + j;
        if (gray[y * w + x] < 200) n++;
      }
      out.push(n / r.h);
    }
    return out;
  };
  const bounds = (p: number[]) => {
    const ok = (v: number) => v > 0.2 && v < 0.9;
    let a = 0; while (a < p.length && !ok(p[a])) a++;
    let b = p.length - 1; while (b > a && !ok(p[b])) b--;
    return [a, b + 1];
  };
  const [x0, x1] = bounds(profile(false)); const [y0, y1] = bounds(profile(true));
  const cw = x1 - x0; const ch = y1 - y0;
  const shrink = r.w - Math.max(cw, ch);
  // Solo si recorta de verdad y lo que queda es un cuadrado.
  if (shrink < r.w * 0.03 || Math.abs(cw - ch) > Math.max(cw, ch) * 0.04 || Math.min(cw, ch) < r.w * 0.6) return r;
  const side = Math.round((cw + ch) / 2);
  const inner = { x: r.x + x0, y: r.y + y0, w: side, h: side };
  // Y solo si el damero encaja claramente mejor en el recorte (en los escaneos con trama
  // las casillas de la orilla engañan al perfil).
  // Lo recortado tiene que ser margen claro: si hay casillas grises, el tablero era el marco.
  const edge = 3; let n = 0; let ink = 0;
  for (let y = r.y + edge; y < r.y + r.h - edge; y++) for (let x = r.x + edge; x < r.x + r.w - edge; x++) {
    if (x >= inner.x && x < inner.x + side && y >= inner.y && y < inner.y + side) continue;
    n++; if (gray[y * w + x] < 225) ink++;
  }
  if (n === 0 || ink / n > 0.08) return r;
  return checkerScore(gray, w, inner) > checkerScore(gray, w, r) ? inner : r;
}

function overlap(a: Rect, b: Rect) {
  const x = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const y = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return (x * y) / Math.min(a.w * a.h, b.w * b.h);
}
