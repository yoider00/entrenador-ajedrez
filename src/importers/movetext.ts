// Lector de partidas en texto corrido (libros en PDF con texto, EPUB, OCR).
//
// En vez de reconocer jugadas solo por su forma, sigue la partida en un tablero:
// una palabra es una jugada si es legal en la posición. Eso permite leer libros
// con figuras tipográficas (¤f3), sin puntos tras el número (1 e4 e5 2 ¤f3) y
// OCR que estropea las piezas (lbe3, l:r.ae8): la casilla de destino y la
// legalidad bastan para saber qué pieza fue, y el lector aprende el "disfraz"
// que el OCR de cada libro da a cada pieza.
import { Chess, type Move } from 'chess.js';
import { START_FEN, uid, type BookMove, type Chapter, type Study } from '../db';
import { toSan } from '../notation';
import { assessOf, glyphOf } from '../glyphs';

/** Signos que el libro pone a cada jugada, por la posición a la que lleva. */
const ANNOTS = new Map<string, { glyph?: string; assess?: string }>();
const annotate = (fen: string, a: { glyph?: string; assess?: string }) => {
  if (!a.glyph && !a.assess) return;
  ANNOTS.set(fen, { ...ANNOTS.get(fen), ...Object.fromEntries(Object.entries(a).filter(([, v]) => v)) });
};
/** BookMove con los signos que el libro le dio. */
const bookMove = (san: string, fen: string): BookMove => ({ san, ...ANNOTS.get(fen) });

export interface Block { text: string; page?: number; heading?: boolean }

interface Tok {
  /** Texto tal cual, para los comentarios. */
  raw: string;
  /** Sin paréntesis ni puntuación alrededor. */
  core: string;
  page?: number;
  lineStart: boolean;
  /** Profundidad de paréntesis en este token. */
  depth: number;
  heading?: string;
  /** El token cierra un paréntesis. */
  closes: boolean;
}

