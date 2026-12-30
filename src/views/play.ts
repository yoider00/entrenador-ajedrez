// Jugar: partidas completas contra un bot que juega como una persona de un Elo dado.
import { Chess } from 'chess.js';
import { openGuided } from './guided';
import { explore, lichessToken } from '../explorer';
import { get, set } from '../store';
import type { Mount, Nav } from '../main';
import { h, confirmBox } from '../ui';
import { Board, uciToMove, type Key } from '../board';
import { Engine } from '../engine';
import { createMovesPanel, positionAt } from '../movelist';
import { figurine, escapeHtml } from '../notation';
import { db } from '../db';
import { loadOpenings, type Family } from '../openings/data';
import { botMove, winProb, ELO_KEY, savedElo, type BookFn } from '../bot';
import { logActivity } from '../history';

type Side = 'white' | 'black';
type Result = '1-0' | '0-1' | '1/2-1/2';
interface SavedGame { t: number; pgn: string; result: Result; elo: number; side: Side; why: string; takebacks: number; opening?: string }

const GAMES_KEY = 'bot-games';
const CLOCKS: { id: string; es: string; base: number; inc: number }[] = [
  { id: 'none', es: 'Sin reloj', base: 0, inc: 0 },
  { id: '5+3', es: '5 + 3', base: 300, inc: 3 },
  { id: '10+0', es: '10 min', base: 600, inc: 0 },
  { id: '15+10', es: '15 + 10', base: 900, inc: 10 },
];
const LEVEL_TEXT: [number, string][] = [
  [800, 'Principiante: deja piezas colgando a menudo y no ve las amenazas.'],
  [1100, 'Empieza a jugar: conoce las reglas básicas, pero se le escapan tácticas sencillas.'],
  [1400, 'Jugador de club: desarrolla bien, aunque falla en tácticas de dos o tres jugadas.'],
  [1700, 'Club fuerte: castiga los errores claros y casi no regala material.'],
  [2000, 'Experto: entiende los planes; para ganarle hace falta jugar bien de verdad.'],
  [2300, 'Maestro: muy sólido y preciso; pocos errores en toda la partida.'],
  [9999, 'Muy fuerte: juega casi como un motor.'],
];
const levelText = (elo: number) => LEVEL_TEXT.find(([e]) => elo < e)![1];
const sideEs = (s: Side) => (s === 'white' ? 'blancas' : 'negras');
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const fmtClock = (s: number) => { s = Math.max(0, s); const m = Math.floor(s / 60); const r = s - m * 60; return s < 20 ? `${m}:${r.toFixed(1).padStart(4, '0')}` : `${m}:${String(Math.floor(r)).padStart(2, '0')}`; };

/** Árbol de teoría a partir de las líneas del catálogo (opcionalmente solo de una apertura). */
function makeBook(fams: Family[], only?: string): (sans: string[]) => [string, number][] {
  const lines = (only ? fams.filter((f) => f.key === only) : fams).flatMap((f) => f.lines.map((l) => l.sans));
  return (sans) => {
    const next = new Map<string, number>();
    for (const l of lines) {
      if (l.length <= sans.length) continue;
      let ok = true;
      for (let i = 0; i < sans.length; i++) if (l[i] !== sans[i]) { ok = false; break; }
      if (ok) next.set(l[sans.length], (next.get(l[sans.length]) ?? 0) + 1);
    }
    return [...next].map(([s, n]) => [s, Math.sqrt(n)] as [string, number]);
  };
}

export const mountPlay: Mount = (el, nav) => {
  let stop: (() => void) | undefined;
  const setup = async () => { stop?.(); stop = undefined; await renderSetup(el, nav, (opts) => { stop = runGame(el, nav, opts, setup); }); };
  setup();
  return () => stop?.();
};

interface GameOpts { elo: number; side: Side; clock: typeof CLOCKS[number]; family?: Family; fams: Family[] }

// ───────────────────────── Preparación ─────────────────────────

