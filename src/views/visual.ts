// Visualización: coordenadas, seguir líneas de memoria, táctica sin ver las piezas y partidas a ciegas.
import { Chess, type Move } from 'chess.js';
import { Chessground } from 'chessground';
import type { Mount, Nav } from '../main';
import { h } from '../ui';
import { Board, uciToMove, type Key } from '../board';
import { Engine } from '../engine';
import { botMove } from '../bot';
import { figurine, escapeHtml } from '../notation';
import { db, type Puzzle } from '../db';
import { loadOpenings } from '../openings/data';
import { LESSONS } from '../openings/theory';
import { MODELS } from '../openings/models';
import { logActivity } from '../history';

type Mode = 'coords' | 'line' | 'memory' | 'blind';
type Side = 'white' | 'black';

interface Records { coords: number; colors: number; line: number; memory: number; memoryTried: number; blind: number; blindWon: number }
const REC_KEY = 'visual.records';
const loadRec = (): Records => ({ coords: 0, colors: 0, line: 0, memory: 0, memoryTried: 0, blind: 0, blindWon: 0, ...JSON.parse(localStorage.getItem(REC_KEY) ?? '{}') });
const updateRec = (fn: (r: Records) => void) => { const r = loadRec(); fn(r); localStorage.setItem(REC_KEY, JSON.stringify(r)); return r; };

