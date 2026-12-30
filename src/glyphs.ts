// Calidad de las jugadas: los signos de los libros (!, ?!, ??…) y la valoración del motor
// con las mismas categorías, para que se lean igual en Analizar, Practicar y los libros.
import { Chess, type Square } from 'chess.js';

export type MoveKind =
  | 'brilliant' | 'great' | 'best' | 'excellent' | 'good' | 'interesting'
  | 'inaccuracy' | 'mistake' | 'blunder' | 'forced';

export interface KindInfo {
  symbol: string;
  /** Nombre corto: «Golpe maestro», «Fallo grave»… */
  label: string;
  /** Frase para el comentario de la jugada. */
  says: string;
}

export const KINDS: Record<MoveKind, KindInfo> = {
  brilliant: { symbol: '!!', label: 'Golpe maestro', says: 'Un golpe maestro: entrega material y es lo mejor de la posición.' },
  great: { symbol: '!', label: 'Jugada clave', says: 'Una jugada clave: la única que mantiene la ventaja o salva la posición.' },
  best: { symbol: '1', label: 'Primera opción', says: 'Es la jugada que elige el motor.' },
  excellent: { symbol: '≈', label: 'Casi igual', says: 'Casi tan buena como la mejor.' },
  good: { symbol: '·', label: 'Correcta', says: 'Una jugada aceptable: pierde muy poco.' },
  interesting: { symbol: '!?', label: 'Interesante', says: 'Una jugada interesante: arriesgada, con ideas, aunque quizá no sea la más precisa.' },
  inaccuracy: { symbol: '?!', label: 'Dudosa', says: 'Una jugada dudosa: había algo mejor.' },
  mistake: { symbol: '?', label: 'Fallo', says: 'Un fallo: empeora claramente la posición.' },
  blunder: { symbol: '??', label: 'Fallo grave', says: 'Un fallo grave: puede perder la partida.' },
  forced: { symbol: '□', label: 'Obligada', says: 'Era la única jugada legal (o la única que no pierde).' },
};

/** Orden para los resúmenes, de mejor a peor. */
export const KIND_ORDER: MoveKind[] = ['brilliant', 'great', 'best', 'excellent', 'good', 'interesting', 'forced', 'inaccuracy', 'mistake', 'blunder'];

// ── Signos de los libros ──────────────────────────────────────────────

const GLYPH_KIND: Record<string, MoveKind> = { '!!': 'brilliant', '!': 'great', '!?': 'interesting', '?!': 'inaccuracy', '?': 'mistake', '??': 'blunder', '□': 'forced' };
/** NAG de PGN ($1…$7) → signo. */
export const NAG_GLYPH: Record<string, string> = { $1: '!', $2: '?', $3: '!!', $4: '??', $5: '!?', $6: '?!', $7: '□', $8: '□' };

