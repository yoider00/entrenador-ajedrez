// Piezas de interfaz para los comentarios del entrenador.
import { Chess } from 'chess.js';
import { h } from './ui';
import { figurine, escapeHtml } from './notation';
import { explainMove, type MoveContext, type Plans, type SidePlans } from './coach';

/** Texto con las jugadas dibujadas con figuras. */
export const rich = (text: string) => figurine(escapeHtml(text));

/** Número de jugada al estilo del libro: «12.» o «12…». */
export function moveLabel(fenBefore: string, san: string) {
  const [, turn, , , , full] = fenBefore.split(' ');
  return `${full ?? 1}${turn === 'w' ? '.' : '…'} ${san}`;
}

/** Bloque «qué hace esta jugada». */
export function moveNote(title: string, lines: string[], kind: '' | 'warn' | 'alt' = ''): HTMLElement {
  return h(`section.coach-note${kind ? '.' + kind : ''}`, {},
    h('h3', { html: rich(title) }),
    h('ul', {}, ...lines.map((l) => h('li', { html: rich(l) }))));
}

/** Explica una jugada SAN jugada desde `fen` y la devuelve como bloque. */
export function explainNote(title: string, fen: string, san: string, opts: MoveContext & { kind?: '' | 'warn' | 'alt' } = {}) {
  return moveNote(title, explainMove(fen, san, opts), opts.kind ?? '');
}

/** La jugada anterior de una partida, para reconocer recapturas. */
export function prevMove(startFen: string, sans: string[], upto: number): MoveContext['prev'] {
  if (upto <= 0) return undefined;
  const c = new Chess(startFen);
  let last;
  for (let i = 0; i < upto; i++) { try { last = c.move(sans[i]); } catch { return undefined; } }
  return last ? { to: last.to, captured: last.captured } : undefined;
}

function sideBlock(name: string, p: SidePlans, open: boolean, toMove: boolean) {
  return h('details.coach-side', { open },
    h('summary', {}, name, toMove ? h('span.small.muted', {}, ' · les toca jugar') : ''),
    h('h4', {}, 'Para atacar'),
    h('ul', {}, ...p.attack.map((l) => h('li', { html: rich(l) }))),
    h('h4', {}, 'Para defender'),
    h('ul', {}, ...p.defense.map((l) => h('li', { html: rich(l) }))));
}

/** Bloque de planes de los dos bandos; el bando que mueve, abierto y primero. */
export function plansView(plans: Plans, fen: string, suggestion?: { san: string; why: string[]; line: string } | null): HTMLElement {
  const turn = new Chess(fen).turn();
  const white = sideBlock('Blancas', plans.white, turn === 'w', turn === 'w');
  const black = sideBlock('Negras', plans.black, turn === 'b', turn === 'b');
  return h('section.coach-plans', {},
    h('h3', {}, 'Planes en esta posición'),
    h('p.coach-summary', {}, plans.summary.join(' ')),
    suggestion ? h('div.coach-idea', {},
      h('p', { html: `<b>Idea del motor:</b> ${rich(suggestion.san)}. ${rich(suggestion.why.join(' '))}` }),
      h('p.small.muted', { html: `Línea: ${rich(suggestion.line)}` })) : '',
    plans.opening ? h('div.coach-opening', {},
      h('p', {}, h('b', {}, plans.opening.name)),
      h('p', { html: `<span class="muted">Blancas:</span> ${rich(plans.opening.white)}` }),
      h('p', { html: `<span class="muted">Negras:</span> ${rich(plans.opening.black)}` })) : '',
    ...(turn === 'w' ? [white, black] : [black, white]));
}

/** FEN de cada posición desde `startFen` siguiendo `sans` hasta `upto` jugadas. */
export function fenHistory(startFen: string, sans: string[], upto = sans.length): string[] {
  const c = new Chess(startFen);
  const out = [c.fen()];
  for (let i = 0; i < upto; i++) { try { c.move(sans[i]); out.push(c.fen()); } catch { break; } }
  return out;
}