const FILES = 'abcdefgh';
const rand = (n: number) => Math.floor(Math.random() * n);
const randSq = () => FILES[rand(8)] + (rand(8) + 1);
const isLight = (sq: string) => (FILES.indexOf(sq[0]) + Number(sq[1])) % 2 === 0;
const PIECE_ES: Record<string, string> = { p: 'peón', n: 'caballo', b: 'alfil', r: 'torre', q: 'dama', k: 'rey' };
const sideEs = (s: Side) => (s === 'white' ? 'blancas' : 'negras');
const num = (ply: number, first: boolean) => (ply % 2 === 0 ? `${ply / 2 + 1}.` : first ? `${(ply + 1) / 2}…` : '');
const lineHtml = (sans: string[], from = 0) => sans.map((s, i) => `<span class="vz-mv">${num(from + i, i === 0)}${figurine(escapeHtml(s))}</span>`).join(' ');
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Interpreta una jugada escrita, en notación inglesa o española (C, A, T, D, R). */
function parseTyped(chess: Chess, text: string): Move | null {
  const t = text.trim().replace(/0/g, 'O').replace(/[!?+#]/g, '');
  if (!t) return null;
  const tries = [t, t.replace(/^([CATDR])/, (m) => ({ C: 'N', A: 'B', T: 'R', D: 'Q', R: 'K' } as Record<string, string>)[m]).replace(/=([CATD])/, (_, m) => '=' + ({ C: 'N', A: 'B', T: 'R', D: 'Q' } as Record<string, string>)[m])];
  for (const s of tries) { try { return chess.move(s); } catch { /* siguiente */ } }
  if (/^[a-h][1-8][a-h][1-8][qrbn]?$/i.test(t)) { try { return chess.move(uciToMove(t.toLowerCase())); } catch { /* */ } }
  return null;
}

export const mountVisual: Mount = (el, nav, params) => {
  let stop: (() => void) | undefined;
  const open = (m?: Mode) => {
    stop?.(); stop = undefined;
    if (!m) { renderIndex(el, open); return; }
    stop = ({ coords: coordsMode, line: lineMode, memory: memoryMode, blind: blindMode } as const)[m](el, () => open(), nav);
  };
  open(params.mode);
  return () => stop?.();
};

// ───────────────────────── Inicio ─────────────────────────

function renderIndex(el: HTMLElement, open: (m: Mode) => void) {
  const r = loadRec();
  const card = (m: Mode, title: string, text: string, rec: string) => h('button.vz-card', { onclick: () => open(m) },
    h('b', {}, title), h('span', {}, text), h('span.small.vz-rec', {}, rec));
  el.replaceChildren(h('section.shelf.vz-view', {},
    h('header.shelf-head', {}, h('div', {}, h('h1', {}, 'Visualizar'),
      h('p', {}, 'Los jugadores fuertes calculan sin mover las piezas. Aquí entrenas esa capacidad paso a paso: primero conocer el tablero de memoria, luego seguir jugadas en la cabeza y al final jugar sin ver las piezas.'))),
    h('div.vz-cards', {},
      card('coords', 'Coordenadas', 'Encuentra la casilla que se pide, o di si es clara u oscura, contra el reloj.', `Récord: ${r.coords} casillas · ${r.colors} colores`),
      card('line', 'Sigue la línea', 'Lee unas jugadas sin moverlas y di dónde ha quedado una pieza. Cada acierto alarga la línea.', r.line ? `Récord: líneas de ${r.line} jugadas` : 'Aún sin récord'),
      card('memory', 'Táctica de memoria', 'Mira la posición unos segundos; después las piezas desaparecen y tienes que resolver el problema a ciegas.', `${r.memory} resueltos sin mirar de ${r.memoryTried}`),
      card('blind', 'Partida a ciegas', (__MOBILE__ ? 'Juega contra la app' : 'Juega contra el ordenador') + ' sin ver las piezas, o viendo solo las tuyas. Puedes echar un vistazo, pero cuenta.', `${r.blind} partidas · ${r.blindWon} ganadas`))));
}

/** Pantalla común de un modo: tablero a la izquierda y panel a la derecha. */
function shell(el: HTMLElement, title: string, back: () => void, boardEl: HTMLElement, ...side: (HTMLElement | string)[]) {
  el.replaceChildren(h('div.trainer.vz-view', {},
    h('div.board-col', {}, boardEl),
    h('div.side', {},
      h('div.op-head', {}, h('button.ghost.back', { onclick: back }, '‹ Visualizar'), h('h2', {}, title)),
      ...side)));
}

// ───────────────────────── Coordenadas ─────────────────────────

function coordsMode(el: HTMLElement, back: () => void): () => void {
  let kind: 'find' | 'color' = 'find';
  let orient: Side = 'white';
  let showCoords = false;
  let running = false, score = 0, misses = 0, target = '', left = 30, timer = 0, flash = 0;
  const boardEl = h('div.board.vz-empty');
  const cg = Chessground(boardEl, {
    fen: '8/8/8/8/8/8/8/8', coordinates: false, orientation: orient, animation: { enabled: false },
    movable: { color: undefined }, draggable: { enabled: false }, drawable: { enabled: false, visible: true },
    events: { select: (k) => onSquare(k) },
  });
  const prompt = h('div.vz-target', {}, '—');
  const info = h('p.small.muted.vz-info');
  const clock = h('div.vz-clock', {}, '30');
  const opts = h('div.vz-opts');
  const actions = h('div.c-actions');
  const answerBtns = h('div.vz-answers', { hidden: true },
    h('button', { onclick: () => answerColor(true) }, 'Clara'),
    h('button', { onclick: () => answerColor(false) }, 'Oscura'));

  const mark = (sq: string, ok: boolean) => {
    cg.setAutoShapes([{ orig: sq as Key, brush: ok ? 'green' : 'red' }]);
    clearTimeout(flash); flash = window.setTimeout(() => cg.setAutoShapes([]), 350);
  };
  const nextTarget = () => { let t = randSq(); while (t === target) t = randSq(); target = t; prompt.textContent = t; };
  const hit = (ok: boolean) => { if (ok) score++; else misses++; info.textContent = `${score} aciertos · ${misses} fallos`; nextTarget(); };
  const onSquare = (k: string) => {
    cg.selectSquare(null);
    if (!running || kind !== 'find') return;
    mark(k, k === target);
    hit(k === target);
  };
  const answerColor = (light: boolean) => { if (running && kind === 'color') { mark(target, isLight(target) === light); hit(isLight(target) === light); } };
  const onKey = (e: KeyboardEvent) => {
    if (!running || kind !== 'color') return;
    if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'c') answerColor(true);
    if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'o') answerColor(false);
  };
  document.addEventListener('keydown', onKey);

  const finish = () => {
    running = false; clearInterval(timer);
    const field = kind === 'find' ? 'coords' : 'colors';
    const before = loadRec()[field];
    const r = updateRec((x) => { x[field] = Math.max(x[field], score); });
    prompt.textContent = score > before ? '¡Récord!' : 'Fin';
    info.textContent = `${score} aciertos y ${misses} fallos en 30 segundos. Tu récord: ${r[field]}.`;
    logActivity({ kind: 'practice', ok: misses === 0 && score > 0 });
    render();
  };
  const start = () => {
    running = true; score = 0; misses = 0; left = 30; clock.textContent = '30';
    info.textContent = kind === 'find' ? 'Pulsa la casilla que se pide.' : __MOBILE__ ? 'Pulsa Clara u Oscura.' : 'Pulsa Clara u Oscura (o las flechas ← →).';
    nextTarget(); render();
    clearInterval(timer);
    timer = window.setInterval(() => { left--; clock.textContent = String(left); if (left <= 0) finish(); }, 1000);
  };
  const chip = (label: string, on: boolean, fn: () => void) => h('button.chip', { 'aria-pressed': String(on), disabled: running, onclick: () => { fn(); render(); } }, label);
  const render = () => {
    cg.set({ orientation: orient, coordinates: showCoords });
    answerBtns.hidden = !(running && kind === 'color');
    opts.replaceChildren(
      h('div.chips', {}, chip('Buscar la casilla', kind === 'find', () => { kind = 'find'; }), chip('Clara u oscura', kind === 'color', () => { kind = 'color'; })),
      h('div.chips', {}, chip('Desde blancas', orient === 'white', () => { orient = 'white'; }), chip('Desde negras', orient === 'black', () => { orient = 'black'; }),
        chip('Con coordenadas', showCoords, () => { showCoords = !showCoords; })));
    actions.replaceChildren(running ? h('button.ghost', { onclick: finish }, 'Terminar') : h('button.primary', { onclick: start }, 'Empezar (30 s)'));
  };
  shell(el, 'Coordenadas', back, boardEl,
    h('p.small.muted', {}, 'Conocer cada casilla sin pensar es la base para calcular a ciegas. Intenta superar tu récord sin coordenadas y también desde el lado de las negras.'),
    opts, h('div.vz-stage', {}, prompt, clock), answerBtns, info, actions);
  render();
  return () => { clearInterval(timer); clearTimeout(flash); document.removeEventListener('keydown', onKey); cg.destroy(); };
}