/** Signo de calidad al final de un token («Cf3!», «e4?!»). */
export function glyphOf(token: string): string | undefined {
  const m = token.match(/(!!|\?\?|!\?|\?!|!|\?|□)(?=[+#‡†]*[,;.)]*$)/);
  return m ? m[1] : undefined;
}

export const glyphKind = (g?: string): MoveKind | undefined => (g ? GLYPH_KIND[g] : undefined);

// ── Valoración de la posición (+−, ±, =, ∞…) ─────────────────────────

const ASSESS: [RegExp, string, string][] = [
  [/^(\+[-−–]|1-0)$/, '+−', 'Las blancas tienen ventaja decisiva.'],
  [/^(±|\+\/[-−–])$/, '±', 'Las blancas tienen clara ventaja.'],
  [/^(⩲|\+\/=|\+=)$/, '⩲', 'Las blancas están algo mejor.'],
  [/^=$/, '=', 'La posición está igualada.'],
  [/^(∞)$/, '∞', 'La posición no está clara.'],
  [/^(=\/∞|∞\/=)$/, '=/∞', 'Hay compensación por el material.'],
  [/^(⩱|=\/\+|=\+)$/, '⩱', 'Las negras están algo mejor.'],
  [/^(∓|[-−–]\/\+)$/, '∓', 'Las negras tienen clara ventaja.'],
  [/^([-−–]\+|0-1)$/, '−+', 'Las negras tienen ventaja decisiva.'],
];
const NAG_ASSESS: Record<string, string> = { $10: '=', $11: '=', $13: '∞', $14: '⩲', $15: '⩱', $16: '±', $17: '∓', $18: '+−', $19: '−+', $44: '=/∞', $45: '=/∞' };

/** Normaliza un símbolo de valoración (o un NAG). */
export function assessOf(token: string): string | undefined {
  if (NAG_ASSESS[token]) return NAG_ASSESS[token];
  const t = token.replace(/[,;.)]+$/, '');
  for (const [re, sym] of ASSESS) if (re.test(t)) return sym;
  return undefined;
}

export function assessText(sym: string): string {
  return ASSESS.find(([, s]) => s === sym)?.[2] ?? '';
}

// ── Valoración del motor ─────────────────────────────────────────────

const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/** Material que un bando puede perder en una casilla si el rival la captura ahora. */
function exposure(c: Chess, sq: Square, owner: 'w' | 'b'): number {
  const piece = c.get(sq);
  if (!piece || piece.color !== owner || piece.type === 'k') return 0;
  const caps = c.moves({ verbose: true }).filter((m) => m.to === sq && m.captured);
  if (!caps.length) return 0;
  const cheapest = Math.min(...caps.map((m) => VALUE[m.piece]));
  const defended = c.attackers(sq, owner).length > 0;
  return defended ? Math.max(0, VALUE[piece.type] - cheapest) : VALUE[piece.type];
}

function exposed(c: Chess, owner: 'w' | 'b'): Map<string, number> {
  const out = new Map<string, number>();
  for (const row of c.board()) for (const p of row) {
    if (!p || p.color !== owner || p.type === 'p') continue;
    const v = exposure(c, p.square, owner);
    if (v >= 2) out.set(p.square, v);
  }
  return out;
}

/**
 * ¿La jugada entrega material? Mira si, tras ella, el rival puede ganar una pieza
 * que antes no estaba en el aire (la que se mueve u otra que se deja colgando).
 */
export function isSacrifice(fen: string, san: string): boolean {
  const c = new Chess(fen);
  let mv;
  try { mv = c.move(san); } catch { return false; }
  if (c.isCheckmate()) return false;
  const me = mv.color;
  const gained = mv.captured ? VALUE[mv.captured] : 0;
  // Lo que ya estaba en el aire antes de mover (como si el rival jugara).
  let before = new Map<string, number>();
  try {
    const parts = fen.split(' '); parts[1] = parts[1] === 'w' ? 'b' : 'w'; parts[3] = '-';
    before = exposed(new Chess(parts.join(' ')), me);
  } catch { /* posición sin «jugada nula» posible */ }
  const after = exposed(c, me);
  let worst = 0;
  for (const [sq, v] of after) {
    const moved = sq === mv.to;
    const was = moved ? (before.get(mv.from) ?? 0) : (before.get(sq) ?? 0);
    if (v > was) worst = Math.max(worst, v - (moved ? gained : 0));
  }
  return worst >= 2;
}

/** Precisión de una jugada (0–100) según lo que pierde en probabilidad de ganar, como Lichess. */
export function moveAccuracy(loss: number): number {
  const a = 103.1668 * Math.exp(-0.04354 * Math.max(0, loss)) - 3.1669;
  return Math.max(0, Math.min(100, a));
}

export interface Judged {
  kind: MoveKind;
  /** Puntos de probabilidad de ganar perdidos (0–100). */
  loss: number;
  best?: string;
}

/**
 * Clasifica una jugada.
 * @param before probabilidad de ganar del que mueve con la mejor jugada (0–100)
 * @param after  probabilidad de ganar del que mueve tras la jugada hecha
 * @param second la de la segunda mejor jugada, si se conoce
 */
export function classify(fen: string, san: string, bestSan: string | undefined, before: number, after: number, second?: number): Judged {
  const loss = Math.max(0, before - after);
  const c = new Chess(fen);
  const legal = c.moves().length;
  const isBest = bestSan === san;
  const sac = isSacrifice(fen, san);
  const best = isBest ? undefined : bestSan;
  let kind: MoveKind;
  if (legal === 1) kind = 'forced';
  else if (loss >= 15) kind = 'blunder';
  else if (loss >= 10) kind = 'mistake';
  else if (loss >= 5) kind = sac ? 'interesting' : 'inaccuracy';
  else if (sac && loss < 2 && after >= 45 && before < 93) kind = 'brilliant';
  else if (isBest && second !== undefined && before - second >= 15 && before < 93 && after >= 30) kind = 'great';
  else if (isBest) kind = 'best';
  else if (sac) kind = 'interesting';
  else if (loss < 2) kind = 'excellent';
  else kind = 'good';
  return { kind, loss, best };
}

/** Insignia HTML con el signo de una categoría. */
export function markHtml(kind?: MoveKind, from: 'engine' | 'book' = 'engine'): string {
  if (!kind) return '';
  const k = KINDS[kind];
  const who = from === 'book' ? ' (según el libro)' : '';
  return `<span class="mark ${kind}" title="${k.label}${who}" aria-label="${k.label}${who}">${k.symbol}</span>`;
}

// ── Lo que dice el libro ─────────────────────────────────────────────

const BOOK_SAYS: Record<MoveKind, string> = {
  brilliant: 'El autor la marca con «!!»: una jugada brillante, de las que deciden la partida.',
  great: 'El autor la marca con «!»: una buena jugada, la que pide la posición.',
  interesting: 'El autor la marca con «!?»: una jugada interesante, con ideas y algo de riesgo.',
  inaccuracy: 'El autor la marca con «?!»: una jugada dudosa; había algo mejor.',
  mistake: 'El autor la marca con «?»: un error.',
  blunder: 'El autor la marca con «??»: un error grave.',
  forced: 'El autor la marca con «□»: la única jugada.',
  best: '', excellent: '', good: '',
};

/** Frases con lo que el libro opina de la jugada y de la posición resultante. */
export function bookOpinion(m: { glyph?: string; assess?: string }): string[] {
  const out: string[] = [];
  const k = glyphKind(m.glyph);
  if (k && BOOK_SAYS[k]) out.push(BOOK_SAYS[k]);
  if (m.assess) out.push(`Valoración del libro (${m.assess}): ${assessText(m.assess).replace(/^./, (c) => c.toLowerCase())}`);
  return out;
}

/** ¿El libro considera mala la jugada? */
export const bookSaysBad = (m: { glyph?: string }) => ['inaccuracy', 'mistake', 'blunder'].includes(glyphKind(m.glyph) ?? '');
