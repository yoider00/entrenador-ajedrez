import { Chess } from 'chess.js';
import type { Mount } from '../main';
import { START_FEN, type BookMove } from '../db';
import { h, toast, askText } from '../ui';
import { Board, uciToMove, type Key } from '../board';
import { Engine, evalShare, evalText, winChance, type PvLine } from '../engine';
import { createMovesPanel } from '../movelist';
import { figurine, escapeHtml } from '../notation';
import { parsePgnGame } from '../importers/pgn';
import { addCard } from '../srs';
import { explainLine, positionPlans } from '../coach';
import { explainNote, fenHistory, moveLabel, plansView, prevMove, rich } from '../coachview';
import { bookInfo, type BookInfo } from '../openings/data';
import { structureOf } from '../openings/structures';
import { createExplorerPanel, myLevel, loadLevel } from '../explorer';
import { KINDS, KIND_ORDER, bookOpinion, classify, glyphKind, markHtml, moveAccuracy, type Judged, type MoveKind } from '../glyphs';

type Verdict = Judged;
const BAD = new Set<MoveKind>(['inaccuracy', 'mistake', 'blunder']);
/** Jugadas que cambian la partida: las que se marcan como momentos clave. */
const KEY = new Set<MoveKind>(['brilliant', 'great', 'mistake', 'blunder']);
/** Errores que merece la pena repasar. */
const ERRORS = new Set<MoveKind>(['mistake', 'blunder']);

