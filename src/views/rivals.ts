// Preparar un rival: qué abre, dónde falla, la línea más probable contra ti y un sparring que juega como él.
import { Chess } from 'chess.js';
import type { Mount, Nav } from '../main';
import { h, toast, confirmBox } from '../ui';
import { Board, uciToMove, type Key, type DrawShape } from '../board';
import { Engine } from '../engine';
import { botMove, savedElo } from '../bot';
import { figurine } from '../notation';
import { createMovesPanel } from '../movelist';
import { START_FEN } from '../db';
import type { Side } from '../games/games';
import { analyzeGames, diagnose, weakSpot, reports, needsAnalysis, type Diagnosis, type GameReport } from '../games/insight';
import {
  rivals, rival, fetchRival, deleteRival, rivalReportsKey, buildTree, branches, pickWeighted, myRepertoireMap, likelyLine,
  type Rival, type RivalMeta, type Tree, type LikelyStep,
} from '../games/rivals';

const SITE_ES = { lichess: 'Lichess', chesscom: 'Chess.com' } as const;
const pct = (p: number) => `${Math.round(p * 100)} %`;
const sideEs = (s: Side) => (s === 'white' ? 'blancas' : 'negras');
const other = (s: Side): Side => (s === 'white' ? 'black' : 'white');
const num = (ply: number, first: boolean) => (ply % 2 === 0 ? `${ply / 2 + 1}.` : first ? `${(ply + 1) / 2}…` : '');
const nGames = (n: number) => `${n} ${n === 1 ? 'partida' : 'partidas'}`;
const lineHtml = (sans: string[], from = 0) => sans.map((s, i) => num(from + i, i === 0) + figurine(s)).join(' ');

export const mountRivals: Mount = (el, nav, params) => {
  let teardown: (() => void) | undefined;
  let alive = true;
  if (params.id) {
    rival(params.id).then((r) => {
      if (!alive) return;
      if (!r) { nav.go('rivals'); return; }
      teardown = renderRival(el, nav, r);
    });
  } else renderIndex(el, nav);
  return () => { alive = false; teardown?.(); };
};

// ───────────────────────── Lista de rivales ─────────────────────────

function renderIndex(el: HTMLElement, nav: Nav) {
  const user = h('input', { type: 'text', placeholder: 'Usuario de tu rival', 'aria-label': 'Usuario del rival', autocomplete: 'off' }) as HTMLInputElement;
  const site = h('select', { 'aria-label': 'Dónde juega' }, h('option', { value: 'lichess' }, 'Lichess'), h('option', { value: 'chesscom' }, 'Chess.com')) as HTMLSelectElement;
  const count = h('select', { 'aria-label': 'Cuántas partidas' }, ...[50, 100, 200, 300].map((n) => h('option', { value: String(n), selected: n === 100 }, `Últimas ${n}`))) as HTMLSelectElement;
  const msg = h('p.small.muted.imp-msg', {}, 'Se descargan sus partidas públicas y se guardan solo en este equipo.');
  const go = h('button.primary', {}, 'Preparar la partida') as HTMLButtonElement;
  const list = h('div.rv-list');

  const prepare = async (s: RivalMeta['site'], u: string, n: number) => {
    go.disabled = true;
    msg.textContent = `Pidiendo las partidas de ${u} a ${SITE_ES[s]}…`;
    try {
      const meta = await fetchRival(s, u, n);
      toast(`${meta.games} partidas de ${meta.user}`, 'ok');
      nav.go('rivals', { id: meta.id });
    } catch (e: any) {
      msg.textContent = `No se pudieron traer sus partidas: ${e?.message ?? e}`;
      go.disabled = false;
    }
  };
  go.onclick = () => {
    const u = user.value.trim();
    if (!u) { msg.textContent = 'Escribe el usuario de tu rival.'; user.focus(); return; }
    prepare(site.value as RivalMeta['site'], u, Number(count.value));
  };
  user.addEventListener('keydown', (e) => { if (e.key === 'Enter') go.click(); });

  const renderList = async () => {
    const all = await rivals();
    list.replaceChildren(...(all.length ? [h('h2.rp-h', {}, 'Rivales preparados'), ...all.map((r) => h('div.rv-item', {},
      h('button.rv-open', { onclick: () => nav.go('rivals', { id: r.id }) },
        h('b', {}, r.user), h('span.small.muted', {}, `${SITE_ES[r.site]}, ${r.games} partidas, ${new Date(r.t).toLocaleDateString('es', { day: 'numeric', month: 'short' })}`)),
      h('button.ghost', { onclick: () => prepare(r.site, r.user, Math.max(50, r.games)) }, 'Actualizar'),
      h('button.ghost.my-del', { 'aria-label': `Borrar a ${r.user}`, onclick: async () => { if (await confirmBox(`¿Borrar la preparación contra ${r.user}?`, 'Borrar')) { await deleteRival(r.id); renderList(); } } }, '✕')))] : []));
  };

  el.replaceChildren(h('section.shelf.rp-view', {},
    h('header.shelf-head', {}, h('div', {}, h('h1', {}, 'Preparar un rival'),
      h('p', {}, 'Escribe el usuario de tu próximo rival. La app estudia sus partidas públicas: qué abre con cada color, dónde suele fallar y qué línea es la más probable contra tu repertorio. Después puedes jugar contra un sparring que elige sus jugadas como él.'))),
    h('section.rp-start', {}, h('h2', {}, '¿Contra quién juegas?'),
      h('div.imp-fields.rv-fields', {}, user, site, count, go), msg),
    list));
  renderList();
  if (!__MOBILE__) user.focus(); // en el móvil abriría el teclado sin pedirlo
}