// ───────────────────────── Sigue la línea ─────────────────────────

/** Recorre las jugadas y dice en qué casilla acaba cada pieza que se movió (clave: casilla de origen). */
function trackPieces(sans: string[]) {
  const c = new Chess();
  const at = new Map<string, string>(); // casilla actual → casilla de origen
  const move = (from: string, to: string) => { const o = at.get(from) ?? from; at.delete(from); at.set(to, o); };
  for (const s of sans) {
    const m = c.move(s);
    if (m.captured) at.delete(m.to);
    if (m.flags.includes('e')) at.delete(m.to[0] + m.from[1]);
    move(m.from, m.to);
    if (m.flags.includes('k')) move(m.color === 'w' ? 'h1' : 'h8', m.color === 'w' ? 'f1' : 'f8');
    if (m.flags.includes('q')) move(m.color === 'w' ? 'a1' : 'a8', m.color === 'w' ? 'd1' : 'd8');
  }
  const moved = [...at].filter(([cur, o]) => o !== cur).map(([cur, origin]) => ({ cur, origin, piece: c.get(cur as any)! }));
  return { chess: c, moved };
}

function lineMode(el: HTMLElement, back: () => void): () => void {
  let level = Math.max(2, Number(localStorage.getItem('visual.lineLevel') ?? 4));
  let oneByOne = localStorage.getItem('visual.oneByOne') === '1';
  let streak = 0, phase: 'idle' | 'reading' | 'asking' | 'answered' = 'idle', alive = true, token = 0;
  let pool: string[][] = [];
  let q: { sans: string[]; cur: string; origin: string; piece: { type: string; color: string }; fen: string } | null = null;
  const boardEl = h('div.board');
  const cg = Chessground(boardEl, {
    fen: new Chess().fen(), animation: { enabled: true, duration: 200 }, movable: { color: undefined }, draggable: { enabled: false },
    drawable: { enabled: false, visible: true }, events: { select: (k) => onSquare(k) },
  });
  const moves = h('div.vz-line');
  const question = h('p.vz-question');
  const info = h('p.small.vz-info');
  const opts = h('div.vz-opts');
  const actions = h('div.c-actions');

  const render = () => {
    opts.replaceChildren(
      h('div.chips', {},
        h('button.chip', { 'aria-pressed': String(!oneByOne), disabled: phase === 'reading', onclick: () => { oneByOne = false; localStorage.setItem('visual.oneByOne', '0'); render(); } }, 'Todas las jugadas a la vez'),
        h('button.chip', { 'aria-pressed': String(oneByOne), disabled: phase === 'reading', onclick: () => { oneByOne = true; localStorage.setItem('visual.oneByOne', '1'); render(); } }, 'Una a una, y se borran')),
      h('p.small.muted', {}, `Nivel actual: líneas de ${level} jugadas (${Math.ceil(level / 2)} por bando). Dos aciertos seguidos suben un nivel; un fallo lo baja.`));
    actions.replaceChildren(
      phase === 'idle' || phase === 'answered' ? h('button.primary', { onclick: round }, phase === 'idle' ? 'Empezar' : 'Siguiente') : '',
      phase === 'asking' && oneByOne ? h('button.ghost', { onclick: () => { moves.innerHTML = lineHtml(q!.sans); } }, 'Ver las jugadas otra vez') : '');
  };
  const round = async () => {
    if (!pool.length) return;
    const my = ++token;
    const cands = pool.filter((s) => s.length >= level);
    let tries = 0;
    do {
      const src = cands[rand(cands.length)];
      const sans = src.slice(0, level);
      const t = trackPieces(sans);
      if (t.moved.length) {
        const pick = t.moved[rand(t.moved.length)];
        q = { sans, cur: pick.cur, origin: pick.origin, piece: pick.piece, fen: t.chess.fen() };
        break;
      }
    } while (++tries < 50);
    if (!q) return;
    cg.set({ fen: new Chess().fen(), lastMove: undefined });
    cg.setAutoShapes([]);
    info.textContent = '';
    question.textContent = '';
    if (oneByOne) {
      phase = 'reading'; render();
      for (let i = 0; i < q.sans.length; i++) {
        moves.innerHTML = lineHtml([q.sans[i]], i);
        await pause(1400);
        if (!alive || my !== token) return;
      }
      moves.innerHTML = '<span class="muted">Las jugadas ya no se ven: tenlas en la cabeza.</span>';
    } else moves.innerHTML = lineHtml(q.sans);
    phase = 'asking';
    question.innerHTML = `¿En qué casilla está ahora <b>el ${PIECE_ES[q.piece.type]} ${q.piece.color === 'w' ? 'blanco' : 'negro'} que empezó en ${q.origin}</b>? Púlsala en el tablero.`;
    render();
  };
  const onSquare = (k: string) => {
    cg.selectSquare(null);
    if (phase !== 'asking' || !q) return;
    const ok = k === q.cur;
    phase = 'answered';
    moves.innerHTML = lineHtml(q.sans);
    cg.set({ fen: q.fen });
    cg.setAutoShapes([{ orig: q.cur as Key, brush: 'green' }, ...(ok ? [] : [{ orig: k as Key, brush: 'red' }])]);
    if (ok) { streak++; if (streak >= 2) { level = Math.min(24, level + 1); streak = 0; } }
    else { streak = 0; level = Math.max(2, level - 1); }
    localStorage.setItem('visual.lineLevel', String(level));
    const r = updateRec((x) => { if (ok) x.line = Math.max(x.line, q!.sans.length); });
    info.innerHTML = ok ? `¡Correcto! Está en <b>${q.cur}</b>. Récord: líneas de ${r.line} jugadas.` : `No: está en <b>${q.cur}</b>. El tablero muestra ahora la posición final.`;
    info.className = `small vz-info ${ok ? 'ok' : 'bad'}`;
    logActivity({ kind: 'practice', ok });
    render();
  };
  shell(el, 'Sigue la línea', back, boardEl,
    h('p.small.muted', {}, 'El tablero se queda en la posición inicial. Lee las jugadas, imagínalas y responde dónde ha ido a parar la pieza que se pide. Las líneas salen de la teoría de aperturas y de partidas modelo.'),
    opts, moves, question, info, actions);
  render();
  (async () => {
    const fams = await loadOpenings();
    pool = [...fams.flatMap((f) => f.lines.map((l) => l.sans)), ...LESSONS.map((l) => l.sans), ...MODELS.map((m) => m.sans)].filter((s) => s.length >= 2);
  })();
  return () => { alive = false; token++; cg.destroy(); };
}

