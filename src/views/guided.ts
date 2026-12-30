// Revisión guiada: después de una partida, el entrenador te lleva a tus momentos clave y te pregunta
// qué jugarías antes de enseñarte la solución. Lo que no encuentres pasa a tu repaso.
import { Chess } from 'chess.js';
import type { Mount, Nav } from '../main';
import { h } from '../ui';
import { Board, uciToMove, type Key } from '../board';
import { Engine, type PvLine } from '../engine';
import { figurine, escapeHtml } from '../notation';
import { explainLine } from '../coach';
import { addCard } from '../srs';
import { analyzeGame, diagReports, saveReport, wp, needsDiag, type DiagGame, type MoveErr } from '../games/diagnosis';

const MAX_MOMENTS = 3;
/** Una respuesta tuya cuenta como buena si pierde como mucho esto frente a la mejor. */
const OK_LOSS = 0.05;
const KIND_ES: Record<MoveErr['kind'], string> = { hang: 'dejaste material colgando', missed: 'se te pasó una táctica', positional: 'error de posición' };
const sanHtml = (s: string) => figurine(escapeHtml(s));
const moveNo = (ply: number) => `${Math.floor(ply / 2) + 1}${ply % 2 ? '…' : '.'}`;
const standing = (p: number) => (p >= 0.8 ? 'estabas ganando' : p >= 0.6 ? 'estabas mejor' : p > 0.4 ? 'la posición estaba igualada' : p > 0.2 ? 'estabas algo peor' : 'estabas perdiendo');

interface Moment { err: MoveErr; fen: string; lines: PvLine[]; before: number }

