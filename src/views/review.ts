import type { Mount } from '../main';
import { db, type Card } from '../db';
import { h } from '../ui';
import { dueCards, schedule, intervalText, type Grade } from '../srs';
import { LineSolver } from './solver';
import { explainMove } from '../coach';
import { moveLabel, rich } from '../coachview';
import { createMovesPanel } from '../movelist';
import { logActivity } from '../history';
import { phaseOfFen } from '../phase';
import { figurine } from '../notation';

export const mountReview: Mount = (el, nav, params) => {
  /** Solo las jugadas de tu repertorio. */
  const only = params.only === 'rep';
  const pool = () => (only ? cards.filter((c) => c.id.startsWith('rep:')) : cards);
  const title = only ? 'Repaso de tu repertorio' : 'Repaso';
  let solver: LineSolver | null = null;
  let cards: Card[] = [];
  let queue: Card[] = [];
  let card: Card | null = null;
  let reviewed = 0;

  const boardEl = h('div.board');
  const status = h('div.status');
  const info = h('div.page');
  const controls = h('div.controls');
  const counter = h('div.stat-row');
  /** Jugadas que fallaste en esta línea (índice en la lista). */
  let missed = new Set<number>();
  const moves = createMovesPanel({
    onView: (p) => { solver?.peek(p); renderMoves(); },
    onLive: () => { solver?.live(); renderMoves(); },
  });
  /** Lista de jugadas: las hechas y un hueco para la siguiente mientras la línea sigue. */
  const renderMoves = () => {
    if (!solver || !card) { moves.el.hidden = true; return; }
    moves.el.hidden = false;
    const played = solver.played();
    const myTurn = (solver.chess.turn() === 'w') === (solver.user === 'white');
    moves.update({
      moves: [...played.map((san) => ({ san })), ...(solver.done ? [] : [{ san: '' }])],
      startFen: card.fen, played: played.length, view: solver.view, total: card.line.length, missed,
      guessing: !solver.done && myTurn,
    });
  };

  const setStatus = (kind: string, title: string, text = '', ...extra: HTMLElement[]) => {
    status.className = `status ${kind}`;
    status.replaceChildren(h('strong', {}, title), text ? h('span', {}, text) : '', ...extra);
  };

  const renderCounter = () => {
    const due = dueCards(pool()).length;
    counter.replaceChildren(
      h('div.stat', {}, h('b', {}, String(due)), h('span', {}, 'pendientes hoy')),
      h('div.stat', {}, h('b', {}, String(reviewed)), h('span', {}, 'repasadas')),
      h('div.stat', {}, h('b', {}, String(pool().length)), h('span', {}, 'en total')));
  };

  const grade = async (g: Grade) => {
    if (!card) return;
    const updated = schedule(card, g);
    logActivity({ kind: 'review', ok: g !== 'again', phase: phaseOfFen(card.fen) });
    cards = cards.map((c) => (c.id === updated.id ? updated : c));
    await db.saveCards(cards);
    reviewed++;
    nav.refreshBadge();
    next();
  };

  const gradeButtons = (mistakes: number) => {
    const opts: [Grade, string][] = [['again', 'Otra vez'], ['hard', 'Difícil'], ['good', 'Bien'], ['easy', 'Fácil']];
    return h('div.grades', { style: 'margin-top:10px' }, ...opts.map(([g, label]) => {
      const preview = schedule(card!, g);
      const suggested = mistakes > 0 ? g === 'again' : g === 'good';
      return h(suggested ? 'button.primary' : 'button', { onclick: () => grade(g) },
        label, h('div.small', { style: 'opacity:.75' }, g === 'again' ? 'en 10 min' : intervalText(preview.interval)));
    }));
  };

  const next = () => {
    queue = dueCards(pool());
    card = queue[0] ?? null;
    renderCounter();
    if (!card) {
      renderMoves();
      solver?.board.setUserColor('none');
      const upcoming = pool().filter((c) => c.due > Date.now()).sort((a, b) => a.due - b.due)[0];
      setStatus('ok', reviewed ? 'Repaso de hoy terminado' : only ? 'Tu repertorio está al día' : 'No tienes posiciones pendientes',
        upcoming ? `La próxima vuelve ${intervalText((upcoming.due - Date.now()) / 86_400_000)}.` : only ? 'Importa partidas en Mi repertorio para que aparezcan jugadas aquí.' : 'Las posiciones que falles al practicar o en táctica aparecerán aquí.');
      controls.replaceChildren(...(only
        ? [h('button.primary', { onclick: () => nav.go('repertoire') }, 'Volver a mi repertorio'), h('button', { onclick: () => nav.go('review') }, 'Repaso completo')]
        : [h('button.primary', { onclick: () => nav.go('practice') }, 'Practicar un capítulo'), h('button', { onclick: () => nav.go('tactics') }, 'Hacer táctica')]));
      info.replaceChildren(h('div.page-title', {}, title), h('p.muted', {}, 'Repasas cada posición justo antes de olvidarla: las que fallas vuelven pronto y las que dominas, cada vez más tarde.'));
      return;
    }
    missed = new Set();
    solver!.load(card.fen, card.line, !!card.auto);
    renderMoves();
    const toMove = card.fen.split(' ')[1] === 'w';
    const color = (card.auto ? !toMove : toMove) ? 'blancas' : 'negras';
    if (card.auto) setStatus('', `Tu repertorio con ${color}`, 'Mira la jugada del rival y responde con la tuya.');
    else setStatus('', `Juegan las ${color}`, card.id.startsWith('rep:') ? 'Haz la jugada de tu repertorio.' : 'Encuentra la continuación.');
    controls.replaceChildren(
      h('button', { onclick: () => { solver!.hint(false); renderMoves(); setStatus('hint', 'Pista', 'La pieza marcada es la que se mueve.'); } }, 'Pista'),
      h('button', { onclick: () => { solver!.hint(true); renderMoves(); const san = solver!.expectedSan(); setStatus('hint', `La jugada es ${san}`, 'Hazla en el tablero.', h('span.why', { html: rich(san ? 'Por qué: ' + explainMove(solver!.fen(), san, { sound: true }).join(' ') : '') })); } }, 'Ver la jugada'),
      h('button.ghost', { onclick: () => nav.go('analysis', { fen: card!.fen }) }, 'Analizar'),
      h('button.ghost', {
        onclick: async () => { cards = cards.filter((c) => c.id !== card!.id); await db.saveCards(cards); nav.refreshBadge(); next(); },
      }, 'Quitar del repaso'));
    const pathText = card.path?.length ? card.path.map((s, i) => (i % 2 === 0 ? `${i / 2 + 1}.` : '') + figurine(s)).join(' ') : '';
    info.replaceChildren(h('div.page-title', {}, title), h('div.page-sub', {}, card.source),
      pathText ? h('p.small.l-moves', { html: `Se llega con ${pathText}` }) : '',
      card.fix ? h('p.small', { html: `En tus partidas jugabas aquí <b>${figurine(card.fix)}</b> y perdías ventaja. Aprende la buena.` }) : '',
      h('p.small.muted', {}, `Repasada ${card.reps} ${card.reps === 1 ? 'vez' : 'veces'} · falladas ${card.lapses}`));
  };

  solver = new LineSolver(boardEl, {
    onCorrect: (san, fen) => { setStatus('ok', 'Correcto', '', h('span.why', { html: rich(explainMove(fen, san, { sound: true }).join(' ')) })); renderMoves(); },
    onOpponent: (san, fen) => { status.append(h('span.why', { html: rich(`El rival respondió ${moveLabel(fen, san)}: ${explainMove(fen, san).join(' ')}`) })); renderMoves(); },
    onWrong: (legal, n) => {
      missed.add(solver!.played().length);
      renderMoves();
      if (n >= 3) { solver!.hint(true); setStatus('bad', `La jugada es ${solver!.expectedSan()}`, 'Hazla en el tablero para seguir.'); }
      else if (n === 2) { solver!.hint(false); setStatus('bad', 'Pista', 'La pieza marcada es la que se mueve.'); }
      else setStatus('bad', legal ? 'No es esa' : 'Esa jugada no es legal', 'Inténtalo otra vez.');
    },
    onDone: (mistakes) => { renderMoves(); setStatus(mistakes ? 'hint' : 'ok', mistakes ? 'Línea completada con ayuda' : 'Línea completada', '¿Cómo te fue?', gradeButtons(mistakes)); },
  });

  el.replaceChildren(h('div.trainer', {},
    h('div.board-col', {}, boardEl),
    h('div.side', {}, counter, status, moves.el, controls, info)));

  db.cards().then((c) => { cards = c; next(); });
  return () => { moves.destroy(); solver?.destroy(); };
};
