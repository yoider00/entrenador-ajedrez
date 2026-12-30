import { Chess } from 'chess.js';
import type { BookMove } from './db';
import { figurine, escapeHtml } from './notation';
import { h } from './ui';
import { moveLabel } from './coachview';
import { assessText, glyphKind, markHtml, type MoveKind } from './glyphs';

/** Signo de la jugada: el del motor si lo hay; si no, el del libro. */
const moveMark = (m: BookMove, engine?: MoveKind) => (engine ? markHtml(engine) : markHtml(glyphKind(m.glyph), 'book'));
const assessNote = (m: BookMove) => (m.assess ? h('div.mnote.assess', {}, h('b', {}, m.assess), ' ', assessText(m.assess)) : null);

/**
 * Lista de jugadas al estilo de un libro impreso: jugadas en negrita con figuras,
 * comentarios en cursiva y variantes entre paréntesis.
 * `shown` limita cuántas jugadas se ven (para no revelar la solución).
 */
export function renderBookLine(opts: {
  moves: BookMove[];
  startFen: string;
  shown?: number;
  current?: number;
  intro?: string;
  onJump?: (ply: number) => void;
}): HTMLElement {
  const { moves, startFen } = opts;
  const shown = opts.shown ?? moves.length;
  const blackFirst = startFen.split(' ')[1] === 'b';
  const fullmove = Number(startFen.split(' ')[5] ?? 1) || 1;
  const wrap = h('div.book-line');
  if (opts.intro) wrap.append(h('p.book-comment', {}, opts.intro));
  let para = h('p.book-moves');
  wrap.append(para);
  for (let i = 0; i < shown; i++) {
    const m = moves[i];
    const white = blackFirst ? i % 2 === 1 : i % 2 === 0;
    const num = fullmove + Math.floor((i + (blackFirst ? 1 : 0)) / 2);
    const prefix = white ? `${num}.` : i === 0 || moves[i - 1]?.comment || moves[i - 1]?.variations ? `${num}…` : '';
    const btn = h('button.mv', {
      html: (prefix ? `<span class="mv-num">${prefix}</span>` : '') + figurine(escapeHtml(m.san)) + moveMark(m)
        + (m.assess ? ` <span class="assess" title="${assessText(m.assess)}">${m.assess}</span>` : ''),
      onclick: () => opts.onJump?.(i + 1),
      'aria-current': opts.current === i + 1 ? 'true' : undefined,
    });
    para.append(btn, ' ');
    if (m.variations?.length) {
      for (const v of m.variations) para.append(h('span.book-var', { html: '(' + figurine(escapeHtml(v)) + ')' }), ' ');
    }
    // Un comentario hecho solo de signos ("□", "+–") no dice nada: no se muestra.
    if (m.comment && /[A-Za-zÀ-ÿ0-9]/.test(m.comment)) {
      wrap.append(h('p.book-comment', {}, m.comment));
      para = h('p.book-moves');
      wrap.append(para);
    }
  }
  if (shown < moves.length) para.append(h('span.mv-hidden', {}, '…'));
  return wrap;
}

/**
 * Lista de jugadas en tabla: número, blancas y negras por fila, como en un tablero en línea.
 * Las jugadas que aún no se han hecho no se ven; la siguiente aparece como un hueco por adivinar.
 */
export function renderMoveTable(opts: {
  moves: BookMove[];
  startFen: string;
  /** Jugadas ya hechas en el tablero. */
  played: number;
  /** Jugada que se está viendo (0 = posición inicial). */
  current: number;
  /** Índices de jugadas que el usuario falló. */
  missed?: Set<number>;
  /** Hay que adivinar la siguiente (se marca el hueco). */
  guessing?: boolean;
  /** Valoración de cada jugada (índice en la lista), como en un análisis. */
  marks?: Map<number, MoveKind>;
  /** Desde esta jugada (índice) la línea es una idea propia, fuera de la teoría. */
  ideaFrom?: number;
  onJump?: (ply: number) => void;
}): HTMLElement {
  const { moves, startFen, played } = opts;
  const blackFirst = startFen.split(' ')[1] === 'b';
  const fullmove = Number(startFen.split(' ')[5] ?? 1) || 1;
  const table = h('div.mtable', { role: 'list' });
  const cell = (i: number) => {
    if (i >= moves.length) return h('span.mcell.blank');
    if (i === played) return h(`span.mcell.slot${opts.guessing ? '.guess' : ''}`, { title: opts.guessing ? 'Tu jugada' : 'Jugada del rival' }, opts.guessing ? '?' : '…');
    if (i > played) return h('span.mcell.blank');
    const m = moves[i];
    const idea = opts.ideaFrom !== undefined && i >= opts.ideaFrom;
    return h(`button.mcell${opts.missed?.has(i) ? '.missed' : ''}${idea ? '.idea' : ''}`, {
      html: figurine(escapeHtml(m.san)) + moveMark(m, opts.marks?.get(i)),
      title: opts.missed?.has(i) ? 'Fallaste esta jugada' : idea ? 'Fuera de la teoría: tu idea' : undefined,
      'aria-current': opts.current === i + 1 ? 'true' : undefined,
      onclick: () => opts.onJump?.(i + 1),
    });
  };
  const notes = (i: number) => {
    const out: HTMLElement[] = [];
    if (i >= played) return out;
    const m = moves[i];
    for (const v of m.variations ?? []) out.push(h('div.mnote.var', { html: '(' + figurine(escapeHtml(v)) + ')' }));
    const a = assessNote(m); if (a) out.push(a);
    if (m.comment && /[A-Za-zÀ-ÿ0-9]/.test(m.comment)) out.push(h('div.mnote', {}, m.comment));
    return out;
  };
  // Índice de la primera jugada de blancas de cada fila (-1 si empiezan negras).
  const last = Math.min(moves.length - 1, played);
  for (let w = blackFirst ? -1 : 0, row = 0; w <= last; w += 2, row++) {
    const b = w + 1;
    table.append(h('div.mrow', { role: 'listitem' },
      h('span.mnum', {}, `${fullmove + row}.`),
      w < 0 ? h('span.mcell.blank', {}, '…') : cell(w),
      cell(b)));
    if (w >= 0) table.append(...notes(w));
    table.append(...notes(b));
  }
  return table;
}