/** params: game (DiagGame), back ({view, params}) */
export const mountGuided: Mount = (el, nav, params) => {
  const game: DiagGame | undefined = params.game;
  if (!game) { nav.go('play'); return; }
  const engine = new Engine();
  let alive = true;
  const white = game.me === 'white';
  const goBack = () => (params.back ? nav.go(params.back.view, params.back.params ?? {}) : nav.go('play'));

  const fens: string[] = (() => { const c = new Chess(); const out = [c.fen()]; for (const s of game.sans) { try { c.move(s); } catch { break; } out.push(c.fen()); } return out; })();

  const boardEl = h('div.board');
  const board = new Board(boardEl, new Chess(), { orientation: game.me, userColor: 'none', onMove: (o, d) => onMove(o, d) });
  const status = h('div.status');
  const step = h('p.small.muted.gd-step');
  const actions = h('div.c-actions');
  const why = h('div.gd-why');
  el.replaceChildren(h('section.trainer', {},
    h('div.board-col', {}, boardEl),
    h('aside.side', {},
      h('button.link.eg-back', { onclick: goBack }, '‹ Volver'),
      h('div', {}, h('h2.eg-title', {}, 'Revisión guiada'), h('p.small.muted', {}, game.label)),
      step, status, why, actions)));
  const setStatus = (kind: string, title: string, text = '') => { status.className = `status ${kind}`; status.replaceChildren(h('strong', { html: title }), text ? h('span', { html: text }) : ''); };

  let moments: Moment[] = [];
  let i = 0, tries = 0, phase: 'loading' | 'ask' | 'shown' | 'done' = 'loading';
  let found = 0, added = 0;

  const show = (fen: string) => { board.show(new Chess(fen)); board.shapes([]); board.sync(); };
  const bestSan = (m: Moment) => { try { return new Chess(m.fen).move(uciToMove(m.lines[0].pv[0])).san; } catch { return m.err.best ?? ''; } };

  const ask = () => {
    const m = moments[i];
    phase = 'ask'; tries = 0;
    show(m.fen);
    board.setUserColor(game.me); board.sync();
    step.textContent = `Momento ${i + 1} de ${moments.length} · jugada ${moveNo(m.err.ply)}`;
    const prev = m.err.ply > 0 ? game.sans[m.err.ply - 1] : '';
    setStatus('', '¿Qué jugarías aquí?', `${prev ? `El rival acaba de jugar <b>${sanHtml(prev)}</b>. ` : ''}Juegas con ${white ? 'blancas' : 'negras'} y ${standing(m.before)}. En la partida aquí se torció algo: busca la mejor jugada con calma.`);
    why.replaceChildren();
    renderActions();
  };

  const reveal = async (foundIt: boolean, tried?: string) => {
    const m = moments[i];
    phase = 'shown';
    board.setUserColor('none');
    const best = bestSan(m);
    const ex = explainLine(m.fen, m.lines[0].pv);
    const playedMv = (() => { try { return new Chess(m.fen).move(m.err.san); } catch { return null; } })();
    const bestMv = (() => { try { return new Chess(m.fen).move(uciToMove(m.lines[0].pv[0])); } catch { return null; } })();
    show(m.fen);
    board.shapes([
      ...(playedMv && !foundIt ? [{ orig: playedMv.from as Key, dest: playedMv.to as Key, brush: 'red' }] : []),
      ...(bestMv ? [{ orig: bestMv.from as Key, dest: bestMv.to as Key, brush: 'green' }] : []),
    ]);
    const cost = `−${Math.round(m.err.loss * 100)} % de probabilidad de ganar`;
    if (foundIt) { found++; setStatus('ok', `¡Bien visto! ${tried ? sanHtml(tried) : sanHtml(best)}`, `En la partida jugaste <b>${sanHtml(m.err.san)}</b> (${KIND_ES[m.err.kind]}, ${cost}).${tried && tried !== best ? ` La del motor era <b>${sanHtml(best)}</b>, pero la tuya vale casi lo mismo.` : ''}`); }
    else {
      setStatus('bad', `La clave era ${sanHtml(best)}`, `En la partida jugaste <b>${sanHtml(m.err.san)}</b> (flecha roja): ${KIND_ES[m.err.kind]}, ${cost}.`);
      await addCard(m.fen, m.lines[0].pv.slice(0, 6), 'Revisión guiada');
      added++;
    }
    why.replaceChildren(...(ex ? [
      h('p.small', { html: `<b>Por qué ${sanHtml(ex.san)}:</b> ${ex.why.map(escapeHtml).join(' ')}` }),
      h('p.small.muted', { html: `Línea del motor: ${ex.line.split(' ').map(sanHtml).join(' ')}` }),
    ] : []), !foundIt ? h('p.small.gd-added', {}, 'Esta posición se ha añadido a tu Repaso para que vuelva a salirte.') : '');
    renderActions();
  };

  const onMove = async (from: Key, to: Key) => {
    if (phase !== 'ask') { board.sync(); return; }
    const m = moments[i];
    const c = new Chess(m.fen);
    const promotion = await board.promotion(from, to);
    if (promotion === null || phase !== 'ask') return;
    let mv;
    try { mv = c.move({ from, to, promotion }); } catch { board.sync(); return; }
    board.setUserColor('none');
    board.show(c); board.sync();
    const uci = mv.from + mv.to + (mv.promotion ?? '');
    if (uci === m.lines[0].pv[0]) return reveal(true, mv.san);
    if (mv.san === m.err.san) { tries++; setStatus('bad', `${sanHtml(mv.san)} es lo que jugaste en la partida`, tries >= 2 ? '' : 'Y no era buena idea. Prueba otra.'); }
    else {
      setStatus('', 'Comprobando…');
      const r = await engine.analyse(c.fen(), { depth: 12 });
      if (!alive) return;
      const after = r.lines[0] ? wp(r.lines[0], white) : 0;
      const bestWp = wp(m.lines[0], white);
      if (bestWp - after <= OK_LOSS) return reveal(true, mv.san);
      tries++;
      setStatus('bad', `${sanHtml(mv.san)} no es la mejor`, tries >= 2 ? '' : `Perderías ${Math.round((bestWp - after) * 100)} % de probabilidad de ganar. Inténtalo otra vez.`);
    }
    if (tries >= 2) return reveal(false);
    setTimeout(() => { if (alive && phase === 'ask') { show(m.fen); board.setUserColor(game.me); board.sync(); } }, 900);
  };

  const finish = () => {
    phase = 'done';
    board.setUserColor('none');
    step.textContent = '';
    why.replaceChildren();
    show(fens[fens.length - 1]);
    setStatus(found === moments.length ? 'ok' : 'hint', `Revisión terminada: ${found} de ${moments.length}`,
      `${found === moments.length ? 'Has encontrado todas las jugadas clave.' : `${added} ${added === 1 ? 'posición ha pasado' : 'posiciones han pasado'} a tu Repaso: te saldrán de nuevo hasta que las domines.`}`);
    renderActions();
  };

  const renderActions = () => {
    const analysis = () => nav.go('analysis', { pgn: game.pgn, rail: params.rail ?? 'play' });
    actions.replaceChildren(...(phase === 'ask'
      ? [h('button.ghost', { onclick: () => reveal(false) }, 'Ver la solución')]
      : phase === 'shown'
        ? [h('button.primary', { onclick: () => { i++; i < moments.length ? ask() : finish(); } }, i + 1 < moments.length ? 'Siguiente momento' : 'Terminar'),
           foundOnly() ? h('button', { onclick: async (e: Event) => { const b = e.target as HTMLButtonElement; b.disabled = true; await addCard(moments[i].fen, moments[i].lines[0].pv.slice(0, 6), 'Revisión guiada'); added++; b.textContent = 'Añadida al repaso'; } }, 'Añadir al repaso') : '']
        : phase === 'done'
          ? [h('button.primary', { onclick: goBack }, 'Volver'), game.pgn ? h('button', { onclick: analysis }, 'Ver la partida entera en Analizar') : '']
          : [h('button.ghost', { onclick: goBack }, 'Cancelar')]));
  };
  const foundOnly = () => phase === 'shown' && status.classList.contains('ok');

  (async () => {
    renderActions();
    show(fens[0]);
    setStatus('', 'Analizando tu partida…', 'El motor revisa cada jugada para encontrar los momentos que decidieron la partida. Tarda unos segundos.');
    const reps = await diagReports();
    let rep = needsDiag(game, reps) ? null : reps[game.id];
    if (!rep) {
      rep = await analyzeGame(game, engine, () => alive);
      if (!rep || !alive) return;
      await saveReport(game.id, rep);
    }
    const chosen = [...rep.errors].sort((a, b) => b.loss - a.loss).slice(0, MAX_MOMENTS).sort((a, b) => a.ply - b.ply);
    if (!chosen.length) {
      phase = 'done';
      setStatus('ok', 'Sin errores graves', 'El motor no encuentra ninguna jugada tuya que regalase la partida. ¡Buen trabajo! Puedes verla entera en Analizar para afinar detalles.');
      renderActions(); return;
    }
    for (const err of chosen) {
      if (!alive) return;
      step.textContent = `Preparando el momento ${moments.length + 1} de ${chosen.length}…`;
      const fen = fens[err.ply];
      const r = await engine.analyse(fen, { depth: 16 });
      if (!r.lines[0]?.pv.length) continue;
      moments.push({ err, fen, lines: r.lines, before: wp(r.lines[0], white) });
    }
    if (!alive) return;
    if (!moments.length) { phase = 'done'; setStatus('ok', 'Sin errores graves', ''); renderActions(); return; }
    ask();
  })();

  return () => { alive = false; engine.destroy(); board.destroy(); };
};

/** Abre la revisión guiada de una partida. */
export function openGuided(nav: Nav, game: DiagGame, back: { view: string; params?: Record<string, any> }, rail = 'play') {
  nav.go('guided', { game, back, rail });
}
