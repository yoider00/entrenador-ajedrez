// Convierte los diagramas reconocidos de un libro escaneado en ejercicios:
// cada posición busca su solución en las partidas del libro, en el apartado de
// soluciones (por número) o en las jugadas impresas en la misma página.
import { Chess } from 'chess.js';
import { uid, type BookMove, type Chapter, type Study } from '../db';
import { labelsToFen } from './diagram';
import { plausible } from './tiles';
import { playFragmentFuzzy } from './movetext';

export interface FoundBoard { page: number; labels: string[] }
export interface PageText { page: number; text: string }
export interface Fragment { page: number; text: string }

const placement = (fen: string) => fen.split(' ')[0];

/** Pies de diagrama de una página: "5) Juegan las blancas y consiguen ventaja", "Pregunta 5 … Juegan negras". */
function captions(text: string): { num?: number; side: 'w' | 'b'; caption: string }[] {
  const out: { num?: number; side: 'w' | 'b'; caption: string }[] = [];
  const re = /juegan\s+(?:las\s+)?(blancas|negras)|(blancas|negras)\s+juegan/gi;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const side = (m[1] ?? m[2]).toLowerCase().startsWith('b') ? 'w' : 'b';
    // El pie va desde el anterior hasta el final de esta frase.
    const end = text.indexOf('\n', m.index + m[0].length);
    const before = text.slice(Math.max(last, m.index - 220), end < 0 ? undefined : end).replace(/\s+/g, ' ').trim();
    const num = before.match(/(?:^|\s)(\d{1,3})\s*[).]|pregunta\s*(\d[\d ]{0,3})|diagrama\s*(\d{1,4})/i);
    const n = num ? Number((num[1] ?? num[2] ?? num[3]).replace(/\s/g, '')) : undefined;
    out.push({ num: n, side, caption: before.slice(0, 220) });
    last = end < 0 ? text.length : end;
  }
  return out;
}

/** Bloques numerados del apartado de soluciones: número → texto. */
function solutions(pages: PageText[]): Map<number, string> {
  const out = new Map<number, string>();
  const startIdx = pages.findIndex((p) => /\bsoluci(o|ó)n(es)?\b/i.test(p.text) && /^\s*soluci/im.test(p.text));
  if (startIdx < 0) return out;
  const text = pages.slice(startIdx).map((p) => p.text).join('\n');
  // Números que aumentan de uno en uno al principio de línea: "5) 1.Txd4…", "Pregunta 5."
  // …o «5 1.Txd4»: el número del ejercicio y luego la jugada numerada.
  const re = /(?:^|\n)\s*(?:pregunta\s*)?(\d{1,3})(?:\s*[).:]|\s+(?=\d{1,3}\s*\.))/gi;
  const marks: { n: number; at: number; end: number }[] = [];
  let m: RegExpExecArray | null;
  let expect = 1;
  while ((m = re.exec(text))) {
    const n = Number(m[1]);
    if (n === expect || (marks.length === 0 && n <= 3)) { marks.push({ n, at: m.index, end: m.index + m[0].length }); expect = n + 1; }
  }
  marks.forEach((mk, i) => out.set(mk.n, text.slice(mk.end, marks[i + 1]?.at ?? mk.end + 1500)));
  return out;
}

/** Posiciones de las partidas leídas del texto, para reconocer diagramas que las muestran. */
function gamePositions(chapters: Chapter[]): Map<string, { study: Study; ply: number }> {
  const out = new Map<string, { study: Study; ply: number }>();
  for (const ch of chapters) {
    for (const s of ch.studies) {
      if (!s.moves.length) continue;
      const chess = new Chess(s.fen);
      s.moves.forEach((m, ply) => {
        try { chess.move(m.san); } catch { return; }
        const key = placement(chess.fen());
        if (!out.has(key)) out.set(key, { study: s, ply: ply + 1 });
      });
    }
  }
  return out;
}

function tryLine(fen: string, text: string): BookMove[] {
  const r = playFragmentFuzzy(fen, text);
  // Al menos la mitad de lo que parecían jugadas tiene que haberse podido jugar.
  return r.played >= 1 && r.played >= Math.min(r.tokens, 6) * 0.5 ? r.moves : [];
}

