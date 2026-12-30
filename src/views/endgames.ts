import { Chess, type Move } from 'chess.js';
import type { Mount, Nav } from '../main';
import { h } from '../ui';
import { Board, uciToMove, type Key } from '../board';
import { figurine, escapeHtml } from '../notation';
import { logActivity } from '../history';
import { LESSONS, GROUPS, type Lesson } from '../endgames/lessons';
import { probe, forMover, type TbResult } from '../endgames/tablebase';

interface Prog { done: boolean; clean: boolean; tries: number; best: number; last: number }
const PROG_KEY = 'endgame.progress';
export const endgameProgress = (): Record<string, Prog> => JSON.parse(localStorage.getItem(PROG_KEY) ?? '{}');
const saveProg = (id: string, ok: boolean, clean: boolean, mistakes: number) => {
  const all = endgameProgress();
  const p = all[id] ?? { done: false, clean: false, tries: 0, best: Infinity, last: 0 };
  all[id] = { done: p.done || ok, clean: p.clean || clean, tries: p.tries + 1, best: ok ? Math.min(p.best ?? Infinity, mistakes) : p.best, last: Date.now() };
  localStorage.setItem(PROG_KEY, JSON.stringify(all));
};
const LEVEL_ES = ['', 'Básico', 'Intermedio', 'Avanzado'];
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const sideEs = (s: Lesson['side']) => (s === 'white' ? 'blancas' : 'negras');
const goalEs = (l: Lesson) => (l.goal === 'win' ? 'Gana' : `Haz tablas${l.hold ? ` (aguanta ${l.hold} jugadas)` : ''}`);

export const mountEndgames: Mount = (el, nav, params) => {
  const lesson = LESSONS.find((l) => l.id === params.lesson);
  return lesson ? trainer(el, nav, lesson) : list(el, nav);
};

// ───────────────────────── Temario ─────────────────────────

function list(el: HTMLElement, nav: Nav) {
  const prog = endgameProgress();
  const done = LESSONS.filter((l) => prog[l.id]?.done).length;
  const clean = LESSONS.filter((l) => prog[l.id]?.clean).length;
  const next = LESSONS.find((l) => !prog[l.id]?.done);
  el.replaceChildren(h('section.shelf.eg-view', {},
    h('header.shelf-head', {},
      h('div', {}, h('h1', {}, 'Finales'),
        h('p', {}, 'Las posiciones de final que todo jugador debe saber, jugadas contra la defensa perfecta. Las tablas de finales de Lichess conocen el resultado exacto de cada posición: si una jugada tuya tira la victoria (o las tablas), te avisan al momento y repites.')),
      next ? h('button.primary', { onclick: () => nav.go('endgames', { lesson: next.id, rail: 'endgames' }) }, done ? 'Seguir con la siguiente' : 'Empezar') : ''),
    h('p.eg-sum', {}, `${done} de ${LESSONS.length} superadas`, clean ? ` · ${clean} sin ningún fallo` : ''),
    ...GROUPS.map((g) => h('div.eg-group', {},
      h('h2', {}, g),
      h('div.eg-cards', {}, ...LESSONS.filter((l) => l.group === g).map((l) => {
        const p = prog[l.id];
        const state = p?.clean ? 'Superada sin fallos' : p?.done ? `Superada${Number.isFinite(p.best) ? ` (mejor: ${plural(p.best, 'fallo', 'fallos')})` : ''}` : p?.tries ? `${plural(p.tries, 'intento', 'intentos')}, aún sin superar` : 'Sin empezar';
        return h(`button.eg-card${p?.clean ? '.clean' : p?.done ? '.done' : ''}`, { onclick: () => nav.go('endgames', { lesson: l.id, rail: 'endgames' }) },
          h('b', {}, l.title),
          h('span.small.muted', {}, `${goalEs(l)} con ${sideEs(l.side)} · ${LEVEL_ES[l.level]}`),
          h('span.small.eg-state', {}, state));
      })))),
    h('p.small.muted.eg-note', {}, 'Hace falta conexión a internet: cada jugada se consulta en las tablas de finales de Lichess (solo se envía la posición del tablero).')));
}

