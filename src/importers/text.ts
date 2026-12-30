import { Chess } from 'chess.js';
import { START_FEN, uid, type BookMove, type Chapter, type Study } from '../db';
import { guessLang, toSan, type Lang } from '../notation';
import { tryMove } from './pgn';
import { readMovetext } from './movetext';

/** Partidas del texto de un libro (EPUB o PDF con texto). */
export function extractFromText(blocks: TextBlock[]) {
  const res = readMovetext(blocks);
  return { chapters: res.chapters.filter((c) => c.studies.length), games: res.games, fragments: res.fragments };
}

/** Un trozo de texto del libro con su página (si se conoce) y si es un título de capítulo. */
export interface TextBlock {
  text: string;
  /** Texto tal cual viene del PDF, sin los espacios que se añaden entre trozos. */
  raw?: string;
  page?: number;
  heading?: boolean;
}

const HEADING = /^\s*(cap[ií]tulo|chapter|lecci[oó]n|lesson|parte|part|tema|unidad)\s+([0-9]+|[IVXLC]+|[a-záéíóú]+)\b[^\n]{0,70}$/i;
const NUMBER = /^(\d{1,3})\.(\.\.|…)?(.*)$/;

interface Tok { word: string; page?: number }
interface SeqMove { num: number; white: boolean; token: string; comment: string[] }
interface Seq { moves: SeqMove[]; page?: number; raw: string }

/** Agrupa el texto en capítulos y busca partidas y fragmentos de jugadas. */
/** Lectura antigua por forma de las jugadas (ya no se usa para importar; ver movetext.ts). */
export function extractFromTextLegacy(blocks: TextBlock[], langOpt: Lang = 'auto') {
  const all = blocks.map((b) => b.text).join('\n');
  const lang = langOpt === 'auto' ? guessLang(all) : langOpt;

  // 1) Capítulos
  const groups: { title: string; toks: Tok[] }[] = [];
  let cur = { title: 'Inicio', toks: [] as Tok[] };
  groups.push(cur);
  for (const b of blocks) {
    for (const line of b.text.split(/\n/)) {
      const t = line.trim();
      if (!t) continue;
      if ((b.heading && t.length < 90) || HEADING.test(t)) {
        cur = { title: t.replace(/\s+/g, ' '), toks: [] };
        groups.push(cur);
        continue;
      }
      for (const w of t.split(/\s+/)) cur.toks.push({ word: w, page: b.page });
    }
  }

  const chapters: Chapter[] = [];
  let games = 0; let fragments = 0;
  for (const g of groups) {
    const studies = sequencesToStudies(findSequences(g.toks, lang), lang);
    games += studies.filter((s) => !s.pendingText).length;
    fragments += studies.filter((s) => s.pendingText).length;
    if (studies.length) chapters.push({ id: uid(), title: g.title, studies });
  }
  return { chapters, lang, games, fragments };
}

function isMove(word: string, lang: 'es' | 'en') {
  return toSan(word.replace(/[,;.)]+$/, ''), lang) !== null;
}

function findSequences(toks: Tok[], lang: 'es' | 'en'): Seq[] {
  const seqs: Seq[] = [];
  let seq: Seq | null = null;
  let num = 0; let white = true;
  let gap: string[] = [];

  const close = () => {
    if (seq && seq.moves.length >= 2) seqs.push(seq);
    seq = null; gap = [];
  };

  for (const { word, page } of toks) {
    const m = word.match(NUMBER);
    if (m && Number(m[1]) > 0) {
      const n = Number(m[1]);
      const black = Boolean(m[2]);
      // Un número que no continúa la secuencia actual empieza otra.
      const continues = seq && (n === num || n === num + 1) && gap.length <= 30;
      if (!continues) { close(); seq = { moves: [], page, raw: '' }; }
      else if (gap.length && seq!.moves.length) seq!.moves[seq!.moves.length - 1].comment.push(gap.join(' '));
      gap = [];
      num = n; white = !black;
      seq!.raw += (seq!.raw ? ' ' : '') + word;
      const rest = m[3];
      if (rest && isMove(rest, lang)) { seq!.moves.push({ num, white, token: rest, comment: [] }); white = !white; }
      continue;
    }
    if (seq && isMove(word, lang)) {
      if (gap.length) {
        // Texto entre jugadas sin número: solo vale si es una anotación corta.
        if (gap.length > 3) { close(); continue; }
        seq.moves[seq.moves.length - 1]?.comment.push(gap.join(' '));
        gap = [];
      }
      if (seq.moves.length && seq.moves[seq.moves.length - 1].white === white && !white) { /* negras tras blancas */ }
      seq.moves.push({ num, white, token: word, comment: [] });
      seq.raw += ' ' + word;
      white = !white;
      if (white) num++;
      continue;
    }
    if (seq) {
      if (/^(1-0|0-1|½-½|1\/2-1\/2)$/.test(word)) { close(); continue; }
      gap.push(word);
      if (gap.length > 30) close();
    }
  }
  close();
  return seqs;
}