async function renderSetup(el: HTMLElement, nav: Nav, start: (o: GameOpts) => void) {
  const fams = await loadOpenings().catch(() => [] as Family[]);
  const ps = await db.puzzleState();
  let elo = savedElo(Math.round(Math.max(600, Math.min(2400, ps.rating - 150)) / 50) * 50);
  let sideChoice: Side | 'random' = (localStorage.getItem('bot.side') as Side | 'random') || 'random';
  let clockId = localStorage.getItem('bot.clock') || 'none';
  let famKey = '';
  const games: SavedGame[] = (await get(GAMES_KEY)) ?? [];

  const eloOut = h('b.pl-elo');
  const eloText = h('p.small.muted.pl-elo-text');
  const slider = h('input', { type: 'range', min: '600', max: '2600', step: '50', value: String(elo), 'aria-label': 'Elo del rival',
    oninput: (e: Event) => { elo = Number((e.target as HTMLInputElement).value); showElo(); } }) as HTMLInputElement;
  const showElo = () => { eloOut.textContent = String(elo); eloText.textContent = levelText(elo); };
  const chips = h('div.pl-opts');
  const renderChips = () => {
    const chip = (label: string, on: boolean, fn: () => void) => h('button.chip', { 'aria-pressed': String(on), onclick: () => { fn(); renderChips(); } }, label);
    chips.replaceChildren(
      h('div.pl-row', {}, h('span.small.muted', {}, 'Tus piezas'),
        h('div.chips', {}, ...(['white', 'black', 'random'] as const).map((s) => chip(s === 'random' ? 'Al azar' : s === 'white' ? 'Blancas' : 'Negras', sideChoice === s, () => { sideChoice = s; localStorage.setItem('bot.side', s); })))),
      h('div.pl-row', {}, h('span.small.muted', {}, 'Reloj'),
        h('div.chips', {}, ...CLOCKS.map((c) => chip(c.es, clockId === c.id, () => { clockId = c.id; localStorage.setItem('bot.clock', c.id); })))));
  };
  const famSel = h('select', { 'aria-label': 'Apertura', onchange: (e: Event) => { famKey = (e.target as HTMLSelectElement).value; } },
    h('option', { value: '' }, 'Libre: el bot juega lo que quiera'),
    ...fams.slice().sort((a, b) => a.es.localeCompare(b.es)).map((f) => h('option', { value: f.key }, f.es))) as HTMLSelectElement;

  const go = () => {
    localStorage.setItem(ELO_KEY, String(elo));
    const side: Side = sideChoice === 'random' ? (Math.random() < 0.5 ? 'white' : 'black') : sideChoice;
    start({ elo, side, clock: CLOCKS.find((c) => c.id === clockId)!, family: fams.find((f) => f.key === famKey), fams });
  };

  const score = (g: SavedGame) => (g.result === '1/2-1/2' ? 0.5 : (g.result === '1-0') === (g.side === 'white') ? 1 : 0);
  const recent = games.slice(-30);
  const pts = recent.reduce((s, g) => s + score(g), 0);
  // Rendimiento aproximado: Elo medio de los rivales ± 400·(G−P)/N (fórmula de rendimiento lineal).
  const perf = recent.length >= 3 ? Math.round(recent.reduce((s, g) => s + g.elo, 0) / recent.length + 400 * (2 * pts - recent.length) / recent.length) : null;

  el.replaceChildren(h('section.shelf.pl-view', {},
    h('header.shelf-head', {}, h('div', {}, h('h1', {}, 'Jugar'),
      h('p', {}, 'Partidas completas contra un rival que juega como una persona de tu nivel: conoce algo de teoría, prefiere lo natural, a veces se equivoca y se cansa de defender. Al terminar puedes revisar la partida con el motor.'))),
    h('div.pl-setup', {},
      h('div.pl-card', {},
        h('div.pl-row', {}, h('span.small.muted', {}, 'Elo del rival'), eloOut), slider, eloText,
        chips,
        h('div.pl-row', {}, h('span.small.muted', {}, 'Apertura'), famSel),
        h('p.small.muted', {}, 'Si eliges una apertura, el bot la jugará mientras pueda, para que practiques el medio juego que sale de ella.'),
        h('div.c-actions', {}, h('button.primary.big', { onclick: go }, 'Empezar la partida'))),
      h('div.pl-card', {},
        h('h3', {}, 'Tus partidas'),
        perf !== null ? h('p.pl-perf', {}, h('b', {}, String(perf)), h('span.small.muted', {}, ` rendimiento estimado en tus últimas ${recent.length} partidas (${pts} de ${recent.length} puntos)`)) : h('p.small.muted', {}, 'Juega unas cuantas partidas y aquí verás tu rendimiento estimado.'),
        games.length ? h('div.pl-games', {}, ...games.slice().reverse().slice(0, 15).map((g) => {
          const s = score(g);
          return h('button.pl-game', { onclick: () => nav.go('analysis', { pgn: g.pgn, rail: 'play' }) },
            h('span.pl-res', { class: s === 1 ? 'win' : s === 0 ? 'loss' : 'draw' }, s === 1 ? 'Ganada' : s === 0 ? 'Perdida' : 'Tablas'),
            h('span', {}, `Contra ${g.elo} · con ${sideEs(g.side)}${g.opening ? ` · ${g.opening}` : ''}`),
            h('span.small.muted', {}, `${g.why} · ${new Date(g.t).toLocaleDateString()}`));
        })) : ''))));
  renderChips(); showElo();
}

