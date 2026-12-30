/**
 * Lector mínimo de PDF para libros cuyos diagramas están dibujados con una fuente
 * Type3: da, por página, los trozos de texto con su posición y la "huella" de cada
 * glifo (un hash de su dibujo). pdfjs no sirve aquí: no expone qué dibujo hay detrás
 * de cada código y además descarta los códigos que parecen espacios.
 */

export type Inflate = (data: Uint8Array) => Promise<Uint8Array>;

type Val = number | string | boolean | null | Ref | Name | Val[] | Dict | Str;
interface Ref { ref: number }
interface Name { name: string }
interface Str { str: Uint8Array }
type Dict = { [k: string]: Val };

/** Un trozo de texto: códigos de un mismo Tj/TJ y su posición en la página. */
export interface Run {
  x: number;
  y: number;
  size: number;
  /** Huella de cada glifo, o '' si el código no tiene dibujo. */
  glyphs: string[];
  /** Posición x de cada glifo (los huecos de TJ se respetan). */
  xs: number[];
  /** Avance de cada glifo. */
  ws: number[];
}

/** Fuente Type3: código → huella del glifo, y avance de cada código en unidades de texto. */
interface T3 { glyph: Map<number, string>; advance: (code: number) => number }

const isRef = (v: Val): v is Ref => typeof v === 'object' && v !== null && 'ref' in v;
const isName = (v: Val): v is Name => typeof v === 'object' && v !== null && 'name' in v;
const isDict = (v: Val): v is Dict => typeof v === 'object' && v !== null && !Array.isArray(v) && !('ref' in v) && !('name' in v) && !('str' in v);

const WS = new Set([0, 9, 10, 12, 13, 32]);
const DELIM = new Set('()<>[]{}/%'.split('').map((c) => c.charCodeAt(0)));

/** Analizador de valores PDF sobre bytes. */
class Lexer {
  constructor(public b: Uint8Array, public p = 0) {}
  skip() {
    for (;;) {
      while (this.p < this.b.length && WS.has(this.b[this.p])) this.p++;
      if (this.b[this.p] === 37) { while (this.p < this.b.length && this.b[this.p] !== 10 && this.b[this.p] !== 13) this.p++; continue; }
      return;
    }
  }
  word() {
    const s = this.p;
    while (this.p < this.b.length && !WS.has(this.b[this.p]) && !DELIM.has(this.b[this.p])) this.p++;
    return String.fromCharCode(...this.b.subarray(s, this.p));
  }
  /** Lee un valor; devuelve undefined si lo siguiente es un operador. */
  value(): Val | undefined {
    this.skip();
    const c = this.b[this.p];
    if (c === undefined) return undefined;
    if (c === 47) { this.p++; return { name: this.word() }; }
    if (c === 40) return { str: this.literal() };
    if (c === 60 && this.b[this.p + 1] === 60) {
      this.p += 2;
      const d: Dict = {};
      for (;;) {
        this.skip();
        if (this.b[this.p] === 62 && this.b[this.p + 1] === 62) { this.p += 2; return d; }
        const k = this.value();
        if (!k || !isName(k)) { this.p++; continue; }
        d[k.name] = this.value() ?? null;
      }
    }
    if (c === 60) return { str: this.hex() };
    if (c === 91) {
      this.p++;
      const a: Val[] = [];
      for (;;) {
        this.skip();
        if (this.b[this.p] === 93) { this.p++; return a; }
        if (this.p >= this.b.length) return a;
        const v = this.value();
        if (v === undefined) { this.word(); continue; }
        a.push(v);
      }
    }
    if ((c >= 48 && c <= 57) || c === 45 || c === 43 || c === 46) {
      const save = this.p;
      const n = Number(this.word());
      // ¿Es una referencia "n g R"?
      const after = this.p;
      this.skip();
      const g = this.b[this.p];
      if (Number.isInteger(n) && g >= 48 && g <= 57) {
        const gp = this.p; this.word(); this.skip();
        if (this.b[this.p] === 82 && (WS.has(this.b[this.p + 1]) || DELIM.has(this.b[this.p + 1]) || this.p + 1 >= this.b.length)) { this.p++; return { ref: n }; }
        this.p = gp;
      }
      this.p = after;
      return Number.isNaN(n) ? (this.p = save, undefined) : n;
    }
    const save = this.p;
    const w = this.word();
    if (w === 'true') return true;
    if (w === 'false') return false;
    if (w === 'null') return null;
    this.p = save;
    return undefined;
  }
  literal() {
    const out: number[] = [];
    let depth = 0;
    this.p++;
    while (this.p < this.b.length) {
      const c = this.b[this.p++];
      if (c === 92) {
        const n = this.b[this.p++];
        const map: Record<number, number> = { 110: 10, 114: 13, 116: 9, 98: 8, 102: 12 };
        if (n in map) out.push(map[n]);
        else if (n >= 48 && n <= 55) {
          let v = n - 48;
          for (let i = 0; i < 2 && this.b[this.p] >= 48 && this.b[this.p] <= 55; i++) v = v * 8 + this.b[this.p++] - 48;
          out.push(v & 255);
        } else if (n === 13) { if (this.b[this.p] === 10) this.p++; }
        else if (n !== 10) out.push(n);
        continue;
      }
      if (c === 40) depth++;
      if (c === 41) { if (depth === 0) break; depth--; }
      out.push(c);
    }
    return Uint8Array.from(out);
  }
  hex() {
    this.p++;
    let s = '';
    while (this.p < this.b.length && this.b[this.p] !== 62) { const c = this.b[this.p++]; if (!WS.has(c)) s += String.fromCharCode(c); }
    this.p++;
    if (s.length % 2) s += '0';
    const out = new Uint8Array(s.length / 2);
    for (let i = 0; i < out.length; i++) out[i] = parseInt(s.slice(i * 2, i * 2 + 2), 16);
    return out;
  }
}