// ───────────────────────── Táctica de memoria ─────────────────────────

function memoryMode(el: HTMLElement, back: () => void, nav: Nav): () => void {
  let secs = Number(localStorage.getItem('visual.memSecs') ?? 10);
  let alive = true, timer = 0, peekT = 0, replyT = 0;
  let puzzles: Puzzle[] = [];
  let p: Puzzle | null = null;
  let chess = new Chess();
  let step = 1, mistakes = 0, peeks = 0, phase: 'idle' | 'look' | 'solve' | 'done' = 'idle', side: Side = 'white';
  const boardEl = h('div.board');
  const board = new Board(boardEl, chess, { userColor: 'none', onMove: (o, d) => onMove(o, d) });
  board.api.set({ movable: { showDests: false } });
  const status = h('div.status', { hidden: true });
  const opts = h('div.vz-opts');
  const actions = h('div.c-actions');
  const setStatus = (kind: string, title: string, text = '') => { status.hidden = false; status.className = `status ${kind}`; status.replaceChildren(h('strong', { html: title }), text ? h('span', { html: text }) : ''); };
  const hide = (on: boolean) => boardEl.classList.toggle('vz-hidden', on);

  const render = () => {
    opts.replaceChildren(h('div.chips', {}, h('span.small.muted', {}, 'Tiempo para mirar: '),
      ...[5, 10, 20, 30].map((s) => h('button.chip', { 'aria-pressed': String(secs === s), disabled: phase === 'look' || phase === 'solve', onclick: () => { secs = s; localStorage.setItem('visual.memSecs', String(s)); render(); } }, `${s} s`))));
    actions.replaceChildren(...(phase === 'look' ? [h('button.primary', { onclick: startSolve }, 'Ya la tengo')]
      : phase === 'solve' ? [
          h('button', { onclick: peek }, 'Mirar 2 segundos'),
          h('button.ghost', { onclick: giveUp }, 'Ver la solución')]
      : [h('button.primary', { onclick: next, disabled: !puzzles.length }, phase === 'idle' ? 'Empezar' : 'Otro problema')]));
  };
  const next = () => {
    const pool = puzzles.filter((x) => x.moves.length <= 6 && x.rating <= 1900);
    const list = pool.length ? pool : puzzles;
    p = list[rand(list.length)];
    chess = new Chess(p.fen);
    chess.move(uciToMove(p.moves[0]));
    board.chess = chess;
    side = chess.turn() === 'w' ? 'white' : 'black';
    step = 1; mistakes = 0; peeks = 0; phase = 'look';
    hide(false);
    board.setOrientation(side); board.setUserColor('none'); board.sync();
    let left = secs;
    setStatus('', `Memoriza la posición: ${left} s`, `Juegas con ${sideEs(side)}. Fíjate en todas las piezas, también en las del rival.`);
    clearInterval(timer);
    timer = window.setInterval(() => {
      left--;
      if (left <= 0) { startSolve(); return; }
      setStatus('', `Memoriza la posición: ${left} s`, `Juegas con ${sideEs(side)}. Fíjate en todas las piezas, también en las del rival.`);
    }, 1000);
    render();
  };
  const startSolve = () => {
    clearInterval(timer);
    if (!p) return;
    phase = 'solve'; hide(true);
    board.setUserColor(side);
    const last = chess.history().slice(-1)[0];
    setStatus('hint', 'Las piezas han desaparecido', `Encuentra la mejor jugada con ${sideEs(side)}. La última jugada del rival fue <b>${figurine(escapeHtml(last))}</b>. Mueve las piezas en el tablero aunque no las veas.`);
    render();
  };
  const reveal = () => { hide(false); board.setUserColor('none'); board.sync(); };
  const finish = (solved: boolean) => {
    phase = 'done'; reveal();
    const clean = solved && !mistakes && !peeks;
    const r = updateRec((x) => { x.memoryTried++; if (clean) x.memory++; });
    if (solved) setStatus('ok', clean ? '¡Resuelto sin mirar!' : 'Resuelto', `${mistakes ? `${mistakes} ${mistakes === 1 ? 'fallo' : 'fallos'}. ` : ''}${peeks ? `Miraste ${peeks} ${peeks === 1 ? 'vez' : 'veces'}. ` : ''}Llevas ${r.memory} resueltos sin mirar de ${r.memoryTried}. Problema de ${p!.rating}.`);
    logActivity({ kind: 'puzzle', ok: clean, difficulty: p!.rating, themes: p!.themes });
    render();
  };
  const onMove = async (from: Key, to: Key) => {
    if (phase !== 'solve' || !p) return;
    const want = p.moves[step];
    const mv = await board.tryUserMove(from, to);
    if (!mv) { board.sync(); return; }
    const uci = mv.from + mv.to + (mv.promotion ?? '');
    if (uci !== want && !chess.isCheckmate()) {
      chess.undo(); board.sync(); mistakes++;
      setStatus('bad', `${figurine(mv.san)} no es la solución`, 'Vuelve a imaginar la posición. Puedes mirar 2 segundos si te has perdido.');
      return;
    }
    step++;
    board.sync();
    if (step >= p.moves.length || chess.isCheckmate()) { finish(true); return; }
    board.setUserColor('none');
    setStatus('ok', `${figurine(mv.san)}: correcto`, 'El rival responde…');
    replyT = window.setTimeout(() => {
      if (!alive || phase !== 'solve' || !p) return;
      const r = chess.move(uciToMove(p.moves[step]));
      step++;
      board.setUserColor(side); board.sync();
      setStatus('hint', `El rival juega ${figurine(r.san)}`, 'Sigue sin ver las piezas: ¿cuál es la siguiente jugada?');
    }, 600);
  };
  const peek = () => {
    peeks++; hide(false);
    clearTimeout(peekT); peekT = window.setTimeout(() => { if (phase === 'solve') hide(true); }, 2000);
  };
  const giveUp = () => {
    if (!p) return;
    mistakes++;
    while (step < p.moves.length) { chess.move(uciToMove(p.moves[step])); step++; }
    phase = 'done'; reveal();
    updateRec((x) => { x.memoryTried++; });
    logActivity({ kind: 'puzzle', ok: false, difficulty: p.rating, themes: p.themes });
    setStatus('bad', 'Solución', `La línea era: ${lineHtml(chess.history().slice(-(p.moves.length - 1)), chess.history().length - (p.moves.length - 1))}`);
    render();
  };

  shell(el, 'Táctica de memoria', back, boardEl,
    h('p.small.muted', {}, 'Mira la posición y memorízala. Cuando las piezas desaparezcan, resuelve el problema moviendo en el tablero vacío. Los problemas salen de tu colección de Táctica.'),
    opts, status, actions);
  render();
  db.puzzles().then((list) => {
    if (!alive) return;
    puzzles = list;
    if (!list.length) {
      setStatus('', 'Aún no tienes problemas', 'Descarga primero la colección de problemas de Lichess en Táctica.');
      actions.replaceChildren(h('button.primary', { onclick: () => nav.go('tactics') }, 'Ir a Táctica'));
    } else render();
  });
  return () => { alive = false; clearInterval(timer); clearTimeout(peekT); clearTimeout(replyT); board.destroy(); };
}