// ───────────────────────── Partida ─────────────────────────

function runGame(el: HTMLElement, nav: Nav, o: GameOpts, back: () => void): () => void {
  const chess = new Chess();
  const book = makeBook(o.fams, o.family?.key);
  const bookAny = makeBook(o.fams);
  // Con una apertura elegida, el bot la sigue aunque su Elo sea bajo (luego vuelve a su teoría normal).
  // Sin apertura elegida y con clave de Lichess, el bot juega lo que juegan de verdad los humanos de su Elo.
  const botBook: BookFn = async (sans) => {
    const a = o.family ? book(sans) : [];
    if (a.length) return a;
    if (lichessToken()) {
      try {
        const c = new Chess(); for (const s of sans) c.move(s);
        const r = await explore(c.fen(), 'lichess', o.elo);
        const real = r.moves.filter((m) => m.games >= Math.max(20, r.total * 0.02)).map((m) => [m.san, m.games] as [string, number]);
        if (real.length) return real;
      } catch { /* sin conexión: su teoría de siempre */ }
    }
    return bookAny(sans);
  };
  const engine = new Engine();
  let alive = true, over = false, thinking = false, view: number | null = null, takebacks = 0, token = 0;
  const clock = { white: o.clock.base, black: o.clock.base };
  let tick = 0, lastTs = 0;
  const hasClock = o.clock.base > 0;
  const botSide: Side = o.side === 'white' ? 'black' : 'white';

  const boardEl = h('div.board');
  const board = new Board(boardEl, chess, { orientation: o.side, userColor: 'none', onMove: (f, t) => onUserMove(f, t) });
  const moves = createMovesPanel({ onView: (p) => { view = p; showView(); }, onLive: () => { view = null; showView(); } });
  const status = h('div.status');
  const clockEl = (s: Side) => h('div.pl-clock', { 'data-side': s });
  const clocks = { white: clockEl('white'), black: clockEl('black') };
  const actions = h('div.c-actions');
  const setStatus = (kind: string, title: string, text = '') => { status.className = `status ${kind}`; status.replaceChildren(h('strong', { html: title }), text ? h('span', { html: text }) : ''); };
  const playerRow = (who: string, sub: string, s: Side) => h('div.pl-player', {}, h('span.pl-dot', { class: s }), h('div', {}, h('b', {}, who), h('span.small.muted', {}, sub)), hasClock ? clocks[s] : '');

  el.replaceChildren(h('div.trainer.pl-view', {},
    h('div.board-col', {}, boardEl),
    h('div.side', {},
      h('div.op-head', {}, h('button.ghost.back', { onclick: async () => { if (over || !chess.history().length || await confirmBox('¿Abandonar esta partida? Contará como perdida.', 'Abandonar')) { if (!over && chess.history().length) await finish(o.side === 'white' ? '0-1' : '1-0', 'Abandono'); back(); } } }, '‹ Jugar'),
        h('h2', {}, `Contra un rival de ${o.elo}`)),
      playerRow(`Rival de ${o.elo}`, levelText(o.elo).split(':')[0] + (o.family ? ` · ${o.family.es}` : ''), botSide),
      status, moves.el,
      playerRow('Tú', `Con ${sideEs(o.side)}`, o.side),
      actions)));

  // En el móvil la pantalla anterior pudo quedar desplazada: la partida empieza desde arriba.
  if (__MOBILE__) el.scrollTop = 0;

  const renderClocks = () => {
    if (!hasClock) return;
    for (const s of ['white', 'black'] as const) {
      clocks[s].textContent = fmtClock(clock[s]);
      clocks[s].classList.toggle('run', !over && (chess.turn() === 'w') === (s === 'white'));
      clocks[s].classList.toggle('low', clock[s] < 30);
    }
  };
  const renderMoves = () => moves.update({ moves: chess.history().map((san) => ({ san })), startFen: new Chess().fen(), played: chess.history().length, view });
  const renderActions = () => {
    actions.replaceChildren(...(over
      ? [chess.history().length >= 10 ? h('button.primary', { onclick: guided }, 'Revisión guiada') : '',
         h(chess.history().length >= 10 ? 'button' : 'button.primary', { onclick: () => nav.go('analysis', { pgn: pgn(), rail: 'play' }) }, 'Ver en Analizar'),
         h('button', { onclick: back }, 'Otra partida')]
      : [!hasClock ? h('button', { onclick: takeback, disabled: thinking || chess.history().length < 2 }, 'Deshacer') : '',
         h('button', { onclick: offerDraw, disabled: thinking || chess.history().length < 20 }, 'Ofrecer tablas'),
         h('button.ghost', { onclick: async () => { if (await confirmBox('¿Te rindes?', 'Rendirse')) finish(o.side === 'white' ? '0-1' : '1-0', 'Abandono'); } }, 'Rendirse')]));
  };
  const showView = () => {
    if (view === null) { board.sync(); board.setUserColor(!over && !thinking && myTurn() ? o.side : 'none'); }
    else { board.setUserColor('none'); board.api.set({ fen: positionAt(new Chess().fen(), chess.history().map((san) => ({ san })), view), lastMove: undefined }); }
    renderMoves();
  };
  const myTurn = () => (chess.turn() === 'w') === (o.side === 'white');

  const pgn = () => {
    const c = new Chess();
    const date = new Date();
    const headers: Record<string, string> = {
      Event: 'Partida contra el bot', Date: `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}`,
      White: o.side === 'white' ? 'Tú' : `Bot ${o.elo}`, Black: o.side === 'black' ? 'Tú' : `Bot ${o.elo}`,
      Result: result ?? '*',
    };
    for (const [k, v] of Object.entries(headers)) (c as any).setHeader ? (c as any).setHeader(k, v) : (c as any).header(k, v);
    for (const s of chess.history()) c.move(s);
    return c.pgn();
  };
  let result: Result | null = null;
  let savedAt = 0;
  /** Revisión guiada de esta partida: tus momentos clave, primero preguntando. */
  const guided = () => {
    const score = result === '1/2-1/2' ? 0.5 : (result === '1-0') === (o.side === 'white') ? 1 : 0;
    openGuided(nav, { id: `bot:${savedAt}`, source: 'bot', me: o.side, sans: chess.history(), score, date: savedAt, label: `Contra el bot de ${o.elo}`, pgn: pgn() }, { view: 'play' });
  };

  const finish = async (r: Result, why: string) => {
    if (over) return;
    over = true; result = r; token++;
    clearInterval(tick);
    const s = r === '1/2-1/2' ? 0.5 : (r === '1-0') === (o.side === 'white') ? 1 : 0;
    setStatus(s === 1 ? 'ok' : s === 0.5 ? 'hint' : 'bad', s === 1 ? '¡Has ganado!' : s === 0.5 ? 'Tablas' : 'Has perdido',
      `${escapeHtml(why)}. ${chess.history().length ? `La partida duró ${Math.ceil(chess.history().length / 2)} jugadas.` : ''}${takebacks ? ` Deshiciste ${takebacks} ${takebacks === 1 ? 'vez' : 'veces'}.` : ''} Haz la revisión guiada para encontrar dónde se decidió.`);
    board.setUserColor('none');
    renderClocks(); renderActions();
    if (chess.history().length >= 2) {
      const games: SavedGame[] = (await get(GAMES_KEY)) ?? [];
      savedAt = Date.now();
      games.push({ t: savedAt, pgn: pgn(), result: r, elo: o.elo, side: o.side, why, takebacks, opening: o.family?.es });
      await set(GAMES_KEY, games.slice(-200));
      logActivity({ kind: 'practice', ok: s === 1 });
    }
  };
  const checkEnd = () => {
    if (!chess.isGameOver()) return false;
    if (chess.isCheckmate()) finish(chess.turn() === 'w' ? '0-1' : '1-0', 'Jaque mate');
    else finish('1/2-1/2', chess.isStalemate() ? 'Rey ahogado' : chess.isThreefoldRepetition() ? 'Triple repetición' : chess.isInsufficientMaterial() ? 'Material insuficiente' : 'Regla de las 50 jugadas');
    return true;
  };

  const startClock = () => {
    if (!hasClock) return;
    lastTs = performance.now();
    clearInterval(tick);
    tick = window.setInterval(() => {
      if (over) return;
      const now = performance.now();
      const s: Side = chess.turn() === 'w' ? 'white' : 'black';
      clock[s] -= (now - lastTs) / 1000; lastTs = now;
      if (clock[s] <= 0) {
        clock[s] = 0;
        const other: Side = s === 'white' ? 'black' : 'white';
        // Sin material para dar mate, la caída de bandera es tablas.
        const c = new Chess(chess.fen());
        const canMate = c.board().flat().some((p) => p && p.color === (other === 'white' ? 'w' : 'b') && p.type !== 'k');
        finish(canMate ? (s === 'white' ? '0-1' : '1-0') : '1/2-1/2', s === o.side ? 'Se te acabó el tiempo' : 'Al rival se le acabó el tiempo');
      }
      renderClocks();
    }, 100);
  };
  const addInc = (s: Side) => { if (hasClock) clock[s] += o.clock.inc; };

  const onUserMove = async (from: Key, to: Key) => {
    if (over || thinking || !myTurn() || view !== null) return;
    const mv = await board.tryUserMove(from, to);
    if (!mv) { board.sync(); return; }
    // Mientras se elegía la pieza pudo acabarse el tiempo.
    if (over) { chess.undo(); board.sync(); return; }
    addInc(o.side);
    board.sync(); renderMoves(); renderClocks();
    if (checkEnd()) return;
    botTurn();
  };

  const botTurn = async () => {
    const my = ++token;
    thinking = true; board.setUserColor('none'); renderActions();
    setStatus('', 'El rival piensa…');
    try {
      const t0 = performance.now();
      const ch = await botMove(engine, chess, o.elo, botBook);
      if (!alive || my !== token || over) return;
      let wait = ch.think;
      if (hasClock) wait = Math.min(wait, Math.max(200, clock[botSide] * 1000 / 40));
      await pause(Math.max(0, wait - (performance.now() - t0)));
      if (!alive || my !== token || over) return;
      const mv = chess.move(uciToMove(ch.uci));
      addInc(botSide);
      thinking = false;
      board.sync(); renderMoves(); renderClocks();
      if (checkEnd()) return;
      if (await maybeResign()) return;
      setStatus(chess.isCheck() ? 'bad' : 'hint', `${chess.history().length % 2 === 1 ? `${Math.ceil(chess.history().length / 2)}.` : `${chess.history().length / 2}…`}${figurine(escapeHtml(mv.san))}`,
        chess.isCheck() ? '¡Jaque! Te toca.' : ch.kind === 'book' ? 'Jugada de teoría. Te toca.' : 'Te toca.');
      board.setUserColor(o.side); renderActions();
    } catch (e) {
      thinking = false;
      if (alive) { setStatus('bad', 'El rival no pudo pensar', String(e)); renderActions(); }
    }
  };

  /** Valoración rápida para el bando del bot (0–1). */
  const botWin = async () => {
    const r = await engine.analyse(chess.fen(), { depth: 10 });
    const l = r.lines[0];
    if (!l) return 0.5;
    return winProb(l, botSide === 'white');
  };
  const maybeResign = async () => {
    if (chess.history().length < 30) return false;
    const w = await botWin();
    if (!alive || over) return true;
    // Se rinde con una posición claramente perdida; los rivales flojos aguantan más (como las personas).
    const limit = o.elo < 1200 ? 0.01 : o.elo < 1800 ? 0.03 : 0.06;
    if (w < limit && myTurn()) { finish(botSide === 'white' ? '0-1' : '1-0', 'El rival se ha rendido'); return true; }
    return false;
  };
  const offerDraw = async () => {
    if (over || thinking) return;
    thinking = true; renderActions();
    setStatus('', 'El rival se lo piensa…');
    const w = await botWin();
    thinking = false;
    if (!alive || over) return;
    const accept = (w > 0.35 && w < 0.6 && chess.history().length >= 40) || w < 0.25;
    if (accept) finish('1/2-1/2', 'Tablas de mutuo acuerdo');
    else { setStatus('hint', 'El rival rechaza las tablas', w >= 0.6 ? 'Cree que va mejor y quiere seguir jugando.' : 'Todavía quiere jugar.'); board.setUserColor(o.side); renderActions(); }
  };
  const takeback = () => {
    if (over || thinking || hasClock) return;
    // Deshace tu última jugada (y la respuesta del bot si ya la hizo).
    if (!myTurn()) return;
    if (chess.history().length < 2) return;
    chess.undo(); chess.undo();
    takebacks++;
    view = null;
    board.sync(); board.setUserColor(o.side); renderMoves(); renderActions();
    setStatus('hint', 'Jugada deshecha', 'Piénsalo otra vez. Las veces que deshagas quedan apuntadas en la partida.');
  };

  renderMoves(); renderClocks(); renderActions();
  if (o.side === 'white') { setStatus('', `Juegas con blancas contra un rival de ${o.elo}`, 'Te toca empezar.'); board.setUserColor('white'); }
  else { setStatus('', `Juegas con negras contra un rival de ${o.elo}`, ''); botTurn(); }
  startClock();
  return () => { alive = false; token++; clearInterval(tick); moves.destroy(); engine.destroy(); board.destroy(); };
}