/** Hash FNV-1a de 32 bits en hexadecimal. */
function fnv(b: Uint8Array) {
  let h = 0x811c9dc5;
  for (let i = 0; i < b.length; i++) { h ^= b[i]; h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export class VecPdf {
  private offsets = new Map<number, number>();
  private cache = new Map<number, Val>();
  private streamCache = new Map<number, Promise<Uint8Array | null>>();
  private hashCache = new Map<number, Promise<string>>();
  private fontCache = new Map<number, Promise<T3 | null>>();
  pages: number[] = [];

  constructor(private b: Uint8Array, private inflate: Inflate) {
    // Índice de objetos: se recorre el archivo buscando "n g obj".
    const s = this.b;
    for (let i = 0; i < s.length - 4; i++) {
      if (s[i] !== 111 || s[i + 1] !== 98 || s[i + 2] !== 106) continue; // "obj"
      let j = i - 1;
      while (j > 0 && WS.has(s[j])) j--;
      while (j > 0 && s[j] >= 48 && s[j] <= 57) j--; // generación
      while (j > 0 && WS.has(s[j])) j--;
      const end = j + 1;
      while (j >= 0 && s[j] >= 48 && s[j] <= 57) j--;
      if (end === j + 1) continue;
      const n = Number(String.fromCharCode(...s.subarray(j + 1, end)));
      this.offsets.set(n, i + 3);
    }
    const trailer = this.findRoot();
    if (trailer !== null) this.pages = this.collectPages(trailer);
  }

  private findRoot(): number | null {
    for (const [n] of this.offsets) {
      const v = this.get(n);
      if (isDict(v) && isName(v.Type) && v.Type.name === 'Catalog' && isRef(v.Pages)) return v.Pages.ref;
    }
    return null;
  }

  private collectPages(n: number, seen = new Set<number>()): number[] {
    if (seen.has(n)) return [];
    seen.add(n);
    const d = this.get(n);
    if (!isDict(d)) return [];
    if (Array.isArray(d.Kids)) return d.Kids.filter(isRef).flatMap((k) => this.collectPages(k.ref, seen));
    return [n];
  }

  get(n: number): Val {
    if (this.cache.has(n)) return this.cache.get(n)!;
    const off = this.offsets.get(n);
    const v = off === undefined ? null : (new Lexer(this.b, off).value() ?? null);
    this.cache.set(n, v);
    return v;
  }

  deref(v: Val | undefined): Val {
    return v !== undefined && isRef(v) ? this.get(v.ref) : (v ?? null);
  }

  stream(n: number): Promise<Uint8Array | null> {
    if (!this.streamCache.has(n)) this.streamCache.set(n, this.readStream(n));
    return this.streamCache.get(n)!;
  }

  private async readStream(n: number) {
    const off = this.offsets.get(n);
    const dict = this.get(n);
    if (off === undefined || !isDict(dict)) return null;
    const lx = new Lexer(this.b, off);
    lx.value();
    lx.skip();
    const kw = String.fromCharCode(...this.b.subarray(lx.p, lx.p + 6));
    if (kw !== 'stream') return null;
    let p = lx.p + 6;
    if (this.b[p] === 13) p++;
    if (this.b[p] === 10) p++;
    let len = this.deref(dict.Length);
    let end: number;
    if (typeof len === 'number' && p + len <= this.b.length) end = p + len;
    else {
      end = p;
      const target = [101, 110, 100, 115, 116, 114, 101, 97, 109]; // endstream
      search: for (; end < this.b.length; end++) {
        for (let k = 0; k < target.length; k++) if (this.b[end + k] !== target[k]) continue search;
        break;
      }
    }
    const raw = this.b.subarray(p, end);
    const filter = this.deref(dict.Filter);
    const name = isName(filter) ? filter.name : Array.isArray(filter) && filter.length && isName(filter[0]) ? filter[0].name : null;
    if (!name) return raw;
    if (name !== 'FlateDecode') return null;
    try { return await this.inflate(raw); } catch { return null; }
  }

  private glyphHash(n: number) {
    if (!this.hashCache.has(n)) this.hashCache.set(n, this.stream(n).then((s) => (s ? fnv(s) : '')));
    return this.hashCache.get(n)!;
  }

  /** Para una fuente Type3: código → huella del glifo. */
  private type3(n: number) {
    if (!this.fontCache.has(n)) this.fontCache.set(n, this.readType3(n));
    return this.fontCache.get(n)!;
  }

  private async readType3(n: number) {
    const f = this.get(n);
    if (!isDict(f) || !isName(f.Subtype) || f.Subtype.name !== 'Type3') return null;
    const procs = this.deref(f.CharProcs);
    const enc = this.deref(f.Encoding);
    if (!isDict(procs) || !isDict(enc)) return null;
    const diff = this.deref(enc.Differences);
    const map = new Map<number, string>();
    const widths = this.deref(f.Widths);
    const first = this.deref(f.FirstChar);
    const fm = this.deref(f.FontMatrix);
    const scale = Array.isArray(fm) && typeof fm[0] === 'number' ? fm[0] : 0.001;
    const advance = (code: number) => {
      const w = Array.isArray(widths) && typeof first === 'number' ? this.deref(widths[code - first]) : null;
      return typeof w === 'number' ? w * scale : 0;
    };
    if (!Array.isArray(diff)) return { glyph: map, advance };
    let code = 0;
    for (const item of diff) {
      if (typeof item === 'number') { code = item; continue; }
      if (!isName(item)) continue;
      const proc = procs[item.name];
      map.set(code, proc && isRef(proc) ? await this.glyphHash(proc.ref) : '');
      code++;
    }
    return { glyph: map, advance };
  }

  private resources(page: number): Dict | null {
    let n: number | null = page;
    for (let i = 0; i < 20 && n !== null; i++) {
      const d = this.get(n);
      if (!isDict(d)) return null;
      const r = this.deref(d.Resources);
      if (isDict(r)) return r;
      n = isRef(d.Parent) ? d.Parent.ref : null;
    }
    return null;
  }

  /** Trozos de texto de una página (1-based) escritos con fuentes Type3. */
  async runs(pageNo: number): Promise<Run[]> {
    const page = this.pages[pageNo - 1];
    if (page === undefined) return [];
    const res = this.resources(page);
    const fontsDict = res ? this.deref(res.Font) : null;
    const fonts = new Map<string, T3 | null>();
    if (isDict(fontsDict)) {
      for (const [k, v] of Object.entries(fontsDict)) fonts.set(k, isRef(v) ? await this.type3(v.ref) : null);
    }
    if (![...fonts.values()].some(Boolean)) return [];

    const pd = this.get(page);
    if (!isDict(pd)) return [];
    const contents = this.deref(pd.Contents);
    const refs = Array.isArray(contents) ? contents.filter(isRef) : isRef(pd.Contents) ? [pd.Contents] : [];
    const parts: Uint8Array[] = [];
    for (const r of refs) { const s = await this.stream(r.ref); if (s) parts.push(s); }
    const total = parts.reduce((a, p) => a + p.length + 1, 0);
    const data = new Uint8Array(total);
    let o = 0;
    for (const p of parts) { data.set(p, o); o += p.length; data[o++] = 10; }
    return interpret(data, fonts);
  }
}

/** Interpreta los operadores de texto de un flujo de contenido. */
function interpret(data: Uint8Array, fonts: Map<string, T3 | null>): Run[] {
  const runs: Run[] = [];
  const lx = new Lexer(data);
  let ops: Val[] = [];
  let font: T3 | null = null;
  let size = 0;
  let tl = 0;
  let tm = [1, 0, 0, 1, 0, 0];
  let lm = [1, 0, 0, 1, 0, 0];
  const td = (tx: number, ty: number) => {
    lm = [lm[0], lm[1], lm[2], lm[3], tx * lm[0] + ty * lm[2] + lm[4], tx * lm[1] + ty * lm[3] + lm[5]];
    tm = lm.slice();
  };
  const show = (strs: Val[]) => {
    if (!font) return;
    const glyphs: string[] = [];
    const xs: number[] = [];
    const ws: number[] = [];
    const h = tm[0];
    let x = 0;
    for (const s of strs) {
      if (typeof s === 'number') { x -= (s / 1000) * size; continue; }
      if (typeof s !== 'object' || s === null || !('str' in s)) continue;
      for (const c of (s as Str).str) {
        glyphs.push(font.glyph.get(c) ?? '');
        xs.push(tm[4] + x * h);
        ws.push(font.advance(c) * size * h);
        x += font.advance(c) * size;
      }
    }
    if (glyphs.length) runs.push({ x: tm[4], y: tm[5], size: size * Math.abs(tm[3] || tm[0]), glyphs, xs, ws });
    tm = [tm[0], tm[1], tm[2], tm[3], tm[4] + x * h, tm[5]];
  };
  while (lx.p < data.length) {
    lx.skip();
    if (lx.p >= data.length) break;
    const v = lx.value();
    if (v !== undefined) { ops.push(v); continue; }
    const op = lx.word();
    if (!op) { lx.p++; ops = []; continue; }
    switch (op) {
      case 'BT': tm = [1, 0, 0, 1, 0, 0]; lm = tm.slice(); break;
      case 'Tf': {
        const [n, s] = ops;
        font = isName(n as Val) ? fonts.get((n as Name).name) ?? null : null;
        size = typeof s === 'number' ? s : 0;
        break;
      }
      case 'Tm': if (ops.length >= 6 && ops.every((x) => typeof x === 'number')) { tm = (ops.slice(-6) as number[]).slice(); lm = tm.slice(); } break;
      case 'Td': td(ops[0] as number, ops[1] as number); break;
      case 'TD': tl = -(ops[1] as number); td(ops[0] as number, ops[1] as number); break;
      case 'TL': tl = ops[0] as number; break;
      case 'T*': td(0, -tl); break;
      case 'Tj': show([ops[0]]); break;
      case "'": td(0, -tl); show([ops[0]]); break;
      case '"': td(0, -tl); show([ops[2]]); break;
      case 'TJ': show(Array.isArray(ops[0]) ? ops[0] : []); break;
      case 'BI': {
        // Imagen en línea: saltar hasta EI.
        while (lx.p < data.length && !(data[lx.p] === 69 && data[lx.p + 1] === 73 && WS.has(data[lx.p - 1]))) lx.p++;
        lx.p += 2;
        break;
      }
    }
    ops = [];
  }
  return runs;
}