export interface MovesState {
  moves: BookMove[];
  startFen: string;
  /** Jugadas ya hechas en el tablero. */
  played: number;
  /** Jugada que se está mirando hacia atrás; null = la posición en juego. */
  view: number | null;
  /** Total de jugadas de la línea, si se conoce (para «3 de 12»). */
  total?: number;
  missed?: Set<number>;
  marks?: Map<number, MoveKind>;
  /** Te toca jugar (el hueco se marca en verde con «?»). */
  guessing?: boolean;
  /** Desde esta jugada la línea sale de la teoría. */
  ideaFrom?: number;
}

/**
 * Panel de jugadas con navegación (clic, botones y flechas del teclado).
 * Quien lo usa decide qué hacer al mirar una jugada (`onView`) y al volver (`onLive`).
 */
export function createMovesPanel(opts: {
  onView: (ply: number) => void;
  onLive: () => void;
  /** «browse»: se recorre una partida libremente; sin aviso de «estás mirando atrás». */
  mode?: 'live' | 'browse';
}) {
  const browse = opts.mode === 'browse';
  let state: MovesState | null = null;
  const box = h('div.moves-scroll');
  const count = h('span.small.muted');
  const viewingText = h('span');
  const viewing = h('div.viewing', { hidden: true }, viewingText,
    h('button.link', { onclick: () => opts.onLive() }, 'Volver a la posición'));

  const go = (p: number) => {
    if (!state) return;
    p = Math.max(0, Math.min(state.played, p));
    if (p === state.played) { if (state.view !== null) opts.onLive(); }
    else opts.onView(p);
  };
  const cur = () => state ? state.view ?? state.played : 0;
  const navBtn = (label: string, ico: string, fn: () => void) => h('button.nav-btn', { 'aria-label': label, title: label, onclick: fn }, ico);
  const first = navBtn('Al principio', '⏮', () => go(0));
  const prev = navBtn('Jugada anterior', '‹', () => go(cur() - 1));
  const next = navBtn('Jugada siguiente', '›', () => go(cur() + 1));
  const last = navBtn(browse ? 'Al final' : 'Posición actual', '⏭', () => go(state?.played ?? 0));
  const el = h('section.moves-panel', { 'aria-label': 'Jugadas' },
    h('div.moves-head', {}, h('span', {}, 'Jugadas'), count), box, viewing,
    h('div.moves-nav', {}, first, prev, next, last));

  const onKey = (e: KeyboardEvent) => {
    if (!el.isConnected || (e.target as HTMLElement).matches('input, select, textarea')) return;
    if (e.key === 'ArrowLeft') go(cur() - 1);
    else if (e.key === 'ArrowRight') go(cur() + 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(state?.played ?? 0);
    else return;
    e.preventDefault();
  };
  document.addEventListener('keydown', onKey);

  /** Vuelve a dibujar la lista con el estado dado. */
  const update = (s: MovesState) => {
    state = s;
    const current = cur();
    box.replaceChildren(renderMoveTable({
      moves: s.moves, startFen: s.startFen, played: s.played, current,
      missed: s.missed, marks: s.marks, guessing: s.view === null && s.guessing, ideaFrom: s.ideaFrom, onJump: go,
    }));
    // En juego se sigue el hueco de la próxima jugada; mirando atrás, la jugada marcada.
    const target = (s.view === null ? box.querySelector<HTMLElement>('.slot') : null) ?? box.querySelector<HTMLElement>('[aria-current="true"]');
    if (!target) box.scrollTop = 0;
    else {
      // Medido con el rectángulo: durante una animación offsetTop no es fiable.
      const top = target.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
      const bottom = top + target.offsetHeight;
      if (top < box.scrollTop) box.scrollTop = top - 8;
      else if (bottom > box.scrollTop + box.clientHeight) box.scrollTop = bottom - box.clientHeight + 8;
    }
    count.textContent = s.total ? `${s.played} de ${s.total}` : `${s.played} ${s.played === 1 ? 'jugada' : 'jugadas'}`;
    first.toggleAttribute('disabled', current === 0);
    prev.toggleAttribute('disabled', current === 0);
    next.toggleAttribute('disabled', current >= s.played);
    last.toggleAttribute('disabled', current >= s.played);
    viewing.hidden = browse || s.view === null;
    el.classList.toggle('looking-back', !browse && s.view !== null);
    if (s.view !== null) viewingText.textContent = s.view === 0 ? 'Estás viendo la posición inicial.'
      : `Estás viendo ${moveLabel(positionAt(s.startFen, s.moves, s.view - 1), s.moves[s.view - 1].san)}.`;
  };

  return { el, update, destroy: () => document.removeEventListener('keydown', onKey) };
}

/** Posición tras las primeras `n` jugadas de la línea. */
export function positionAt(startFen: string, moves: { san: string }[], n: number): string {
  const c = new Chess(startFen);
  for (let i = 0; i < n; i++) c.move(moves[i].san);
  return c.fen();
}