function sequencesToStudies(seqs: Seq[], lang: 'es' | 'en'): Study[] {
  const studies: Study[] = [];
  // La última partida abierta y sus posiciones, para unir continuaciones y variantes.
  let game: { study: Study; fens: string[] } | null = null;

  for (const seq of seqs) {
    const first = seq.moves[0];
    const ply = (first.num - 1) * 2 + (first.white ? 0 : 1);

    // ¿Continúa la partida abierta o es una variante de ella?
    if (game && ply <= game.study.moves.length) {
      const chess = new Chess(game.fens[ply]);
      const played = playSeq(chess, seq, lang);
      if (played.length >= 1) {
        if (ply === game.study.moves.length) {
          appendMoves(game, played);
        } else if (ply > 0) {
          const target = game.study.moves[ply - 1];
          (target.variations ??= []).push(seq.raw);
        }
        continue;
      }
    }

    if (ply === 0) {
      const chess = new Chess(START_FEN);
      const played = playSeq(chess, seq, lang);
      if (played.length >= 4) {
        const study: Study = { id: uid(), title: `Partida ${studies.filter((s) => !s.pendingText).length + 1}`, fen: START_FEN, moves: [], page: seq.page };
        game = { study, fens: [START_FEN] };
        appendMoves(game, played);
        studies.push(study);
        continue;
      }
    }

    // Fragmento sin posición: hace falta el diagrama.
    studies.push({
      id: uid(),
      title: `Ejercicio p. ${seq.page ?? '?'}`,
      fen: '',
      moves: [],
      page: seq.page,
      pendingText: seq.raw,
    });
  }
  return studies;
}

interface Played { move: BookMove; fen: string }

function playSeq(chess: Chess, seq: Seq, lang: 'es' | 'en'): Played[] {
  const out: Played[] = [];
  for (const m of seq.moves) {
    const tok = m.token.replace(/[,;.)]+$/, '');
    const a = toSan(tok, lang); const b = toSan(tok, lang === 'es' ? 'en' : 'es');
    const san = (a && tryMove(chess, a)) || (b && tryMove(chess, b));
    if (!san) break;
    const comment = m.comment.join(' ').replace(/\s+/g, ' ').trim();
    out.push({ move: { san, comment: comment || undefined }, fen: chess.fen() });
  }
  return out;
}

function appendMoves(game: { study: Study; fens: string[] }, played: Played[]) {
  for (const p of played) { game.study.moves.push(p.move); game.fens.push(p.fen); }
}

/** Convierte el texto de un fragmento en jugadas a partir de una posición. */
export function playFragment(fen: string, text: string, langOpt: Lang = 'auto'): { moves: BookMove[]; stoppedAt?: string } {
  const lang = langOpt === 'auto' ? guessLang(text) : langOpt;
  const chess = new Chess(fen);
  const moves: BookMove[] = [];
  for (const raw of text.split(/\s+/)) {
    const w = raw.replace(NUMBER, '$3').replace(/[,;.)]+$/, '');
    if (!w || /^\d+\.+$/.test(raw)) continue;
    const a = toSan(w, lang); const b = toSan(w, lang === 'es' ? 'en' : 'es');
    if (!a && !b) continue;
    const san = (a && tryMove(chess, a)) || (b && tryMove(chess, b));
    if (!san) return { moves, stoppedAt: raw };
    moves.push({ san });
  }
  return { moves };
}