// ───────────────────────── Entrenamiento ─────────────────────────

function trainer(el: HTMLElement, nav: Nav, lesson: Lesson): () => void {
  let chess = new Chess(lesson.fen);
  let alive = true;
  let busy = false, finished = false;
  let mistakes = 0, hints = 0, userMoves = 0;
  let turnProbe: TbResult | null = null; // tablas de la posición en la que te toca mover
  let mateLimit = Infinity;
  let retry: (() => void) | null = null;
  const userColor = lesson.side;
  const boardEl = h('div.board');
  const board = new Board(boardEl, chess, { orientation: userColor, userColor: 'none', onMove: (o, d) => onMove(o, d) });
  const status = h('div.status');
  const movesEl = h('p.vz-line.eg-moves');
  const actions = h('div.c-actions');
  const counter = h('p.small.muted');
  const idx = LESSONS.indexOf(lesson);
  const nextLesson = LESSONS[idx + 1];

  const setStatus = (kind: string, title: string, text = '') => { status.className = `status ${kind}`; status.replaceChildren(h('strong', { html: title }), text ? h('span', { html: text }) : ''); };
  const sanHtml = (s: string) => figurine(escapeHtml(s));
  const renderMoves = () => {
    const start = new Chess(lesson.fen);
    let n = Number(lesson.fen.split(' ')[5]) || 1;
    let white = start.turn() === 'w';
    const parts: string[] = [];
    chess.history().forEach((s, i) => {
      if (white) parts.push(`<span class="vz-mv">${n}. ${sanHtml(s)}</span>`);
      else { parts.push(`<span class="vz-mv">${i === 0 ? `${n}... ` : ''}${sanHtml(s)}</span>`); n++; }
      white = !white;
    });
    movesEl.innerHTML = parts.length ? parts.join(' ') : '<span class="muted">Aún no hay jugadas.</span>';
    counter.textContent = lesson.until === 'hold' ? `Jugadas aguantadas: ${Math.min(userMoves, lesson.hold!)} de ${lesson.hold}. Fallos: ${mistakes}.` : `Jugadas: ${userMoves}. Fallos: ${mistakes}.`;
  };
  const renderActions = () => {
    actions.replaceChildren(...(finished
      ? [h('button', { onclick: restart }, 'Repetir'), nextLesson ? h('button.primary', { onclick: () => nav.go('endgames', { lesson: nextLesson.id, rail: 'endgames' }) }, 'Siguiente lección') : h('button.primary', { onclick: () => nav.go('endgames') }, 'Volver al temario')]
      : retry ? [h('button.primary', { onclick: () => { const r = retry!; retry = null; renderActions(); r(); } }, 'Reintentar')]
      : [h('button', { onclick: hint, disabled: busy || !turnProbe }, hints === 0 ? 'Pista' : 'Otra pista'),
         h('button.ghost', { onclick: showBest, disabled: busy || !turnProbe }, 'Ver la mejor jugada'),
         h('button.ghost', { onclick: restart }, 'Empezar de nuevo')]));
  };
  const userTurn = () => (chess.turn() === 'w' ? 'white' : 'black') === userColor;
  const onlyKing = (color: 'w' | 'b') => chess.board().flat().filter((p) => p && p.color === color).length === 1;
  const goodFor = (r: TbResult) => r.moves.filter((m) => (lesson.goal === 'win' ? forMover(m.category) === 'win' : forMover(m.category) !== 'loss'));

  /** Prepara tu turno: consulta la posición para poder dar pistas y explicar fallos. */
  const beginTurn = async () => {
    busy = true; renderActions();
    try {
      turnProbe = await probe(chess.fen());
    } catch (e) {
      if (!alive) return;
      setStatus('bad', 'Sin conexión con las tablas', escapeHtml((e as Error).message));
      retry = beginTurn; busy = false; renderActions(); return;
    }
    if (!alive) return;
    busy = false;
    board.setUserColor(userColor); board.sync();
    renderActions();
  };

  const start = async () => {
    setStatus('', `${goalEs(lesson)} con ${sideEs(userColor)}`, escapeHtml(lesson.idea));
    renderMoves();
    if (lesson.until === 'mate') {
      try {
        const r = await probe(lesson.fen);
        if (r.dtm) mateLimit = Math.ceil(Math.abs(r.dtm) / 2) * 2 + 10;
      } catch { /* sin límite si falla */ }
    }
    if (userTurn()) beginTurn(); else opponentMove();
  };

  const restart = () => {
    chess = new Chess(lesson.fen); board.show(chess);
    mistakes = 0; hints = 0; userMoves = 0; finished = false; retry = null; turnProbe = null;
    board.shapes([]); board.setUserColor('none'); board.sync();
    renderActions(); start();
  };

  const finish = (ok: boolean, title: string, text: string) => {
    finished = true; busy = false;
    board.setUserColor('none'); board.sync();
    const clean = ok && mistakes === 0 && hints === 0;
    saveProg(lesson.id, ok, clean, mistakes);
    logActivity({ kind: 'endgame', ok: clean, phase: 'endgame', lesson: lesson.id });
    const stats = ` ${plural(mistakes, 'fallo', 'fallos')}${hints ? `, ${plural(hints, 'pista', 'pistas')}` : ''}.`;
    setStatus(ok ? 'ok' : 'bad', title, text + (ok ? stats : ''));
    renderMoves(); renderActions();
  };

  const mistake = (mv: Move, why: string) => {
    mistakes++;
    const good = turnProbe ? goodFor(turnProbe).slice(0, 3).map((m) => `<b>${sanHtml(m.san)}</b>`) : [];
    chess.undo(); board.setUserColor(userColor); board.sync();
    boardEl.classList.remove('shake'); void boardEl.offsetWidth; boardEl.classList.add('shake');
    setStatus('bad', `${sanHtml(mv.san)}: ${why}`, `Vuelve a intentarlo.${good.length ? ` Jugadas que mantienen el resultado: ${good.join(', ')}${goodFor(turnProbe!).length > 3 ? '…' : ''}` : ''}`);
    busy = false; renderMoves(); renderActions();
  };

  const onMove = async (from: Key, to: Key) => {
    if (busy || finished || !userTurn()) { board.sync(); return; }
    const mv = await board.tryUserMove(from, to);
    if (!mv) { board.sync(); return; }
    board.shapes([]);
    busy = true; board.setUserColor('none'); board.sync();
    renderActions();
    // Fin de partida inmediato.
    if (chess.isCheckmate()) { userMoves++; renderMoves(); return finish(true, '¡Mate!', 'Lo has conseguido.'); }
    if (chess.isDraw()) {
      if (lesson.goal === 'draw') { userMoves++; return finish(true, 'Tablas conseguidas', chess.isStalemate() ? 'El rival queda ahogado.' : 'Ya no queda material para ganar.'); }
      return mistake(mv, chess.isStalemate() ? '¡ahogado! Son tablas' : 'con esto son tablas');
    }
    let r: TbResult;
    try { r = await probe(chess.fen()); } catch (e) {
      if (!alive) return;
      chess.undo(); board.setUserColor(userColor); board.sync(); busy = false;
      setStatus('bad', 'Sin conexión con las tablas', `${escapeHtml((e as Error).message)} Tu jugada no se ha contado: vuelve a hacerla.`);
      renderActions(); return;
    }
    if (!alive) return;
    const out = forMover(r.category);
    if (lesson.goal === 'win' && out !== 'win') return mistake(mv, out === 'draw' ? 'la posición pasa a ser tablas' : 'ahora pierdes');
    if (lesson.goal === 'draw' && out === 'loss') return mistake(mv, 'esto pierde');
    userMoves++;
    renderMoves();
    if (lesson.until === 'promote' && mv.promotion) return finish(true, '¡Peón coronado!', 'Has coronado manteniendo la victoria.');
    if (lesson.until === 'capture' && onlyKing(userColor === 'white' ? 'b' : 'w')) return finish(true, '¡Material ganado!', 'Al rival solo le queda el rey: el resto es un mate básico.');
    if (lesson.until === 'hold' && userMoves >= (lesson.hold ?? 10)) return finish(true, '¡Tablas aguantadas!', `Has defendido ${lesson.hold} jugadas sin dejar ganar al rival.`);
    if (userMoves > mateLimit) return finish(false, 'Demasiado lento', `La posición sigue ganada, pero el mate más rápido llegaba en ${Math.ceil(mateLimit / 2) - 5} jugadas y llevas ${userMoves}. Repítela buscando un camino más directo.`);
    setStatus('ok', `${sanHtml(mv.san)}: bien`, 'El rival piensa…');
    opponentMove();
  };

  const opponentMove = async () => {
    busy = true; board.setUserColor('none'); renderActions();
    let r: TbResult;
    try { r = await probe(chess.fen()); } catch (e) {
      if (!alive) return;
      setStatus('bad', 'Sin conexión con las tablas', escapeHtml((e as Error).message));
      retry = opponentMove; busy = false; renderActions(); return;
    }
    await new Promise((res) => setTimeout(res, 450));
    if (!alive) return;
    const best = r.moves[0];
    if (!best) return;
    const mv = chess.move(uciToMove(best.uci));
    board.sync([mv.from as Key, mv.to as Key]);
    renderMoves();
    if (chess.isCheckmate()) return finish(false, 'Te han dado mate', 'Repite la lección.');
    if (chess.isDraw()) return lesson.goal === 'draw' ? finish(true, 'Tablas conseguidas', 'Ya no queda material para ganar.') : finish(false, 'Tablas', 'La posición se ha quedado en tablas.');
    if (lesson.until === 'hold' && onlyKing(userColor === 'white' ? 'b' : 'w')) return finish(true, 'Tablas conseguidas', 'Al rival solo le queda el rey.');
    setStatus('', `El rival juega ${sanHtml(mv.san)}`, 'Te toca.');
    await beginTurn();
  };

  const hint = () => {
    if (!turnProbe) return;
    hints++;
    if (hints === 1) setStatus('hint', 'Pista', escapeHtml(lesson.hint));
    else {
      const m = goodFor(turnProbe)[0];
      if (m) { board.shapes([{ orig: m.uci.slice(0, 2) as Key, brush: 'green' }]); setStatus('hint', 'Pista', 'Mueve la pieza marcada.'); }
    }
    renderMoves(); renderActions();
  };
  const showBest = () => {
    if (!turnProbe) return;
    const m = goodFor(turnProbe)[0] ?? turnProbe.moves[0];
    if (!m) return;
    hints++;
    board.shapes([{ orig: m.uci.slice(0, 2) as Key, dest: m.uci.slice(2, 4) as Key, brush: 'green' }]);
    setStatus('hint', `La mejor: ${sanHtml(m.san)}`, lesson.goal === 'win' && m.dtm ? `Mate en ${Math.ceil(Math.abs(m.dtm) / 2)} con juego perfecto.` : '');
    renderMoves();
  };

  el.replaceChildren(h('section.trainer', {},
    h('div.board-col', {}, boardEl),
    h('aside.side', {},
      h('button.link.eg-back', { onclick: () => nav.go('endgames') }, '‹ Temario de finales'),
      h('div', {}, h('h2.eg-title', {}, lesson.title), h('p.small.muted', {}, `${lesson.group} · ${LEVEL_ES[lesson.level]} · juegas con ${sideEs(userColor)}`)),
      status, counter, movesEl, actions)));
  renderActions();
  start();
  return () => { alive = false; board.destroy(); };
}