// ───────────────────────── Partida a ciegas ─────────────────────────

const LEVELS = [
  { es: 'Elo 800', elo: 800 }, { es: 'Elo 1100', elo: 1100 }, { es: 'Elo 1400', elo: 1400 }, { es: 'Elo 1700', elo: 1700 }, { es: 'Elo 2000', elo: 2000 },
];

function blindMode(el: HTMLElement, back: () => void): () => void {
  let side: Side = (localStorage.getItem('visual.blindSide') as Side) || 'white';
  let level = Number(localStorage.getItem('visual.blindLevel') ?? 1);
  let vis: 'none' | 'mine' = (localStorage.getItem('visual.blindVis') as 'none' | 'mine') || 'none';
  let playing = false, alive = true, peeks = 0, peekT = 0;
  let engine: Engine | null = null;
  const chess = new Chess();
  const boardEl = h('div.board');
  const board = new Board(boardEl, chess, { userColor: 'none', onMove: (o, d) => onMove(o, d) });
  board.api.set({ movable: { showDests: false } });
  const status = h('div.status', { hidden: true });
  const opts = h('div.vz-opts');
  const movesEl = h('p.vz-line.vz-game');
  const input = h('input.vz-input', { type: 'text', placeholder: 'Escribe tu jugada (Cf3, e4, O-O…) y pulsa Intro', 'aria-label': 'Tu jugada', autocomplete: 'off', disabled: true }) as HTMLInputElement;
  const actions = h('div.c-actions');
  const setStatus = (kind: string, title: string, text = '') => { status.hidden = false; status.className = `status ${kind}`; status.replaceChildren(h('strong', { html: title }), text ? h('span', { html: text }) : ''); };
  const applyVis = (show = false) => {
    boardEl.classList.toggle('vz-hidden', playing && !show && vis === 'none');
    boardEl.classList.toggle('vz-hide-black', playing && !show && vis === 'mine' && side === 'white');
    boardEl.classList.toggle('vz-hide-white', playing && !show && vis === 'mine' && side === 'black');
  };
  const renderMoves = () => { movesEl.innerHTML = chess.history().length ? lineHtml(chess.history()) : '<span class="muted">Aún no hay jugadas.</span>'; movesEl.scrollTop = movesEl.scrollHeight; };

  const render = () => {
    const chip = (label: string, on: boolean, fn: () => void) => h('button.chip', { 'aria-pressed': String(on), disabled: playing, onclick: () => { fn(); render(); } }, label);
    opts.replaceChildren(
      h('div.chips', {}, chip('Con blancas', side === 'white', () => { side = 'white'; localStorage.setItem('visual.blindSide', side); }), chip('Con negras', side === 'black', () => { side = 'black'; localStorage.setItem('visual.blindSide', side); })),
      h('div.chips', {}, chip('Sin ninguna pieza', vis === 'none', () => { vis = 'none'; localStorage.setItem('visual.blindVis', vis); }), chip('Viendo solo las mías', vis === 'mine', () => { vis = 'mine'; localStorage.setItem('visual.blindVis', vis); })),
      h('div.chips', {}, ...LEVELS.map((l, i) => chip(l.es, level === i, () => { level = i; localStorage.setItem('visual.blindLevel', String(i)); }))));
    actions.replaceChildren(...(playing
      ? [h('button', { onclick: peek }, 'Mirar 3 segundos'), h('button.ghost', { onclick: () => end('Te has rendido.', 0) }, 'Rendirse')]
      : [h('button.primary', { onclick: start }, chess.history().length ? 'Otra partida' : 'Empezar la partida')]));
    input.disabled = !playing;
  };
  const start = () => {
    chess.reset(); playing = true; peeks = 0;
    board.setOrientation(side); applyVis();
    renderMoves(); render();
    setStatus('', 'Partida a ciegas', `Juegas con ${sideEs(side)} contra un rival de ${LEVELS[level].elo} de Elo. Mueve en el tablero o escribe la jugada. Las jugadas se apuntan ${__MOBILE__ ? 'debajo' : 'a la derecha'}.`);
    if (side === 'white') { board.setUserColor(side); if (!__MOBILE__) input.focus(); } else reply();
  };
  const end = (text: string, score: number) => {
    playing = false; applyVis(); board.setUserColor('none'); board.sync();
    const r = updateRec((x) => { x.blind++; if (score === 1) x.blindWon++; });
    setStatus(score === 1 ? 'ok' : score === 0.5 ? 'hint' : 'bad', score === 1 ? '¡Has ganado!' : score === 0.5 ? 'Tablas' : 'Partida perdida',
      `${text} ${chess.history().length ? (Math.ceil(chess.history().length / 2) === 1 ? '1 jugada' : `${Math.ceil(chess.history().length / 2)} jugadas`) : ''}${peeks ? `, mirando ${peeks} ${peeks === 1 ? 'vez' : 'veces'}` : ', sin mirar ni una vez'}. Llevas ${r.blindWon} ganadas de ${r.blind}.`);
    logActivity({ kind: 'practice', ok: score === 1 && !peeks });
    render();
  };
  const checkEnd = () => {
    if (!chess.isGameOver()) return false;
    const mine = (chess.turn() === 'w') !== (side === 'white');
    if (chess.isCheckmate()) end('Jaque mate.', mine ? 1 : 0);
    else end(chess.isStalemate() ? 'Rey ahogado.' : 'La posición es tablas.', 0.5);
    return true;
  };
  const after = (san: string) => {
    renderMoves(); board.sync();
    if (checkEnd()) return;
    setStatus('', `Jugaste ${figurine(escapeHtml(san))}`, 'El rival piensa…');
    reply();
  };
  const onMove = async (from: Key, to: Key) => {
    if (!playing) return;
    const mv = await board.tryUserMove(from, to);
    if (!mv) { board.sync(); return; }
    after(mv.san);
  };
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || !playing) return;
    if ((chess.turn() === 'w') !== (side === 'white')) return;
    const mv = parseTyped(chess, input.value);
    if (!mv) { setStatus('bad', `«${escapeHtml(input.value)}» no es una jugada legal`, 'Revisa la posición en tu cabeza. Puedes escribir en notación española (C, A, T, D, R) o inglesa.'); return; }
    input.value = '';
    after(mv.san);
  });
  const reply = async () => {
    board.setUserColor('none');
    engine ??= new Engine();
    await pause(250);
    const pick = await botMove(engine, chess, LEVELS[level].elo);
    await pause(Math.min(pick.think, 1500));
    if (!alive || !playing) return;
    const mv = chess.move(uciToMove(pick.uci));
    renderMoves(); board.sync();
    if (checkEnd()) return;
    board.setUserColor(side);
    setStatus('hint', `El rival juega ${num(chess.history().length - 1, true)}${figurine(escapeHtml(mv.san))}`, chess.isCheck() ? '¡Te da jaque!' : 'Te toca.');
    if (!__MOBILE__) input.focus();
  };
  const peek = () => {
    peeks++; applyVis(true);
    clearTimeout(peekT); peekT = window.setTimeout(() => applyVis(), 3000);
  };

  shell(el, 'Partida a ciegas', back, boardEl,
    h('p.small.muted', {}, 'El tablero muestra las casillas y la última jugada, pero no las piezas. Empieza viendo solo las tuyas y, cuando te sientas cómodo, juega sin ninguna.'),
    opts, status, movesEl, input, actions);
  renderMoves(); render();
  return () => { alive = false; clearTimeout(peekT); engine?.destroy(); board.destroy(); };
}