export const mountAnalysis: Mount = (el, nav, params) => {
  const engine = new Engine();
  const opponent = new Engine();
  /** Motor aparte para revisar la partida entera sin cortar el análisis de la posición. */
  let reviewer: Engine | null = null;
  let reviewRun = 0;
  let reviewing = false;
  const summaryEl = h('section.review-sum', { hidden: true });
  const bookEl = h('section.book-info', { hidden: true });
  const explorer = createExplorerPanel({ onPlay: (san) => { playSan(san); maybeReply(); }, elo: myLevel });
  loadLevel().then(() => explorer.refreshLevel());
  let book: BookInfo | null = null;
  let bookKey = '';
  /** Bandos cuyos errores ya se mandaron al repaso. */
  const sent = new Set<'w' | 'b'>();
  let startFen = params.fen || START_FEN;
  let moves: BookMove[] = [];
  let ply = 0; // posición mostrada
  const evals = new Map<string, PvLine[]>(); // por FEN
  const verdicts = new Map<number, Verdict>();
  let engineReplies = false;
  let skill = 5;
  let orientation: 'white' | 'black' = startFen.split(' ')[1] === 'b' ? 'black' : 'white';

  const chessAt = (n: number) => {
    const c = new Chess(startFen);
    for (let i = 0; i < n; i++) c.move(moves[i].san);
    return c;
  };
  /** «12.» o «12…» delante de la jugada n (contando desde 1). */
  const moveNo = (n: number) => { const f = chessAt(n - 1).fen().split(' '); return f[1] === 'w' ? `${f[5]}.` : `${f[5]}…`; };
  const moveHtml = (n: number) => figurine(escapeHtml(moveNo(n) + moves[n - 1].san));
  const side = (n: number): 'w' | 'b' => ((n % 2 === 1) === (startFen.split(' ')[1] !== 'b') ? 'w' : 'b');

  let chess = new Chess(startFen);
  const boardEl = h('div.board');
  const board = new Board(boardEl, chess, { userColor: 'both', orientation, onMove: (o, d) => onMove(o, d) });
  const bar = h('div.evalbar', {}, h('div.evalbar-white'));
  const evalEl = h('div.engine-eval', {}, '…');
  const depthEl = h('span.small.muted');
  const pvs = h('div');
  const verdictEl = h('div.status');
  const coachEl = h('div.coach', { 'aria-live': 'polite' });
  let coachedFen = '';
  const movesPanel = createMovesPanel({ mode: 'browse', onView: (p) => jump(p), onLive: () => jump(moves.length) });
  const movesHint = h('p.small.muted.moves-hint', {}, 'Mueve las piezas para analizar. Cada jugada se valora comparándola con la mejor del motor.');
  movesPanel.el.insertBefore(movesHint, movesPanel.el.querySelector('.moves-nav'));
  const reviewBtn = h('button.primary', { onclick: () => reviewGame() }, 'Revisar la partida') as HTMLButtonElement;
  const replyToggle = h('input', { type: 'checkbox', onchange: (e: Event) => { engineReplies = (e.target as HTMLInputElement).checked; maybeReply(); } }) as HTMLInputElement;
  const skillSel = h('select', { 'aria-label': 'Nivel del motor', onchange: (e: Event) => (skill = Number((e.target as HTMLSelectElement).value)) },
    ...[[0, 'Principiante'], [5, 'Club'], [10, 'Fuerte'], [15, 'Experto'], [20, 'Máximo']].map(([v, t]) => h('option', { value: v, selected: v === skill }, String(t))));

  // Panel con pestañas: lo que no hace falta ver en cada jugada (teoría, planes, herramientas).
  type PanelTab = 'theory' | 'plans' | 'tools';
  let panelTab: PanelTab = (localStorage.getItem('analysis.tab') as PanelTab) || 'theory';
  const plansEmpty = h('p.small.muted', {}, 'Aquí aparecen la idea del motor y los planes para cada bando en la posición del tablero.');
  const panes: Record<PanelTab, HTMLElement> = {
    theory: h('div.an-pane', {}, bookEl, explorer.el),
    plans: h('div.an-pane', {}, coachEl, plansEmpty),
    tools: h('div.an-pane', {},
      h('div.controls', {},
        h('button', { onclick: loadPosition }, 'Cargar FEN o PGN'),
        h('button', { onclick: addToReview }, 'Añadir al repaso')),
      h('div.row', {}, h('label', {}, replyToggle, 'El motor responde'), skillSel),
      h('p.small.muted', {}, 'Con «El motor responde», cada vez que muevas, el motor contesta con el nivel elegido.')),
  };
  const PANEL_LABEL: Record<PanelTab, string> = { theory: 'Teoría', plans: 'Planes', tools: 'Herramientas' };
  const panelTabs = h('div.tabs.an-tabs', { role: 'tablist', 'aria-label': 'Más sobre la posición' });
  const drawPanel = () => {
    panelTabs.replaceChildren(...(Object.keys(panes) as PanelTab[]).map((id) =>
      h('button.tab', { role: 'tab', 'aria-selected': String(panelTab === id), onclick: () => { panelTab = id; localStorage.setItem('analysis.tab', id); drawPanel(); } }, PANEL_LABEL[id])));
    for (const [id, p] of Object.entries(panes)) p.hidden = id !== panelTab;
  };
  drawPanel();

  const navEl = movesPanel.el.querySelector('.moves-nav');
  el.replaceChildren(h('div.trainer.an3.has-nav', {},
    h('div.board-col', {}, bar, h('div.board-stack', {}, boardEl, navEl ?? '')),
    h('div.side.an-side', {},
      h('div.an-main', {},
        h('div.engine', {}, h('div.engine-head', {}, evalEl, depthEl), pvs),
        verdictEl,
        summaryEl,
        movesPanel.el,
        h('div.controls', {},
          h('button', { onclick: () => { orientation = orientation === 'white' ? 'black' : 'white'; board.setOrientation(orientation); bar.classList.toggle('flipped', orientation === 'black'); } }, 'Girar'),
          reviewBtn)),
      h('div.an-panel', {}, panelTabs, ...Object.values(panes)))));
  bar.classList.toggle('flipped', orientation === 'black');

  function render() {
    movesPanel.update({
      moves, startFen, played: moves.length, view: ply === moves.length ? null : ply,
      marks: new Map([...verdicts].map(([n, v]) => [n - 1, v.kind])),
    });
    movesHint.hidden = moves.length > 0;
    reviewBtn.hidden = moves.length === 0;
    renderSummary();
    updateBook();
    explorer.update(chess.fen());
    const v = verdicts.get(ply);
    if (v) {
      const k = KINDS[v.kind];
      verdictEl.className = `status verdict-box ${v.kind}`;
      verdictEl.replaceChildren(
        h('div.verdict-head', { html: `${markHtml(v.kind)} <strong class="verdict ${v.kind}">${figurine(escapeHtml(moves[ply - 1].san))}: ${k.label}</strong>` }),
        h('span', {}, k.says),
        v.best && v.kind !== 'forced' ? h('span', { html: `Mejor era ${figurine(escapeHtml(v.best))}.` }) : '',
        ...bookOpinion(moves[ply - 1]).map((t) => h('span.book-say', { html: markHtml(glyphKind(moves[ply - 1].glyph), 'book') + ' ' + rich(t) })));
    } else {
      verdictEl.className = 'status';
      verdictEl.replaceChildren(h('span.muted', {}, ply === 0 ? 'Posición inicial' : 'Analizando la jugada…'));
    }
    renderCoach();
  }

  /** Comentario de la jugada que llevó aquí y planes de la posición. */
  function renderCoach() {
    const fen = chess.fen();
    const sans = moves.map((m) => m.san);
    const parts: HTMLElement[] = [];
    if (ply > 0) {
      const before = chessAt(ply - 1).fen();
      const v = verdicts.get(ply);
      const prev = prevMove(startFen, sans, ply - 1);
      const sound = v ? !BAD.has(v.kind) : undefined;
      const tag = v ? ` (${KINDS[v.kind].label.toLowerCase()})` : '';
      parts.push(explainNote(`La jugada ${moveLabel(before, sans[ply - 1])}${tag}`, before, sans[ply - 1], { prev, sound, kind: v && !sound ? 'warn' : '' }));
      if (v?.best && !sound) parts.push(explainNote(`Mejor era ${v.best}`, before, v.best, { prev, sound: true, kind: 'alt' }));
    }
    if (!chess.isGameOver()) {
      const line = evals.get(fen)?.[0];
      const idea = line?.pv.length && line.depth >= 12 ? explainLine(fen, line.pv) : null;
      parts.push(plansView(positionPlans(fen, line, fenHistory(startFen, sans, ply).slice(0, -1)), fen, idea));
    }
    coachEl.replaceChildren(...parts);
    plansEmpty.hidden = parts.length > 0;
  }

  function showLines(lines: PvLine[], fen: string) {
    const best = lines[0];
    evalEl.textContent = evalText(best);
    depthEl.textContent = best ? `profundidad ${best.depth}` : '';
    (bar.firstElementChild as HTMLElement).style.height = `${evalShare(best) * 100}%`;
    pvs.replaceChildren(...lines.map((l) => {
      const c = new Chess(fen);
      const sans: string[] = [];
      for (const u of l.pv.slice(0, 10)) { try { sans.push(c.move(uciToMove(u)).san); } catch { break; } }
      return h('div.pv', { onclick: () => playUci(l.pv[0]), title: 'Jugar esta línea' }, h('b', {}, evalText(l)), h('span', { html: figurine(escapeHtml(sans.join(' '))) }));
    }));
    if (best?.pv[0]) {
      const m = uciToMove(best.pv[0]);
      board.shapes([{ orig: m.from as Key, dest: m.to as Key, brush: 'paleBlue' }]);
    }
  }

  async function analyse() {
    const fen = chess.fen();
    if (chess.isGameOver()) {
      evalEl.textContent = chess.isCheckmate() ? 'Mate' : 'Tablas';
      pvs.replaceChildren(); board.shapes([]); depthEl.textContent = '';
      // En una posición terminada no hay nada que analizar: la jugada que llevó aquí se valora por el resultado.
      if (ply > 0 && !verdicts.has(ply)) {
        const prevFen = chessAt(ply - 1).fen();
        if (!evals.get(prevFen)?.length) {
          const prev = await engine.analyse(prevFen, { depth: 14, multipv: 2 });
          if (chess.fen() !== fen) return;
          if (prev.lines.length) evals.set(prevFen, prev.lines);
        }
        if (judgeAt(ply)) render();
      }
      return;
    }
    // Para valorar la jugada hace falta también la evaluación de la posición anterior.
    if (ply > 0 && !verdicts.has(ply)) {
      const prevFen = chessAt(ply - 1).fen();
      if (!(evals.get(prevFen)?.[0]?.depth! >= 12)) {
        verdictEl.replaceChildren(h('span.muted', {}, 'Valorando la jugada…'));
        const prev = await engine.analyse(prevFen, { depth: 14, multipv: 2 });
        if (chess.fen() !== fen) return;
        if (prev.lines.length) evals.set(prevFen, prev.lines);
      }
    }
    const res = await engine.analyse(fen, { depth: 20, multipv: 3 }, (lines) => {
      if (chess.fen() !== fen) return;
      showLines(lines, fen);
      if (lines[0]?.depth >= 12) {
        evals.set(fen, lines); if (judgeAt(ply)) render();
        if (coachedFen !== fen) { coachedFen = fen; renderCoach(); }
      }
    });
    if (res.lines.length && chess.fen() === fen) { evals.set(fen, res.lines); if (judgeAt(ply)) render(); else renderCoach(); }
  }

  /** Valora la jugada n (la que lleva de la posición n−1 a la n). Devuelve true si es nueva. */
  function judgeAt(n: number): boolean {
    if (n === 0 || verdicts.has(n) || n > moves.length) return false;
    const prev = chessAt(n - 1);
    const now = chessAt(n);
    const moverWhite = prev.turn() === 'w';
    const lines = evals.get(prev.fen());
    const before = lines?.[0];
    if (!before) return false;
    let after: number;
    if (now.isCheckmate()) after = 100;
    else if (now.isGameOver()) after = 50;
    else {
      const a = evals.get(now.fen())?.[0];
      if (!a || a.depth < 12) return false;
      after = winChance(a, moverWhite);
    }
    let bestSan: string | undefined;
    try { bestSan = new Chess(prev.fen()).move(uciToMove(before.pv[0])).san; } catch { /* nada */ }
    const second = lines[1] ? winChance(lines[1], moverWhite) : undefined;
    const v: Verdict = classify(prev.fen(), moves[n - 1].san, bestSan, winChance(before, moverWhite), after, second);
    verdicts.set(n, v);
    return true;
  }

  /** Precisión y número de jugadas de cada tipo, por bando. */
  function renderSummary() {
    if (!verdicts.size) { summaryEl.hidden = true; return; }
    summaryEl.hidden = false;
    const acc = { w: [] as number[], b: [] as number[] };
    const count = { w: new Map<MoveKind, number>(), b: new Map<MoveKind, number>() };
    for (const [n, v] of verdicts) {
      const s = side(n);
      acc[s].push(moveAccuracy(v.loss));
      count[s].set(v.kind, (count[s].get(v.kind) ?? 0) + 1);
    }
    const pct = (a: number[]) => (a.length ? (a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) : '—');
    const rows = KIND_ORDER.filter((k) => count.w.has(k) || count.b.has(k)).map((k) =>
      h('div.rs-row', {},
        h('span.rs-n', {}, String(count.w.get(k) ?? 0)),
        h('span.rs-kind', { html: `${markHtml(k)} ${KINDS[k].label}` }),
        h('span.rs-n', {}, String(count.b.get(k) ?? 0))));
    const done = verdicts.size;
    summaryEl.replaceChildren(
      h('div.rs-head', {},
        h('div.rs-acc.w', {}, h('b', {}, pct(acc.w)), h('span', {}, 'Precisión blancas')),
        h('div.rs-acc.b', {}, h('b', {}, pct(acc.b)), h('span', {}, 'Precisión negras'))),
      h('div.rs-rows', {}, ...rows),
      keyMoments(),
      reviewing ? '' : sendButtons(),
      reviewing ? h('p.small.muted.rs-progress', {}, `Revisando… ${done} de ${moves.length} jugadas`)
        : done < moves.length ? h('p.small.muted.rs-progress', {}, `Valoradas ${done} de ${moves.length} jugadas. «Revisar la partida» las valora todas.`) : '');
  }

  /** Lista de las jugadas que decidieron la partida; cada una lleva a su posición. */
  function keyMoments() {
    const key = [...verdicts].filter(([, v]) => KEY.has(v.kind)).sort((a, b) => a[0] - b[0]);
    if (!key.length) return reviewing ? '' : h('p.small.muted.rs-progress', {}, 'Sin errores ni jugadas destacadas.');
    return h('div.rs-key', {},
      h('h3.rs-title', {}, 'Momentos clave'),
      ...key.map(([n, v]) => h(`button.rs-moment.${side(n)}`, {
        onclick: () => jump(n), 'aria-current': ply === n ? 'true' : undefined,
        html: `${markHtml(v.kind)}<b>${moveHtml(n)}</b><span>${KINDS[v.kind].label}${v.best && BAD.has(v.kind) ? `, mejor era ${figurine(escapeHtml(v.best))}` : ''}</span>`,
      })));
  }

  /** Botones para llevar al repaso los errores de cada bando. */
  function sendButtons() {
    const count = { w: 0, b: 0 };
    for (const [n, v] of verdicts) if (ERRORS.has(v.kind)) count[side(n)]++;
    const btn = (s: 'w' | 'b') => {
      const who = s === 'w' ? 'blancas' : 'negras';
      return sent.has(s)
        ? h('button.ghost', { disabled: true }, `Errores de ${who} en tu repaso`)
        : h('button.ghost', { onclick: () => sendMistakes(s) }, `Repasar errores de ${who} (${count[s]})`);
    };
    const sides = (['w', 'b'] as const).filter((s) => count[s]);
    return sides.length ? h('div.rs-send', {}, ...sides.map(btn)) : '';
  }

  /** Cada error o error grave del bando pasa al repaso: la posición de antes y la línea del motor. */
  async function sendMistakes(s: 'w' | 'b') {
    let added = 0;
    for (const [n, v] of [...verdicts].sort((a, b) => a[0] - b[0])) {
      if (side(n) !== s || !ERRORS.has(v.kind)) continue;
      const fen = chessAt(n - 1).fen();
      const pv = evals.get(fen)?.[0]?.pv;
      if (!pv?.length) continue;
      await addCard(fen, pv.slice(0, 6), 'Partida analizada');
      added++;
    }
    sent.add(s);
    nav.refreshBadge();
    renderSummary();
    toast(added ? `${added} ${added === 1 ? 'posición añadida' : 'posiciones añadidas'} a tu repaso: tendrás que encontrar la mejor jugada.` : 'No había errores con línea del motor para repasar.', added ? 'ok' : 'info');
  }

  /** Busca la apertura de la partida cuando cambian las jugadas. */
  function updateBook() {
    if (startFen !== START_FEN || !moves.length) { bookEl.hidden = true; return; }
    const sans = moves.map((m) => m.san);
    const key = sans.join(' ');
    if (key === bookKey) { renderBook(); return; }
    bookKey = key;
    book = null;
    bookInfo(sans).then((b) => { if (bookKey === key) { book = b; renderBook(); } }).catch(() => { bookEl.hidden = true; });
  }

  /** Nombre de la apertura y primera jugada que sale de la teoría. */
  function renderBook() {
    if (!book || startFen !== START_FEN || !moves.length) { bookEl.hidden = true; return; }
    const b = book;
    bookEl.hidden = false;
    const head = b.line && b.family
      ? h('div.bi-name', {},
          h('span.op-eco', {}, b.line.eco),
          h('div.bi-text', {}, h('b', {}, b.line.es), h('span.small.muted', {}, b.line.name),
            h('button.ghost.bi-go', { onclick: () => nav.go('openings', { family: b.family!.key, line: b.line!.name }) }, 'Ver en Aperturas')))
      : h('div.bi-name', {}, h('div.bi-text', {}, h('b', {}, 'Apertura poco común'), h('span.small.muted', {}, 'La primera jugada ya no aparece en la base de aperturas.')));
    const novelty = b.depth < moves.length && b.depth > 0
      ? h('button.bi-novelty', {
          onclick: () => jump(b.depth + 1), 'aria-current': ply === b.depth + 1 ? 'true' : undefined,
          html: `<span class="bi-tag">Novedad</span><span><b>${moveHtml(b.depth + 1)}</b> sale de la teoría. La base llega hasta ${moveHtml(b.depth)}.</span>`,
        })
      : b.depth === moves.length ? h('p.small.muted.bi-note', {}, 'Hasta aquí, todas las jugadas son teoría conocida.') : '';
    const st = ply >= 8 ? structureOf(chess.fen()) : undefined;
    const struct = st ? h('div.op-struct.bi-struct', {},
      h('span', {}, h('span.small.muted', {}, 'Estructura de peones: '), h('b', {}, st.es)),
      h('button.ghost.st-link', { onclick: () => nav.go('openings', b.family && st.families.includes(b.family.key) ? { family: b.family.key, tab: 'middle' } : { filter: 'middle', q: st.es }) }, 'Ver el plan')) : '';
    bookEl.replaceChildren(head, novelty, struct);
  }

  /** Analiza todas las posiciones de la partida y valora cada jugada. */
  async function reviewGame() {
    if (reviewing || !moves.length) return;
    const run = ++reviewRun;
    reviewing = true;
    reviewBtn.disabled = true;
    reviewBtn.textContent = 'Revisando…';
    reviewer ??= new Engine();
    renderSummary();
    for (let n = 0; n <= moves.length; n++) {
      if (run !== reviewRun) return;
      const c = chessAt(n);
      const fen = c.fen();
      const have = evals.get(fen);
      if (!c.isGameOver() && !(have && have[0].depth >= 14 && have.length >= 2)) {
        const res = await reviewer.analyse(fen, { depth: 14, multipv: 2 });
        if (run !== reviewRun) return;
        const now = evals.get(fen);
        if (res.lines.length && !(now && now.length >= 2 && now[0].depth > res.lines[0].depth)) evals.set(fen, res.lines);
      }
      if (n > 0) judgeAt(n);
      render();
    }
    stopReview();
    render();
  }

  /** Corta la revisión en curso (por ejemplo, si la partida cambia). */
  function stopReview() {
    reviewRun++;
    reviewing = false;
    reviewBtn.disabled = false;
    reviewBtn.textContent = 'Revisar la partida';
  }

  function jump(n: number) {
    ply = Math.max(0, Math.min(moves.length, n));
    chess = chessAt(ply);
    board.show(chess);
    board.sync();
    render();
    analyse();
  }

  function playSan(san: string) {
    // Una jugada nueva en mitad de la partida corta lo que venía después.
    if (ply < moves.length) {
      moves = moves.slice(0, ply);
      for (const k of [...verdicts.keys()]) if (k > ply) verdicts.delete(k);
      sent.clear();
      stopReview();
    }
    moves.push({ san });
    jump(ply + 1);
  }

  function playUci(uci: string) {
    try { playSan(new Chess(chess.fen()).move(uciToMove(uci)).san); } catch { /* nada */ }
  }

  async function onMove(from: Key, to: Key) {
    const mv = await board.tryUserMove(from, to);
    if (!mv) { board.sync(); return; }
    chess.undo();
    playSan(mv.san);
    maybeReply();
  }

  async function maybeReply() {
    if (!engineReplies || chess.isGameOver()) return;
    const myTurnWhite = orientation === 'white';
    if ((chess.turn() === 'w') === myTurnWhite) return;
    const fen = chess.fen();
    const res = await opponent.analyse(fen, { movetime: 700, multipv: 1, skill });
    if (res.bestmove && chess.fen() === fen) playUci(res.bestmove);
  }

  async function loadPosition() {
    const text = await askText('Pega una posición FEN o una partida PGN', '', 'Cargar');
    if (!text) return;
    try {
      if (/^\s*([rnbqkpRNBQKP1-8]+\/){7}/.test(text)) {
        new Chess(text.trim());
        startFen = text.trim(); moves = [];
      } else {
        const g = parsePgnGame(text);
        if (g.error) toast(g.error, 'error');
        startFen = g.study.fen; moves = g.study.moves;
      }
      verdicts.clear();
      sent.clear();
      stopReview();
      jump(0);
    } catch (e: any) {
      toast(`No se pudo cargar: ${e.message ?? e}`, 'error');
    }
  }

  async function addToReview() {
    const lines = evals.get(chess.fen());
    if (!lines?.[0]?.pv.length) return toast('Espera a que el motor termine de analizar esta posición.', 'info');
    await addCard(chess.fen(), lines[0].pv.slice(0, 6), 'Análisis');
    nav.refreshBadge();
    toast('Posición añadida a tu repaso con la línea del motor', 'ok');
  }


  if (params.pgn) {
    const g = parsePgnGame(params.pgn);
    startFen = g.study.fen; moves = g.study.moves;
  }
  jump(params.pgn ? Math.min(moves.length, params.ply ?? moves.length) : 0);

  return () => { movesPanel.destroy(); reviewRun++; engine.destroy(); opponent.destroy(); reviewer?.destroy(); board.destroy(); };
};