// ───────────────────────── Ficha de un rival ─────────────────────────

function renderRival(el: HTMLElement, nav: Nav, r: Rival): () => void {
  let alive = true;
  const whiteN = r.list.filter((g) => g.me === 'white').length;
  let side: Side = whiteN >= r.list.length - whiteN ? 'white' : 'black';
  let tree: Tree = buildTree(r.list, side);
  let mine = new Map<string, string>();
  let rep: Record<string, GameReport> = {};
  let diag: Diagnosis | null = null;
  let seq: string[] = [];
  let view: number | null = null;
  let playing = false;
  let tab: 'summary' | 'errors' = 'summary';
  let analyzing = false;
  let progress = [0, 0];
  let anEngine: Engine | null = null;
  let playEngine: Engine | null = null;
  let timer = 0;
  const you = () => other(side);

  const boardEl = h('div.board');
  const board = new Board(boardEl, new Chess(), { userColor: 'both', onMove: (o, d) => onMove(o, d) });
  const moves = createMovesPanel({ mode: 'browse', onView: (p) => { view = p; draw(); }, onLive: () => { view = null; draw(); } });
  const status = h('div.status', { hidden: true });
  const here = h('div.rv-here');
  const controls = h('div.controls');
  const likely = h('div.rv-likely');
  const sideChips = h('div.chips.rv-sides', { role: 'group', 'aria-label': 'Color del rival' });
  const tabs = h('div.tabs', { role: 'tablist' });
  const body = h('div.rv-body');

  const position = (s = seq.slice(0, view ?? seq.length)) => { const c = new Chess(); for (const m of s) c.move(m); return c; };
  const shown = () => seq.slice(0, view ?? seq.length);
  const setStatus = (kind: string, title: string, text = '') => {
    status.hidden = false; status.className = `status ${kind}`;
    status.replaceChildren(h('strong', {}, title), text ? h('span', { html: text }) : '');
  };

  const draw = () => {
    const c = position();
    board.show(c);
    board.setOrientation(you());
    const myTurn = (c.turn() === 'w') === (you() === 'white');
    board.setUserColor(playing ? (view === null && myTurn && !c.isGameOver() ? you() : 'none') : 'both');
    board.sync();
    const shapes: DrawShape[] = [];
    if (!playing) {
      const list = branches(tree, c.fen()).slice(0, 4);
      const total = list.reduce((s, b) => s + b.n, 0);
      for (const b of list) {
        try { const m = new Chess(c.fen()).move(b.san); shapes.push({ orig: m.from as Key, dest: m.to as Key, brush: myTurn ? 'paleGrey' : 'paleBlue', modifiers: { lineWidth: 4 + Math.round((b.n / total) * 10) } }); } catch { /* */ }
      }
      const repMove = myTurn ? mine.get(`${you()}|${c.fen().split(' ').slice(0, 4).join(' ')}`) : undefined;
      if (repMove) try { const m = new Chess(c.fen()).move(repMove); shapes.push({ orig: m.from as Key, dest: m.to as Key, brush: 'green' }); } catch { /* */ }
    }
    board.shapes(shapes);
    moves.update({ moves: seq.map((san) => ({ san })), startFen: START_FEN, played: seq.length, view });
    renderHere(c, myTurn);
    renderControls();
  };

  const advance = (san: string) => {
    if (view !== null) { seq = seq.slice(0, view); view = null; }
    seq = [...seq, san];
    draw();
  };

  /** Lo que se jugó en sus partidas desde esta posición. */
  const renderHere = (c: Chess, myTurn: boolean) => {
    if (playing) { here.replaceChildren(); return; }
    const list = branches(tree, c.fen());
    const total = list.reduce((s, b) => s + b.n, 0);
    const ply = shown().length;
    const repMove = myTurn ? mine.get(`${you()}|${c.fen().split(' ').slice(0, 4).join(' ')}`) : undefined;
    if (!list.length) {
      here.replaceChildren(h('p.small.muted', {}, ply ? `${r.user} nunca llegó a esta posición con ${sideEs(side)} en sus partidas.` : `No hay partidas de ${r.user} con ${sideEs(side)}.`));
      return;
    }
    const worst = myTurn && list.length > 1 ? [...list].filter((b) => b.n >= 2).sort((a, b) => a.pts - b.pts)[0] : undefined;
    here.replaceChildren(
      h('div.op-next-title', {}, myTurn ? `Lo que le jugaron sus rivales (${nGames(total)})` : `Lo que juega ${r.user} aquí (${nGames(total)})`),
      h('div.rv-branches', {}, ...list.slice(0, 8).map((b) => h(`button.rv-branch${b.san === repMove ? '.mine' : ''}${worst && b === worst ? '.worst' : ''}`, { onclick: () => advance(b.san) },
        h('b', { html: num(ply, true) + figurine(b.san) }),
        h('span.rv-freq', {}, h('i', { style: `width:${(b.n / total) * 100}%` })),
        h('span.small', {}, `${b.n} (${pct(b.n / total)})`),
        h('span.small.muted', {}, `él saca ${pct(b.pts)}`)))),
      repMove ? h('p.small', { html: `Tu repertorio aquí: <b>${figurine(repMove)}</b>${list.some((b) => b.san === repMove) ? '' : `. ${r.user} nunca se ha encontrado esta jugada: lo sacas de sus partidas.`}` }) : '',
      worst && worst.pts < 0.45 ? h('p.small', { html: `Con <b>${figurine(worst.san)}</b> le va peor: saca solo el ${pct(worst.pts)}.` }) : '');
  };

  const renderControls = () => {
    controls.replaceChildren(...(playing
      ? [h('button', { onclick: () => { seq = []; view = null; setStatus('', 'Partida nueva', `Juegas con ${sideEs(you())}.`); draw(); if (you() === 'black') reply(); } }, 'Empezar de nuevo'),
        h('button.ghost', { onclick: () => { playing = false; status.hidden = true; draw(); } }, 'Dejar de jugar')]
      : [h('button.primary', { onclick: () => startPlay(false) }, `Jugar contra ${r.user}`),
        seq.length ? h('button', { onclick: () => startPlay(true) }, 'Desde esta posición') : '',
        h('button.ghost', { onclick: () => nav.go('analysis', { fen: position().fen() }) }, 'Analizar')]));
  };

  // ───────── Sparring ─────────

  const startPlay = (fromHere: boolean) => {
    if (!fromHere) seq = [];
    else if (view !== null) seq = seq.slice(0, view);
    view = null;
    playing = true;
    setStatus('', `Juegas con ${sideEs(you())} contra ${r.user}`, 'Él elige sus jugadas como en sus partidas: lo que más repite sale más a menudo. Cuando la posición sale de sus partidas, responde el motor.');
    draw();
    const c = position();
    if ((c.turn() === 'w') === (side === 'white')) reply();
  };

  const reply = () => {
    clearTimeout(timer);
    timer = window.setTimeout(async () => {
      if (!alive || !playing) return;
      const c = position(seq);
      if (c.isGameOver()) return;
      const list = branches(tree, c.fen());
      const total = list.reduce((s, b) => s + b.n, 0);
      const b = pickWeighted(list);
      if (b) {
        seq = [...seq, b.san];
        setStatus('hint', `${r.user} juega ${num(seq.length - 1, true)}${figurine(b.san)}`, `Lo jugó en ${b.n} de ${nGames(total)} desde aquí.`);
        draw();
        return;
      }
      playEngine ??= new Engine();
      const pick = await botMove(playEngine, new Chess(c.fen()), savedElo());
      if (!alive || !playing) return;
      const mv = new Chess(c.fen()).move(uciToMove(pick.uci));
      seq = [...seq, mv.san];
      setStatus('', `Fuera de sus partidas: ${num(seq.length - 1, true)}${figurine(mv.san)}`, 'Esta posición no aparece en sus partidas, así que responde un bot de tu nivel (el Elo elegido en Jugar).');
      draw();
    }, 450);
  };

  const onMove = async (from: Key, to: Key) => {
    const promotion = await board.promotion(from, to);
    if (promotion === null) return;
    const c = position();
    let san = '';
    try { san = c.move({ from, to, promotion }).san; } catch { board.sync(); return; }
    if (playing) {
      const list = branches(tree, position(shown()).fen());
      const faced = list.find((b) => b.san === san);
      advance(san);
      setStatus('', `Jugaste ${figurine(san)}`, faced ? `Se lo jugaron en ${nGames(faced.n)}; él sacó el ${pct(faced.pts)}.` : 'Nadie le jugó esto en sus partidas: lo sacas de su preparación.');
      reply();
    } else advance(san);
  };

  // ───────── Línea más probable ─────────

  const renderLikely = () => {
    const steps: LikelyStep[] = likelyLine(tree, side, mine);
    if (!steps.length) { likely.replaceChildren(); return; }
    const lastRep = steps.map((s) => s.from === 'rep').lastIndexOf(true);
    const usesRep = lastRep >= 0;
    likely.replaceChildren(
      h('div.op-next-title', {}, usesRep ? 'Lo más probable contra tu repertorio' : 'Su línea más jugada'),
      h('p.rv-line', {}, ...steps.map((s, i) => h(`button.rv-step.${s.who}${s.from === 'rep' ? '.rep' : ''}`, {
        title: s.who === 'rival' ? `Él la juega en ${s.n} de ${s.total} partidas` : s.from === 'rep' ? 'Tu jugada de repertorio' : `Lo que más le jugaron (${s.n} de ${s.total})`,
        html: num(i, i === 0) + figurine(s.san), onclick: () => { seq = steps.slice(0, i + 1).map((x) => x.san); view = null; playing = false; status.hidden = true; draw(); },
      }))),
      h('p.small.muted', {}, usesRep
        ? `En verde, tus jugadas de repertorio. Tras la jugada ${Math.floor(lastRep / 2) + 1} se acaba lo que tienes preparado: ahí conviene estudiar.`
        : mine.size ? 'Tu repertorio no llega a cruzarse con sus partidas en esta línea.' : 'Importa tus partidas en Mi repertorio y aquí verás dónde se cruza con tu repertorio.'));
  };

  // ───────── Resumen y errores ─────────

  const renderTabs = () => {
    const errs = diag?.mistakes.filter((m) => m.side === side) ?? [];
    tabs.replaceChildren(...([['summary', 'Resumen'], ['errors', `Sus errores (${errs.length})`]] as const).map(([id, label]) =>
      h('button.tab', { role: 'tab', 'aria-selected': String(tab === id), onclick: () => { tab = id; renderTabs(); renderBody(); } }, label)));
  };

  const renderBody = () => {
    const games = r.list.filter((g) => g.me === side);
    const pending = r.list.filter((g) => needsAnalysis(g, rep)).length;
    const prog = pending ? h('div.rp-progress.rv-progress', {},
      h('span.small', {}, analyzing ? `Analizando sus aperturas: ${progress[0]} de ${progress[1]}` : `Faltan ${pending} partidas por analizar.`),
      h('div.progress', {}, h('div', { style: `width:${((r.list.length - pending) / r.list.length) * 100}%` })),
      analyzing ? '' : h('button.ghost', { onclick: runAnalysis }, 'Analizar')) : '';
    if (tab === 'errors') {
      const errs = (diag?.mistakes ?? []).filter((m) => m.side === side);
      body.replaceChildren(prog, ...(errs.length ? [h('p.small.muted', {}, `Posiciones de la apertura en las que ${r.user} perdió ventaja con ${sideEs(side)}. Si puedes llevarlo ahí, tienes la partida preparada.`),
        ...errs.slice(0, 25).map((m) => h('div.rv-err', {},
          h('div', {}, h(`span.kind${m.times >= 2 ? '.trap' : ''}`, {}, m.times >= 2 ? `Falla aquí ${m.times} de ${m.reached} veces` : 'Una vez'), m.familyEs ? h('span.small.muted', {}, ` ${m.familyEs}`) : ''),
          h('p.l-moves', { html: lineHtml(m.path.slice(-8), Math.max(0, m.path.length - 8)) }),
          h('p.small', { html: `Jugó <b>${num(m.path.length, true)}${figurine(m.played)}</b>${m.best ? `; lo bueno era <b>${figurine(m.best)}</b>` : ''}.` }),
          h('button', { onclick: () => { seq = [...m.path]; view = null; playing = false; status.hidden = true; draw(); boardEl.scrollIntoView({ block: 'nearest' }); } }, 'Ir a la posición')))]
        : [h('p.small.muted', {}, diag?.analyzed ? `No se encontraron errores de apertura de ${r.user} con ${sideEs(side)}.` : 'Sus errores aparecen al analizar sus partidas.')]));
      return;
    }
    const score = games.reduce((s, g) => s + g.score, 0) / (games.length || 1);
    const stats = (diag?.stats ?? []).filter((s) => s.side === side);
    const weak = diag ? weakSpot({ ...diag, stats, analyzed: games.filter((g) => rep[g.id]).length, points: games.filter((g) => rep[g.id]).reduce((s, g) => s + g.score, 0) }) : undefined;
    body.replaceChildren(prog,
      h('div.stat-row.rv-stats', {},
        h('div.stat', {}, h('b', {}, String(games.length)), h('span', {}, `partidas con ${sideEs(side)}`)),
        h('div.stat', {}, h('b', {}, pct(score)), h('span', {}, 'de los puntos para él'))),
      weak ? h('section.rp-weak.rv-weak', {}, h('span.kind.trap', {}, 'Su punto débil'),
        h('h2', {}, weak.es),
        h('p', {}, `Con ${sideEs(side)} saca el ${pct(weak.points / weak.games)} en ${weak.games} partidas y comete ${(weak.mistakes / weak.games).toFixed(1)} errores de apertura por partida. Intenta llevar la partida hacia aquí.`)) : '',
      stats.length ? h('div.rp-table.rv-table', { role: 'table' },
        h('div.rp-row.head', { role: 'row' }, h('span', {}, 'Apertura'), h('span', {}, 'Partidas'), h('span', {}, 'Saca'), h('span', {}, 'Errores por partida'), h('span')),
        ...stats.slice(0, 12).map((s) => h('div.rp-row', { role: 'row' },
          h('span.rp-name', {}, h('b', {}, s.es)), h('span', {}, String(s.games)),
          h('span.rp-score', {}, h('span.rp-bar', {}, h('i', { style: `width:${(s.points / s.games) * 100}%` })), pct(s.points / s.games)),
          h(`span${s.mistakes / s.games >= 1 ? '.rp-bad' : ''}`, {}, (s.mistakes / s.games).toFixed(1)),
          s.family !== '?' ? h('button.ghost', { onclick: () => nav.go('openings', { family: s.family, from: { back: 'rivals', id: r.id } }) }, 'Estudiar') : h('span')))) : '');
  };

  const renderSides = () => {
    const n = { white: whiteN, black: r.list.length - whiteN };
    sideChips.replaceChildren(...(['white', 'black'] as Side[]).map((s) => h('button.chip', {
      'aria-pressed': String(side === s), disabled: !n[s],
      onclick: () => { side = s; tree = buildTree(r.list, side); seq = []; view = null; playing = false; status.hidden = true; renderSides(); renderLikely(); renderTabs(); renderBody(); draw(); },
    }, `Él con ${sideEs(s)} (${n[s]})`)));
  };

  const runAnalysis = async () => {
    if (analyzing) return;
    analyzing = true;
    anEngine ??= new Engine();
    let last = 0;
    rep = await analyzeGames(r.list, anEngine, () => alive, (d, t) => {
      progress = [d, t];
      const bar = body.querySelector<HTMLElement>('.rv-progress');
      if (bar) { bar.querySelector<HTMLElement>('.progress > div')!.style.width = `${(d / t) * 100}%`; bar.querySelector('span')!.textContent = `Analizando sus aperturas: ${d} de ${t}`; }
      if (d - last >= 20) { last = d; void reports(rivalReportsKey(r.id)).then((x) => { rep = x; diag = diagnose(r.list, rep); if (alive) { renderTabs(); renderBody(); } }); }
    }, rivalReportsKey(r.id));
    analyzing = false;
    if (!alive) return;
    diag = diagnose(r.list, rep);
    renderTabs(); renderBody();
  };

  el.replaceChildren(h('div.trainer.rv-view', {},
    h('div.board-col', {}, boardEl),
    h('div.side', {},
      h('div.op-head', {},
        h('button.ghost.back', { onclick: () => nav.go('rivals') }, '‹ Rivales'),
        h('h2', {}, `Contra ${r.user}`),
        h('p.small.muted', {}, `${SITE_ES[r.site]}, ${r.list.length} partidas públicas descargadas el ${new Date(r.t).toLocaleDateString('es', { day: 'numeric', month: 'long' })}.`)),
      sideChips, status, moves.el, here, controls, likely, tabs, body)));

  renderSides(); renderTabs(); renderBody(); draw();
  // El tablero se creó fuera de la página: cuando ya está colocado, recalcula su tamaño y las flechas.
  const settle = window.setTimeout(() => { if (alive) { board.api.redrawAll(); draw(); } }, 30);
  (async () => {
    [mine, rep] = await Promise.all([myRepertoireMap(), reports(rivalReportsKey(r.id))]);
    if (!alive) return;
    diag = diagnose(r.list, rep);
    renderLikely(); renderTabs(); renderBody(); draw();
    if (r.list.some((g) => needsAnalysis(g, rep))) runAnalysis();
  })();

  return () => { alive = false; clearTimeout(timer); clearTimeout(settle); moves.destroy(); board.destroy(); anEngine?.destroy(); playEngine?.destroy(); };
}
