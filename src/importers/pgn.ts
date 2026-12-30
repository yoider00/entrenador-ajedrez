import { Chess } from 'chess.js';
import { START_FEN, uid, type BookMove, type Chapter, type Study } from '../db';
import { toSan, guessLang } from '../notation';
import { NAG_GLYPH, assessOf, glyphOf } from '../glyphs';

export interface PgnGame {
  headers: Record<string, string>;
  study: Study;
  error?: string;
}

/** Separa un archivo PGN en partidas. */
export function splitPgn(text: string): string[] {
  const clean = text.replace(/\r/g, '').replace(/^﻿/, '');
  const parts = clean.split(/\n(?=\s*\[Event\s)/);
  return parts.map((p) => p.trim()).filter((p) => p.length > 0);
}

/**
 * Lee una partida: cabeceras, línea principal, comentarios {…} y variantes (…).
 * Las variantes se guardan como texto junto a la jugada a la que responden.
 */
export function parsePgnGame(raw: string): PgnGame {
  const headers: Record<string, string> = {};
  const body = raw.replace(/^\s*\[(\w+)\s+"((?:[^"\\]|\\.)*)"\]\s*$/gm, (_m, k: string, v: string) => {
    headers[k] = v.replace(/\\"/g, '"');
    return '';
  });
  const fen = headers.FEN && headers.SetUp !== '0' ? headers.FEN : START_FEN;
  const chess = new Chess(fen);
  const moves: BookMove[] = [];
  let intro = '';
  let error: string | undefined;
  const lang = guessLang(body);

  let i = 0;
  const n = body.length;
  const lastMove = () => moves[moves.length - 1];
  const addComment = (c: string) => {
    const text = c.replace(/\[%[^\]]*\]/g, '').replace(/\s+/g, ' ').trim();
    if (!text) return;
    const m = lastMove();
    if (m) m.comment = m.comment ? `${m.comment} ${text}` : text;
    else intro = intro ? `${intro} ${text}` : text;
  };

  while (i < n && !error) {
    const ch = body[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === '{') {
      const end = body.indexOf('}', i);
      addComment(body.slice(i + 1, end < 0 ? n : end));
      i = end < 0 ? n : end + 1;
      continue;
    }
    if (ch === ';') {
      const end = body.indexOf('\n', i);
      addComment(body.slice(i + 1, end < 0 ? n : end));
      i = end < 0 ? n : end + 1;
      continue;
    }
    if (ch === '(') {
      let depth = 0; let j = i;
      for (; j < n; j++) {
        if (body[j] === '{') { const e = body.indexOf('}', j); j = e < 0 ? n : e; continue; }
        if (body[j] === '(') depth++;
        else if (body[j] === ')') { depth--; if (depth === 0) break; }
      }
      const text = body.slice(i + 1, j).replace(/\s+/g, ' ').trim();
      const m = lastMove();
      if (m && text) (m.variations ??= []).push(text);
      i = j + 1;
      continue;
    }
    const tok = body.slice(i).match(/^\S+/)![0].replace(/[(){}]/g, (c) => c);
    const cut = tok.search(/[({;]/);
    const word = cut > 0 ? tok.slice(0, cut) : tok;
    i += word.length || 1;
    if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(word)) break;
    if (/^\$\d+$/.test(word)) {
      const m = lastMove();
      if (m && NAG_GLYPH[word]) m.glyph = NAG_GLYPH[word];
      else if (m && assessOf(word)) m.assess = assessOf(word);
      continue;
    }
    if (lastMove() && assessOf(word)) { lastMove().assess = assessOf(word); continue; }
    if (lastMove() && /^(!!|\?\?|!\?|\?!|!|\?|□)$/.test(word)) { lastMove().glyph = word; continue; }
    const w = word.replace(/^\d+\.(\.\.)?/, '').replace(/^\.+/, '');
    if (!w) continue;
    const first = toSan(w, lang);
    if (!first) continue;
    const other = toSan(w, lang === 'en' ? 'es' : 'en');
    const mv = tryMove(chess, first) ?? (other ? tryMove(chess, other) : null);
    if (mv) moves.push({ san: mv, ...(glyphOf(w) ? { glyph: glyphOf(w) } : {}) });
    else error = `Jugada no válida: ${word} (después de ${moves.length} jugadas)`;
  }

  const white = headers.White && headers.White !== '?' ? headers.White : '';
  const black = headers.Black && headers.Black !== '?' ? headers.Black : '';
  const title = white || black ? `${white || '?'} – ${black || '?'}` : headers.Event && headers.Event !== '?' ? headers.Event : 'Partida';
  return { headers, study: { id: uid(), title, fen, moves, intro: intro || undefined }, error };
}

export function tryMove(chess: Chess, san: string): string | null {
  try { return chess.move(san).san; } catch { return null; }
}

/** Agrupa las partidas de un PGN en capítulos usando una cabecera (por defecto Event). */
export function pgnToChapters(text: string, groupBy = 'Event'): { chapters: Chapter[]; errors: string[] } {
  const chapters: Chapter[] = [];
  const byKey = new Map<string, Chapter>();
  const errors: string[] = [];
  for (const raw of splitPgn(text)) {
    const g = parsePgnGame(raw);
    if (g.error) errors.push(`${g.study.title}: ${g.error}`);
    if (g.study.moves.length === 0 && !g.study.intro) continue;
    const key = (g.headers[groupBy] && g.headers[groupBy] !== '?' ? g.headers[groupBy] : 'Sin capítulo').trim();
    let ch = byKey.get(key);
    if (!ch) { ch = { id: uid(), title: key, studies: [] }; byKey.set(key, ch); chapters.push(ch); }
    if (groupBy !== 'Event' && g.headers.Event && g.headers.Event !== '?' && g.study.title === 'Partida') g.study.title = g.headers.Event;
    ch.studies.push(g.study);
  }
  return { chapters, errors };
}