/**
 * Línea de una solución numerada. Si la solución empieza por «1.» la primera jugada es la respuesta,
 * aunque luego el comentario nombre casillas que no son jugadas.
 */
function solutionLine(fen: string, text: string): BookMove[] {
  if (!/^\s*1\s*\.(?!\d)/.test(text)) return tryLine(fen, text);
  const r = playFragmentFuzzy(fen, text);
  return r.moves;
}

export interface RasterResult { studies: { page: number; study: Study }[]; withLine: number; positions: number; unreadable: number }

/** Crea un ejercicio por cada diagrama válido. */
export function diagramStudies(boards: FoundBoard[], pages: PageText[], fragments: Fragment[], chapters: Chapter[]): RasterResult {
  const byPage = new Map<number, FoundBoard[]>();
  for (const b of boards) (byPage.get(b.page) ?? byPage.set(b.page, []).get(b.page)!).push(b);
  const textOf = new Map(pages.map((p) => [p.page, p.text]));
  const sols = solutions(pages);
  const positions = gamePositions(chapters);
  const usedFrag = new Set<Fragment>();
  const studies: { page: number; study: Study }[] = [];
  let withLine = 0; let unreadable = 0;

  for (const [page, list] of [...byPage.entries()].sort((a, b) => a[0] - b[0])) {
    const caps = captions(textOf.get(page) ?? '');
    const capsFit = caps.length === list.length;
    list.forEach((b, k) => {
      if (!plausible(b.labels)) { unreadable++; return; }
      const cap = capsFit ? caps[k] : undefined;
      const pos = labelsToFen(b.labels, true);
      const title = cap?.num !== undefined ? `Diagrama ${cap.num}` : `Diagrama p. ${page}${list.length > 1 ? ` · ${k + 1}` : ''}`;
      const study: Study = { id: uid(), title, fen: '', moves: [], page, intro: cap?.caption };

      // 1) La posición sale en una partida del libro: el ejercicio es encontrar cómo siguió.
      const inGame = positions.get(placement(pos));
      if (inGame) {
        const g = inGame.study;
        const chess = new Chess(g.fen);
        for (const m of g.moves.slice(0, inGame.ply)) chess.move(m.san);
        study.fen = chess.fen();
        study.moves = g.moves.slice(inGame.ply, inGame.ply + 8).map((m) => ({ ...m, variations: undefined }));
        study.title = `${g.title} · jugada ${Math.floor(inGame.ply / 2) + 1}`;
      } else {
        const sides: ('w' | 'b')[] = cap ? [cap.side] : ['w', 'b'];
        let best: { fen: string; moves: BookMove[]; frag?: Fragment } = { fen: labelsToFen(b.labels, (cap?.side ?? 'w') === 'w'), moves: [] };
        for (const side of sides) {
          const fen = labelsToFen(b.labels, side === 'w');
          if (!isLegalStart(fen)) continue;
          // 2) Solución numerada
          const sol = cap?.num !== undefined ? sols.get(cap.num) : undefined;
          if (sol) { const mv = solutionLine(fen, sol); if (mv.length > best.moves.length) best = { fen, moves: mv }; }
          // 3) Jugadas impresas en la misma página o la siguiente (si no hay solución numerada)
          if (sol && best.moves.length) continue;
          for (const f of fragments) {
            if (usedFrag.has(f) || (f.page !== page && f.page !== page + 1)) continue;
            const mv = tryLine(fen, f.text);
            if (mv.length > best.moves.length) best = { fen, moves: mv, frag: f };
          }
        }
        if (best.frag) usedFrag.add(best.frag);
        study.fen = best.fen;
        study.moves = best.moves;
      }
      if (study.moves.length) withLine++;
      studies.push({ page, study });
    });
  }
  return { studies, withLine, positions: studies.length, unreadable };
}

function isLegalStart(fen: string) {
  try { new Chess(fen); return true; } catch { return false; }
}