// Fuentes de figuras habituales en libros en español (Diagram, ChessBase…): ¢ rey, £ dama, ¦ torre, ¥ alfil, ¤ caballo.
const FONT_FIG: Record<string, string> = { '¢': '♔', '£': '♕', '¦': '♖', '¥': '♗', '¤': '♘' };
const FIG_TO_LETTER: Record<string, string> = {
  '♔': 'K', '♕': 'Q', '♖': 'R', '♗': 'B', '♘': 'N', '♚': 'K', '♛': 'Q', '♜': 'R', '♝': 'B', '♞': 'N',
};
const LETTER_TO_FIG: Record<string, string> = { K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘' };

const ORDINAL = 'primer[oa]?|segund[oa]|tercer[oa]?|cuart[oa]|quint[oa]|sext[oa]|s[eé]ptim[oa]|octav[oa]|noven[oa]|d[eé]cim[oa]|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|one|two|three|four|five|six|seven|eight|nine|ten|first|second|third';
// El número u ordinal es obligatorio: «parte débil…» o «tema en cuestión» son frases, no capítulos.
const HEADING = new RegExp(`^\\s*(cap[ií]tulo|chapter|lecci[oó]n|lesson|parte|part|tema|unidad)\\s+([0-9]{1,3}|[IVXLC]{1,6}|${ORDINAL})(?![\\wáéíóúñ])[^\\n]{0,70}$`, 'i');
const RESULT = /^(1-0|0-1|½-½|1\/2-1\/2|½:½|0:1|1:0)$/;
const ELLIPSIS = /^[.…•·]{2,}$|^…$/;
const DOTS_ONLY = /^[.…•·,]+$/;
const ANNOT = /^(\(?D\)?|[!?+#=±∓∞⩲⩱⇆→↑△□⊥⊕]+|\+\/?[-=]|[-=]\/?\+|=\/∞|N|TN)$/;
// Palabras que, justo antes de un número de jugada, indican que lo que sigue es una variante y no la partida.
const CONNECT = new Set(['con', 'si', 'tras', 'o', 'u', 'y', 'e', 'por', 'ejemplo', 'amenaza', 'amenazando', 'amenazaba',
  'seguiría', 'sigue', 'seguido', 'sería', 'era', 'es', 'después', 'ante', 'a', 'de', 'del', 'que', 'como', 'mediante',
  'contra', 'entonces', 'pero', 'aunque', 'cuando', 'mejor', 'malo', 'peor', 'perdía', 'ganaba', 'ganaría', 'perdería',
  'with', 'if', 'after', 'or', 'and', 'then', 'threatening', 'threatens', 'better', 'worse', 'instead', 'since',
  'variante', 'línea', 'idea', 'posible', 'jugar', 'pierde', 'gana', 'tablas']);
// …salvo que dos palabras antes se diga que así siguió la partida.
const PLAYED = /^(siguió|siguieron|continuó|continuaron|prosiguió|jugó|jugaron|ocurrió|partida|played|continued|followed|textual)$/i;

const OCR_DIGIT: Record<string, string> = { T: '7', I: '1', S: '5', B: '8', Z: '2', ']': '1', '|': '1' };

const lower = (s: string) => s.toLowerCase().replace(/[^a-záéíóúñü]/g, '');

/** Convierte el texto en tokens con su página, quitando guiones de fin de línea. */
function tokenize(blocks: Block[]): Tok[] {
  const all = blocks.map((b) => b.text).join('\n');
  const useFontFig = (all.match(/[¢£¤¥¦]\s?x?[a-h][1-8]/g) ?? []).length >= 15;
  const toks: Tok[] = [];
  let depth = 0;
  for (const b of blocks) {
    let text = b.text;
    if (useFontFig) text = text.replace(/[¢£¤¥¦]/g, (c) => FONT_FIG[c]);
    // Figura separada de la casilla: "♘ c3" → "♘c3".
    text = text.replace(/([♔♕♖♗♘♚♛♜♝♞])\s+(?=[a-h1-8]?x?[a-h][1-8])/g, '$1');
    // "desa-\nrrollo" → "desarrollo"
    text = text.replace(/([a-záéíóúñ])-\s*\n\s*([a-záéíóúñ])/g, '$1$2');
    const lines = text.split('\n');
    for (const line of lines) {
      const t = line.trim();
      if (!t) continue;
      if (b.heading || HEADING.test(t)) { toks.push({ raw: t, core: t, page: b.page, lineStart: true, depth: 0, heading: t, closes: false }); depth = 0; continue; }
      let first = true;
      for (let w of t.split(/\s+/)) {
        // "12.e4", "9...♘h5", "1.e4e5"? → número y jugada por separado
        const m = w.match(/^\(?(\d{1,3})(\.{1,4}|…)([^\d.…].*)$/);
        const parts = m ? [w.slice(0, w.length - m[3].length), m[3]] : [w];
        for (w of parts) {
          const opens = (w.match(/^[([]+/)?.[0].length ?? 0);
          depth += opens;
          const closesN = (w.match(/[)\]]+[.,;:]*$/)?.[0].replace(/[.,;:]/g, '').length ?? 0);
          let core = w.replace(/^[([{"'‘“¡¿]+/, '').replace(/[)\]}"'’”,;:]+$/, '');
          if (!/^\d{1,3}\.+$/.test(core) && !DOTS_ONLY.test(core)) core = core.replace(/\.+$/, '');
          toks.push({ raw: w, core, page: b.page, lineStart: first, depth: Math.max(0, depth), closes: closesN > 0 });
          depth = Math.max(0, depth - closesN);
          if (depth > 0 && toks.length > 1 && toks[toks.length - 1].lineStart && /^[A-ZÁÉÍÓÚ]/.test(core) && depth > 3) depth = 0;
          first = false;
        }
      }
    }
  }
  return toks;
}

/** Aprende qué prefijo de OCR corresponde a cada pieza ("lb" → N). */
class PieceMemory {
  private counts = new Map<string, Map<string, number>>();
  static key(prefix: string) { return prefix.replace(/[x:×]$/, '').replace(/[a-h1-8]$/, '').toLowerCase(); }
  learn(prefix: string, piece: string) {
    const k = PieceMemory.key(prefix);
    if (!k) return;
    const m = this.counts.get(k) ?? new Map<string, number>();
    m.set(piece, (m.get(piece) ?? 0) + 1);
    this.counts.set(k, m);
  }
  guess(prefix: string): string | null {
    const m = this.counts.get(PieceMemory.key(prefix));
    if (!m) return null;
    const ranked = [...m.entries()].sort((a, b) => b[1] - a[1]);
    const total = ranked.reduce((s, [, n]) => s + n, 0);
    return ranked[0][1] >= 2 && ranked[0][1] / total >= 0.75 ? ranked[0][0] : null;
  }
}

const SPANISH_PIECE: Record<string, string> = { R: 'k', D: 'q', T: 'r', A: 'b', C: 'n', P: 'p' };
const ENGLISH_PIECE: Record<string, string> = { K: 'k', Q: 'q', R: 'r', B: 'b', N: 'n', P: 'p' };

/** Intenta leer un token como jugada legal en la posición. Devuelve la jugada o null. */
function readMove(chess: Chess, token: string, mem: PieceMemory, fuzzy: boolean): Move | null {
  let t = token.replace(/\(D\)$/, '').replace(/[!?±∓=+#‡†]+$/, '').replace(/[,;.)]+$/, '');
  if (!t || t.length > 12) return null;
  // Exacta, en español o en inglés (con figuras).
  for (const lang of ['en', 'es'] as const) {
    const san = toSan(t, lang);
    if (!san) continue;
    try { return chess.move(san); } catch { /* siguiente */ }
  }
  if (/^[0O][-–][0O]([-–][0O])?$/.test(t)) {
    const long = t.length > 4;
    try { return chess.move(long ? 'O-O-O' : 'O-O'); } catch { return null; }
  }
  if (!fuzzy) return null;
  // Palabras normales ("Las", "del", "Tal") nunca son jugadas estropeadas.
  if (/^[A-ZÁÉÍÓÚÑ]?[a-záéíóúñü]+$/.test(t)) return null;
  // Arreglos de OCR en la fila: "gT" → "g7"
  t = t.replace(/([a-h])([TISBZ\]|])$/, (_m, f, d) => f + OCR_DIGIT[d]);
  const m = t.match(/^(.{0,6}?)([x:×])?([a-h][1-8])(?:=?([A-Za-z♕♖♗♘]))?$/);
  if (!m) return null;
  const [, prefixRaw, cap, to, promo] = m;
  const prefix = prefixRaw.replace(/^[^\w♔♕♖♗♘@<>{}$%&*]+/, '');
  const legal = chess.moves({ verbose: true }).filter((mv) => mv.to === to);
  if (!legal.length) return null;
  let cands = legal;
  const keep = (f: (mv: Move) => boolean) => { const n = cands.filter(f); if (n.length) cands = n; };
  if (cap) keep((mv) => mv.captured !== undefined);
  else if (cands.some((mv) => !mv.captured)) cands = cands.filter((mv) => !mv.captured).length ? cands.filter((mv) => !mv.captured || !!prefix) : cands;
  if (!prefix) {
    cands = cands.filter((mv) => mv.piece === 'p');
  } else if (/^[a-h]$/.test(prefix)) {
    // "exd5" sin x, o captura de peón
    const pawn = cands.filter((mv) => mv.piece === 'p' && mv.from[0] === prefix);
    if (pawn.length) cands = pawn; else return null;
  } else {
    const first = prefix[0];
    const lettered = SPANISH_PIECE[first] ?? ENGLISH_PIECE[first];
    const fig = FIG_TO_LETTER[first];
    const learned = mem.guess(prefix);
    cands = cands.filter((mv) => mv.piece !== 'p');
    if (fig) keep((mv) => mv.piece === fig.toLowerCase());
    else if (learned) keep((mv) => mv.piece === learned);
    else if (lettered && prefix.length <= 2) keep((mv) => mv.piece === lettered || mv.piece === (ENGLISH_PIECE[first] ?? ''));
    // Desambiguación: la última letra del prefijo puede ser la columna o fila de salida.
    const dis = prefix.slice(-1);
    if (prefix.length > 1 && /[a-h]/.test(dis)) keep((mv) => mv.from[0] === dis);
    if (prefix.length > 1 && /[1-8]/.test(dis)) keep((mv) => mv.from[1] === dis);
  }
  if (promo) keep((mv) => mv.promotion !== undefined);
  // Todas las candidatas iguales salvo la pieza de coronación: elige dama.
  if (cands.length > 1 && cands.every((mv) => mv.promotion && mv.from === cands[0].from)) cands = cands.filter((mv) => mv.promotion === 'q');
  if (cands.length !== 1) return null;
  const mv = chess.move(cands[0].san);
  if (prefix && mv.piece !== 'p') mem.learn(prefix, mv.piece);
  return mv;
}

/** SAN con figuras, para comentarios y variantes. */
const pretty = (san: string) => san.replace(/^[KQRBN]/, (c) => LETTER_TO_FIG[c]).replace(/=([QRBN])/, (_m, c) => '=' + LETTER_TO_FIG[c]);

interface Num { n: number; black: boolean; next: number }

/** ¿Hay un número de jugada en i? Lee "12", "12.", "12...", "12 ..." y "1 2." (OCR). */
function numberAt(toks: Tok[], i: number, expect?: number): Num | null {
  const c = toks[i]?.core;
  if (!c) return null;
  let m = c.match(/^(\d{1,3})(\.{0,4}|…)$/);
  if (!m) return null;
  let n = Number(m[1]);
  let dots = m[2];
  let next = i + 1;
  // "1 4.@g8" → 14 (dígitos separados por el OCR), solo si es el número esperado
  const m2 = toks[next]?.core.match(/^(\d)(\.{0,4}|…)$/);
  if (m2 && expect !== undefined && Number(`${n}${m2[1]}`) === expect && n !== expect) { n = expect; dots = m2[2]; next++; }
  if (n === 0) return null;
  let black = dots.length >= 2 || dots === '…';
  while (toks[next] && DOTS_ONLY.test(toks[next].core) && toks[next].core.length >= 1) {
    if (ELLIPSIS.test(toks[next].core) || toks[next].core === '.' || toks[next].core === '…') black = black || toks[next].core !== '.' || (toks[next + 1]?.core === '.' );
    next++;
  }
  // "17 ... .te6": el token con puntos pegados delante también indica negras
  if (!black && /^\.{2,}/.test(toks[next]?.core ?? '')) black = true;
  return { n, black, next };
}

const isNumberTok = (t?: Tok) => !!t && /^\d{1,3}(\.{0,4}|…)$/.test(t.core);

interface Run { sans: string[]; fens: string[]; end: number; text: string }

/**
 * Lee jugadas seguidas desde el token i en la posición fen (ply = medio-movimientos desde el inicio de la partida).
 * Acepta números que continúan la numeración, puntos suspensivos y anotaciones.
 */
function readRun(fen: string, ply: number, toks: Tok[], i: number, mem: PieceMemory, startDepth: number, strict = true): Run {
  const chess = new Chess(fen);
  const sans: string[] = []; const fens: string[] = [];
  const parts: string[] = [];
  let j = i;
  let p = ply;
  let misses = 0;
  while (j < toks.length) {
    const t = toks[j];
    if (t.heading) break;
    if (t.depth < startDepth) break;
    const white = p % 2 === 0;
    const full = Math.floor(p / 2) + 1;
    if (isNumberTok(t)) {
      const num = numberAt(toks, j, full);
      if (!num) break;
      if (strict && num.n !== full) break;
      if (strict && !white && !num.black && sans.length === 0) break;
      j = num.next;
      continue;
    }
    if (DOTS_ONLY.test(t.core) || ANNOT.test(t.core) || !t.core) {
      if (fens.length && ANNOT.test(t.core)) annotate(fens[fens.length - 1], { glyph: glyphOf(t.core), assess: assessOf(t.core) });
      j++; if (t.closes && t.depth <= startDepth && startDepth > 0) break; continue; }
    const core = t.core.replace(/^\.{2,}/, '');
    const mv = readMove(chess, core, mem, true);
    if (!mv) {
      if (misses === 0 && sans.length > 0 && /^[a-záéíóúñ]{1,2}$/.test(core)) { misses++; j++; continue; } // "y", "o" entre jugadas
      break;
    }
    misses = 0;
    sans.push(mv.san); fens.push(chess.fen());
    annotate(chess.fen(), { glyph: glyphOf(core), assess: assessOf(core.match(/[±∓⩲⩱∞]$|[+\-−–=]\/[+\-−–=∞]$|\+[-−–]$|[-−–]\+$/)?.[0] ?? '') });
    parts.push((white ? `${full}.` : sans.length === 1 ? `${full}…` : '') + pretty(mv.san));
    p++;
    j++;
    if (t.closes && startDepth > 0 && t.depth <= startDepth) break;
  }
  return { sans, fens, end: j, text: parts.join(' ') };
}

interface Game {
  title: string;
  intro?: string;
  page?: number;
  fens: string[];
  moves: BookMove[];
  vars: Map<number, string[]>;
  /** Variantes que empiezan en la jugada que toca: pueden resultar ser la partida. */
  pending: { ply: number; sans: string[]; fens: string[] }[];
  comment: string[];
  closed: boolean;
  /** Token donde la partida dejó de leerse (posible jugada estropeada por el OCR). */
  failTok?: number;
  lastTok: number;
}

/** Busca el nombre de la partida en las líneas anteriores a "1 e4". */
function gameTitle(toks: Tok[], i: number): { title?: string; intro?: string } {
  const lines: string[] = [];
  let cur = '';
  for (let j = i - 1; j >= Math.max(0, i - 80) && lines.length < 8; j--) {
    if (toks[j].heading) break;
    cur = toks[j].raw + (cur ? ' ' + cur : '');
    if (toks[j].lineStart) { lines.push(cur); cur = ''; }
  }
  // Las líneas están en orden inverso (la más cercana primero)
  let title: string | undefined; let place: string | undefined; let white: string | undefined; let black: string | undefined;
  for (const l of lines) {
    const s = l.replace(/\s+/g, ' ').trim();
    const vs = s.match(/^([A-ZÁÉÍÓÚÑ][\wÀ-ÿ.'’ ]{1,32}?)\s+[-–—]\s+([A-ZÁÉÍÓÚÑ][\wÀ-ÿ.'’ ]{1,32})$/);
    if (vs && !title) title = `${vs[1].trim()} – ${vs[2].trim()}`;
    const b = s.match(/^[e●]\s+([A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑa-zà-ÿ.'’ -]{2,30})$/);
    const w = s.match(/^[O0○◯]\s+([A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑa-zà-ÿ.'’ -]{2,30})$/);
    if (b && !black) black = b[1].trim();
    if (w && !white) white = w[1].trim();
    if (!place && /^[A-ZÁÉÍÓÚ][^.]{2,40},?\s+(1[89]\d\d|20\d\d)$/.test(s)) place = s;
  }
  if (!title && white && black) title = `${white} – ${black}`;
  return { title, intro: place };
}

function levenshtein(a: string, b: string) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

/** Deduce una jugada ilegible: legal, compatible con la jugada siguiente del libro y la más parecida a lo impreso. */
function recover(fen: string, printed: string, toks: Tok[], nextIdx: number, nextPly: number, mem: PieceMemory): { san: string; fen: string } | null {
  const chess = new Chess(fen);
  const tok = printed.replace(/\(D\)$/, '').replace(/[!?+#=±]+$/, '').replace(/[x:×]/g, '');
  const scored: { san: string; fen: string; d: number }[] = [];
  for (const mv of chess.moves({ verbose: true })) {
    chess.move(mv);
    const after = chess.fen();
    chess.undo();
    const look = readRun(after, nextPly, toks, nextIdx, new PieceMemory(), 0);
    if (!look.sans.length) continue;
    const core = mv.san.replace(/^[KQRBN]/, '').replace(/[+#x]/g, '');
    const tail = tok.slice(-core.length).replace(/[lIi\]]$/, '1').replace(/T$/, '7').replace(/S$/, '5').replace(/Z$/, '2');
    if (/^O-O/.test(mv.san) !== /^[0O]-[0O]/.test(tok)) continue;
    scored.push({ san: mv.san, fen: after, d: levenshtein(tail, core) + (look.sans.length > 1 ? 0 : 0.5) });
  }
  scored.sort((a, b) => a.d - b.d);
  if (!scored.length || scored[0].d > 1.5 || (scored[1] && scored[1].d <= scored[0].d)) return null;
  void mem;
  return scored[0];
}

/** Extrae capítulos con partidas (y fragmentos sin posición) del texto de un libro. */
export function readMovetext(blocks: Block[]): { chapters: Chapter[]; games: number; fragments: { page: number; text: string }[] } {
  ANNOTS.clear();
  const toks = tokenize(blocks);
  const mem = new PieceMemory();
  const chapters: Chapter[] = [];
  let chapter: Chapter = { id: uid(), title: 'Inicio', studies: [], page: 1 };
  const fragmentList: { page: number; text: string }[] = [];
  chapters.push(chapter);
  let game: Game | null = null;
  let games = 0;

  const flushComment = (g: Game) => {
    const text = g.comment.join(' ').replace(/\s+/g, ' ').trim();
    g.comment = [];
    if (!text || !/[A-Za-zÀ-ÿ]{3}/.test(text)) return;
    const last = g.moves[g.moves.length - 1];
    if (!last) { g.intro = [g.intro, text].filter(Boolean).join(' · ').slice(0, 400); return; }
    const clip = text.length > 900 ? text.slice(0, 900).replace(/\s\S*$/, '') + '…' : text;
    last.comment = last.comment ? `${last.comment} ${clip}` : clip;
  };
  const closeGame = () => {
    if (!game) return;
    // Lo último antes de cerrar suele ser ya texto de otra cosa: solo se guarda si es corto.
    if (game.comment.join(' ').length < 400) flushComment(game); else game.comment = [];
    // Las partidas reales empiezan con una apertura razonable; "1.f3 g5 2.e4…" suele ser texto mal leído.
    const opening = /^(e4|d4|c4|Nf3|g3|b3|f4|Nc3|b4|e3|d3|c3|g4|Nh3|a3|h3)$/.test(game.moves[0]?.san ?? '') && !/^(f3|h4|a4|Na3)$/.test(game.moves[0]?.san ?? '');
    if (game.moves.length >= 8 && opening) {
      for (const [ply, list] of game.vars) {
        const target = game.moves[ply] ?? game.moves[ply - 1];
        if (target) (target.variations ??= []).push(...list.slice(0, 6));
      }
      games++;
      const n = chapter.studies.filter((s) => !s.pendingText).length + 1;
      chapter.studies.push({ id: uid(), title: game.title || `Partida ${n}`, fen: START_FEN, moves: game.moves, intro: game.intro, page: game.page });
    }
    game = null;
  };
  const noteFail = (g: Game, end: number) => {
    const c = toks[end]?.core ?? '';
    g.failTok = !isNumberTok(toks[end]) && c.length <= 10 && /[a-h][1-8lITSBZ]|[0O]-[0O]/.test(c) ? end : undefined;
  };
  const addMain = (g: Game, sans: string[], fens: string[], end: number) => {
    flushComment(g);
    for (let k = 0; k < sans.length; k++) { g.moves.push(bookMove(sans[k], fens[k])); g.fens.push(fens[k]); }
    g.pending = [];
    g.lastTok = end;
  };

  let i = 0;
  while (i < toks.length) {
    const t = toks[i];
    if (t.heading) {
      closeGame();
      chapter = { id: uid(), title: t.heading.replace(/\s+/g, ' ').slice(0, 90), studies: [], page: t.page };
      chapters.push(chapter);
      i++; continue;
    }
    if (game && RESULT.test(t.core)) { game.closed = true; closeGame(); i++; continue; }
    if (game && i - game.lastTok > 2500) closeGame();

    const expect = game ? Math.floor(game.moves.length / 2) + 1 : undefined;
    const num = isNumberTok(t) ? numberAt(toks, i, expect) : null;
    if (!num) {
      if (game) game.comment.push(t.raw.replace(/[¢£¤¥¦]/g, (c) => FONT_FIG[c] ?? c));
      i++; continue;
    }

    // Contexto: ¿el número es parte de la partida o de una variante en el comentario?
    const prev = toks[i - 1]?.core ?? '';
    const prev2 = toks[i - 2]?.core ?? '';
    const prevRaw = toks[i - 1]?.raw ?? '';
    const played = PLAYED.test(lower(prev)) || PLAYED.test(lower(prev2));
    // A mitad de frase, tras una palabra en minúscula, un número suele ser una variante del comentario.
    const midSentence = !t.lineStart && /^[a-záéíóúñü]/.test(prevRaw) && !/[.!?:)]$/.test(prevRaw);
    const asVariation = t.depth > 0 || (!played && (CONNECT.has(lower(prev)) || midSentence));

    if (game) {
      const len = game.moves.length;
      let ply = (num.n - 1) * 2 + (num.black ? 1 : 0);
      // Estilo "18 ♘d5 … 18 ♕b7": el número repetido introduce la jugada de las negras.
      if (!num.black && ply === len - 1 && len % 2 === 1 && !asVariation) ply = len;
      if (ply === len && !asVariation) {
        const run = readRun(game.fens[len], len, toks, num.next, mem, 0);
        if (run.sans.length) { addMain(game, run.sans, run.fens, run.end); noteFail(game, run.end); i = run.end; continue; }
        game.failTok = num.next;
      } else if (ply === len + 1 && !asVariation && game.failTok !== undefined && i - game.failTok < 600) {
        // Una jugada ilegible por el OCR: se deduce de la siguiente y de su parecido con lo impreso.
        const fixed = recover(game.fens[len], toks[game.failTok].core, toks, num.next, len + 1, mem);
        if (fixed) {
          addMain(game, [fixed.san], [fixed.fen], game.failTok + 1);
          const run = readRun(fixed.fen, len + 1, toks, num.next, mem, 0);
          addMain(game, run.sans, run.fens, run.end); noteFail(game, run.end);
          i = run.end; continue;
        }
      } else if (ply <= len && ply >= 0) {
        const run = readRun(game.fens[ply], ply, toks, num.next, mem, t.depth);
        if (run.sans.length) {
          if (ply === len) game.pending.push({ ply, sans: run.sans, fens: run.fens });
          else if (run.sans[0] !== game.moves[ply]?.san) {
            const list = game.vars.get(ply) ?? [];
            list.push(run.text);
            game.vars.set(ply, list);
          }
          game.comment.push(run.text);
          i = run.end; continue;
        }
      } else if (ply > len && !asVariation) {
        // Una variante anterior resultó ser la partida: "La partida siguió con 13 ♖e1 ♗f6 14 ♗e3… Chigorin jugó 14...g5!"
        const cand = game.pending.find((c) => c.ply === len && c.ply + c.sans.length >= ply);
        if (cand) {
          const k = ply - len;
          const keepComment = game.comment;
          game.comment = [];
          addMain(game, cand.sans.slice(0, k), cand.fens.slice(0, k), game.lastTok);
          game.comment = keepComment;
          const run = readRun(game.fens[ply], ply, toks, num.next, mem, 0);
          if (run.sans.length) { addMain(game, run.sans, run.fens, run.end); noteFail(game, run.end); i = run.end; continue; }
        }
      }
    }

    // ¿Empieza una partida nueva?
    if (num.n === 1 && !num.black && !(game && game.moves.length >= 10 && asVariation)) {
      const run = readRun(START_FEN, 0, toks, num.next, mem, t.depth);
      // "1 e4" sola en su línea también empieza partida (libros con una jugada por línea).
      if (run.sans.length >= 2 || (run.sans.length === 1 && t.lineStart)) {
        if (game && (asVariation || (game.moves.length >= 10 && run.sans.length < 4))) {
          // "1 e4 e6" citado dentro del comentario de otra partida
          game.comment.push(run.text);
          i = run.end; continue;
        }
        closeGame();
        const head = gameTitle(toks, i);
        game = { title: head.title ?? '', intro: head.intro, page: t.page, fens: [START_FEN], moves: [], vars: new Map(), pending: [], comment: [], closed: false, lastTok: i };
        addMain(game, run.sans, run.fens, run.end);
        noteFail(game, run.end);
        i = run.end; continue;
      }
    }

    if (game) { game.comment.push(t.raw); i++; continue; }

    // Fragmento sin posición (ejercicio con diagrama): guarda el texto de las jugadas.
    let j = num.next;
    const raw: string[] = [t.raw];
    let moves = 0;
    while (j < toks.length && j - num.next < 40) {
      const c = toks[j].core;
      if (toks[j].heading) break;
      if (isNumberTok(toks[j]) || DOTS_ONLY.test(c) || ANNOT.test(c)) { raw.push(toks[j].raw); j++; continue; }
      if (/^[^\s]{0,5}[a-h][1-8]/.test(c.replace(/^\.+/, '')) && c.length <= 10 || /^[0O]-[0O]/.test(c)) { raw.push(toks[j].raw); moves++; j++; continue; }
      break;
    }
    if (moves >= 1) fragmentList.push({ page: t.page ?? 0, text: raw.join(' ') });
    i = Math.max(j, i + 1);
  }
  closeGame();
  return { chapters, games, fragments: fragmentList };
}

/** Juega un fragmento desde una posición, con la misma tolerancia al OCR. */
export function playFragmentFuzzy(fen: string, text: string): { moves: BookMove[]; played: number; tokens: number } {
  const toks = tokenize([{ text }]);
  const mem = new PieceMemory();
  let i = 0;
  while (i < toks.length && (isNumberTok(toks[i]) || DOTS_ONLY.test(toks[i].core))) i++;
  const chess = new Chess(fen);
  const turnWhite = chess.turn() === 'w';
  const run = readRun(fen, turnWhite ? 0 : 1, toks, i, mem, 0, false);
  const tokens = toks.filter((t) => /[a-h][1-8]|^[0O]-[0O]/.test(t.core)).length;
  return { moves: run.sans.map((san, k) => bookMove(san, run.fens[k])), played: run.sans.length, tokens };
}
