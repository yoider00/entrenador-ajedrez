// Lo que dicen tus partidas: dónde sales de la teoría, qué errores repites y qué repertorio juegas de verdad.
import { get, set } from '../store';
import { Chess } from 'chess.js';
import { Engine, winChance, type PvLine } from '../engine';
import { bookInfo } from '../openings/data';
import { db, type Card } from '../db';
import { dayStart } from '../history';
import { uciToMove } from '../board';
import type { MyGame, Side } from './games';

/** Hasta qué media jugada se mira la apertura (jugada 12). */
export const OPENING_PLIES = 24;
/** Pérdida (en probabilidad de ganar) desde la que una jugada es un error. */
export const MISTAKE = 10;
const VERSION = 2;
const DEPTH = 11;
const NEW_PER_DAY = 12;
const DAY = 86_400_000;

export interface MoveCheck {
  /** Índice de la media jugada. */
  i: number;
  loss: number;
  /** Mejor jugada en SAN (solo si la tuya perdió algo). */
  best?: string;
}

export interface GameReport {
  v: number;
  /** Medias jugadas seguidas dentro de la teoría. */
  book: number;
  family?: string;
  familyEs?: string;
  lineEs?: string;
  /** Quién salió primero de la teoría. */
  leftBy?: 'me' | 'rival';
  checks: MoveCheck[];
}

/** Error de apertura: dentro de la teoría hace falta perder más (los gambitos se juegan a propósito). */
export const isErr = (r: GameReport, c: MoveCheck) => c.loss >= (c.i < r.book ? 15 : MISTAKE);

type Cached = [cp: number | null, mate: number | null, best: string];

export const fenKey = (fen: string) => fen.split(' ').slice(0, 4).join(' ');

/** Partidas sin analizar o analizadas con una versión anterior. */
export const needsAnalysis = (g: MyGame, rep: Record<string, GameReport>) => rep[g.id]?.v !== VERSION;

/** Informes guardados; `key` separa los de tus partidas de los de cada rival. */
export async function reports(key = 'my-reports'): Promise<Record<string, GameReport>> { return (await get(key)) ?? {}; }

let evalCache: Record<string, Cached> | null = null;
async function cache() { return (evalCache ??= (await get('eval-cache')) ?? {}); }

function lineOf(c: Cached): PvLine { return { multipv: 1, depth: DEPTH, cp: c[0] ?? undefined, mate: c[1] ?? undefined, pv: c[2] ? [c[2]] : [] }; }

/** Evalúa una posición (con caché: las aperturas se repiten mucho entre partidas). */
async function evaluate(engine: Engine, fen: string): Promise<Cached | null> {
  const ec = await cache();
  const k = fenKey(fen);
  if (ec[k]) return ec[k];
  const c = new Chess(fen);
  // Mate: pierde el bando al que le toca mover.
  if (c.isCheckmate()) return (ec[k] = [null, c.turn() === 'w' ? -1 : 1, '']);
  if (c.isDraw() || c.isStalemate()) return (ec[k] = [0, null, '']);
  const r = await engine.analyse(fen, { depth: DEPTH });
  const l = r.lines[0];
  if (!l || !r.bestmove) return null; // búsqueda cancelada
  return (ec[k] = [l.cp ?? null, l.mate ?? null, r.bestmove]);
}

/** Analiza las partidas que faltan. `alive()` falso detiene el trabajo (se retoma después). */
export async function analyzeGames(games: MyGame[], engine: Engine, alive: () => boolean, onStep: (done: number, total: number) => void, key = 'my-reports') {
  const rep = await reports(key);
  const todo = games.filter((g) => needsAnalysis(g, rep));
  let done = games.length - todo.length;
  onStep(done, games.length);
  for (const g of todo) {
    if (!alive()) break;
    const info = await bookInfo(g.sans);
    const meWhite = g.me === 'white';
    const r: GameReport = {
      v: VERSION, book: info.depth, family: info.family?.key, familyEs: info.family?.es, lineEs: info.line?.es, checks: [],
      leftBy: info.depth < g.sans.length ? ((info.depth % 2 === 0) === meWhite ? 'me' : 'rival') : undefined,
    };
    const c = new Chess();
    const fens: string[] = [c.fen()];
    const last = Math.min(g.sans.length, OPENING_PLIES);
    for (let i = 0; i < last; i++) { c.move(g.sans[i]); fens.push(c.fen()); }
    let ok = true;
    // También las jugadas de la teoría: la base incluye trampas en las que un bando cae.
    for (let i = 0; i < last; i++) {
      if ((i % 2 === 0) !== meWhite) continue;
      const before = await evaluate(engine, fens[i]);
      const after = before && await evaluate(engine, fens[i + 1]);
      if (!before || !after || !alive()) { ok = false; break; }
      const loss = Math.max(0, winChance(lineOf(before), meWhite) - winChance(lineOf(after), meWhite));
      const check: MoveCheck = { i, loss: Math.round(loss * 10) / 10 };
      if (loss >= 5 && before[2]) {
        try { check.best = new Chess(fens[i]).move(uciToMove(before[2])).san; } catch { /* jugada rara */ }
      }
      r.checks.push(check);
    }
    if (!ok) break;
    rep[g.id] = r;
    done++;
    if (done % 5 === 0 || done === games.length) { await set(key, rep); await set('eval-cache', await cache()); }
    onStep(done, games.length);
  }
  await set(key, rep);
  await set('eval-cache', await cache());
  return rep;
}

// ───────────────────────── Diagnóstico ─────────────────────────

export interface OpeningStat {
  family: string;
  es: string;
  side: Side;
  games: number;
  points: number;
  mistakes: number;
  /** Partidas en que el rival te sacó de la teoría y fallaste poco después. */
  surprised: number;
  bookSum: number;
}

export interface RepeatedMistake {
  key: string;
  fen: string;
  side: Side;
  /** Jugadas desde el inicio hasta la posición. */
  path: string[];
  played: string;
  best?: string;
  times: number;
  /** Veces que llegaste a esta posición. */
  reached: number;
  lossSum: number;
  family?: string;
  familyEs?: string;
  gameIds: string[];
}

export interface Diagnosis {
  analyzed: number;
  stats: OpeningStat[];
  mistakes: RepeatedMistake[];
  points: number;
  leftMe: number;
  leftRival: number;
  bookAvg: number;
}

export function diagnose(games: MyGame[], rep: Record<string, GameReport>): Diagnosis {
  const stats = new Map<string, OpeningStat>();
  const mist = new Map<string, RepeatedMistake>();
  const reached = new Map<string, number>();
  let analyzed = 0; let points = 0; let leftMe = 0; let leftRival = 0; let bookSum = 0;
  for (const g of games) {
    const r = rep[g.id];
    if (!r) continue;
    analyzed++; points += g.score; bookSum += r.book;
    if (r.leftBy === 'me') leftMe++; else if (r.leftBy === 'rival') leftRival++;
    const fam = r.family ?? '?';
    const sk = `${fam}|${g.me}`;
    const st = stats.get(sk) ?? { family: fam, es: r.familyEs ?? 'Apertura sin nombre', side: g.me, games: 0, points: 0, mistakes: 0, surprised: 0, bookSum: 0 };
    st.games++; st.points += g.score; st.bookSum += r.book;
    const errs = r.checks.filter((c) => isErr(r, c));
    st.mistakes += errs.length;
    if (r.leftBy === 'rival' && errs.some((e) => e.i >= r.book && e.i <= r.book + 6)) st.surprised++;
    stats.set(sk, st);
    const c = new Chess();
    const last = Math.min(g.sans.length, OPENING_PLIES);
    const errAt = new Map(errs.map((e) => [e.i, e]));
    for (let i = 0; i < last; i++) {
      const fen = c.fen();
      if ((i % 2 === 0) === (g.me === 'white')) {
        const k = `${g.me}|${fenKey(fen)}`;
        reached.set(k, (reached.get(k) ?? 0) + 1);
        const e = errAt.get(i);
        if (e) {
          const mk = `${k}|${g.sans[i]}`;
          const m = mist.get(mk) ?? { key: mk, fen, side: g.me, path: g.sans.slice(0, i), played: g.sans[i], best: e.best, times: 0, reached: 0, lossSum: 0, family: r.family, familyEs: r.familyEs, gameIds: [] };
          m.times++; m.lossSum += e.loss; m.gameIds.push(g.id);
          mist.set(mk, m);
        }
      }
      c.move(g.sans[i]);
    }
  }
  for (const m of mist.values()) m.reached = reached.get(`${m.side}|${fenKey(m.fen)}`) ?? m.times;
  return {
    analyzed, points, leftMe, leftRival, bookAvg: analyzed ? bookSum / analyzed : 0,
    stats: [...stats.values()].sort((a, b) => b.games - a.games),
    mistakes: [...mist.values()].sort((a, b) => b.times - a.times || b.lossSum / b.times - a.lossSum / a.times),
  };
}

/** La apertura que más te cuesta: muchos puntos perdidos o muchos errores por partida. */
export function weakSpot(d: Diagnosis): OpeningStat | undefined {
  const cand = d.stats.filter((s) => s.games >= 3 && s.family !== '?');
  const avg = d.analyzed ? d.points / d.analyzed : 0.5;
  const badness = (s: OpeningStat) => (avg - s.points / s.games) * Math.sqrt(s.games) + (s.mistakes / s.games) * 0.4;
  return cand.sort((a, b) => badness(b) - badness(a))[0];
}

// ───────────────────────── Repertorio ─────────────────────────

export interface RepNode {
  key: string;
  side: Side;
  fen: string;
  /** Jugadas desde el inicio hasta esta posición (te toca mover). */
  path: string[];
  /** La jugada de tu repertorio en esta posición. */
  move: string;
  /** Veces que llegaste a la posición. */
  reached: number;
  /** Lo que jugaste ahí y cuántas veces. */
  played: Record<string, number>;
  /** Puntos medios de las partidas que pasaron por aquí. */
  score: number;
  /** Corregida: lo que jugabas era un error y se cambió por la jugada del motor. */
  fix?: { was: string; times: number };
  familyEs?: string;
}

/** Repertorio que juegas de verdad: posiciones repetidas (o donde fallaste) y tu jugada en cada una. */
export async function buildRepertoire(games: MyGame[], rep: Record<string, GameReport>): Promise<RepNode[]> {
  type Acc = { side: Side; fen: string; path: string[]; reached: number; played: Record<string, number>; bad: Record<string, number>; good: Record<string, number>; score: number; famEs?: string };
  const acc = new Map<string, Acc>();
  for (const g of games) {
    const r = rep[g.id];
    const checks = new Map((r?.checks ?? []).map((c) => [c.i, c]));
    const c = new Chess();
    const last = Math.min(g.sans.length, OPENING_PLIES);
    for (let i = 0; i < last; i++) {
      const fen = c.fen();
      if ((i % 2 === 0) === (g.me === 'white')) {
        const k = `${g.me}|${fenKey(fen)}`;
        const a = acc.get(k) ?? { side: g.me, fen, path: g.sans.slice(0, i), reached: 0, played: {}, bad: {}, good: {}, score: 0, famEs: r?.familyEs };
        const san = g.sans[i];
        a.reached++; a.score += g.score;
        a.played[san] = (a.played[san] ?? 0) + 1;
        const ch = checks.get(i);
        if (ch && r && isErr(r, ch)) a.bad[san] = (a.bad[san] ?? 0) + 1;
        else a.good[san] = (a.good[san] ?? 0) + 1;
        acc.set(k, a);
      }
      c.move(g.sans[i]);
    }
  }
  const ec = await cache();
  const out: RepNode[] = [];
  for (const [key, a] of acc) {
    const hasBad = Object.keys(a.bad).length > 0;
    // Posiciones que se repiten dentro de las primeras 10 jugadas, o cualquiera en la que fallaste.
    if (!(hasBad || (a.reached >= 2 && a.path.length < 20))) continue;
    const goodMoves = Object.entries(a.played).filter(([s]) => (a.good[s] ?? 0) >= (a.bad[s] ?? 0) && (a.good[s] ?? 0) > 0)
      .sort((x, y) => y[1] - x[1]);
    let move: string | undefined = goodMoves[0]?.[0];
    let fix: RepNode['fix'];
    if (!move) {
      const best = ec[fenKey(a.fen)]?.[2];
      const was = Object.entries(a.played).sort((x, y) => y[1] - x[1])[0][0];
      try { move = best ? new Chess(a.fen).move(uciToMove(best)).san : undefined; } catch { move = undefined; }
      if (!move) continue;
      fix = { was, times: a.bad[was] ?? 1 };
    } else {
      // Lo que más jugabas era un error: también cuenta como corregida.
      const top = Object.entries(a.played).sort((x, y) => y[1] - x[1])[0][0];
      if (top !== move && (a.bad[top] ?? 0) > (a.good[top] ?? 0)) fix = { was: top, times: a.bad[top] };
    }
    if (!move) continue;
    out.push({ key, side: a.side, fen: a.fen, path: a.path, move, reached: a.reached, played: a.played, score: a.score / a.reached, fix, familyEs: a.famEs });
  }
  return out.sort((x, y) => x.path.join(' ').localeCompare(y.path.join(' ')) || x.path.length - y.path.length);
}

const cardId = (n: RepNode) => `rep:${n.key}`;

/** Una tarjeta del repaso por cada jugada del repertorio. Conserva lo aprendido; las nuevas entran poco a poco. */
export async function syncRepertoireCards(nodes: RepNode[]): Promise<{ added: number; changed: number }> {
  const cards = await db.cards();
  const byId = new Map(cards.map((c) => [c.id, c]));
  const wanted = new Set<string>();
  const fresh: { node: RepNode; card: Card }[] = [];
  let changed = 0;
  for (const n of nodes) {
    const id = cardId(n);
    wanted.add(id);
    const c = new Chess();
    const prev = n.path.length ? (() => { for (const s of n.path.slice(0, -1)) c.move(s); return c.fen(); })() : null;
    const line: string[] = [];
    const probe = new Chess(prev ?? n.fen);
    const toUci = (san: string) => { const m = probe.move(san); return m.from + m.to + (m.promotion ?? ''); };
    if (prev) line.push(toUci(n.path[n.path.length - 1]));
    line.push(toUci(n.move));
    const source = `Repertorio con ${n.side === 'white' ? 'blancas' : 'negras'}${n.familyEs ? ' · ' + n.familyEs : ''}`;
    const old = byId.get(id);
    if (old) {
      const same = old.line.join(' ') === line.join(' ');
      Object.assign(old, { fen: prev ?? n.fen, line, source, auto: !!prev, path: n.path.slice(0, prev ? -1 : undefined), fix: n.fix?.was });
      if (!same) { Object.assign(old, { ease: 2.5, interval: 0, due: Date.now(), reps: 0 }); changed++; }
    } else {
      fresh.push({ node: n, card: { id, fen: prev ?? n.fen, line, source, ease: 2.5, interval: 0, due: 0, reps: 0, lapses: 0, auto: !!prev, path: n.path.slice(0, prev ? -1 : undefined), fix: n.fix?.was } });
    }
  }
  // Primero lo que fallas, luego lo que más se repite en tus partidas.
  fresh.sort((a, b) => Number(!!b.node.fix) - Number(!!a.node.fix) || b.node.reached - a.node.reached || a.node.path.length - b.node.path.length);
  const today = dayStart(Date.now());
  fresh.forEach((f, i) => { f.card.due = i < NEW_PER_DAY ? Date.now() : today + Math.floor(i / NEW_PER_DAY) * DAY; });
  // Las que ya no forman parte del repertorio se quitan si aún no se habían repasado.
  const kept = cards.filter((c) => !c.id.startsWith('rep:') || wanted.has(c.id) || c.reps > 0);
  await db.saveCards([...kept, ...fresh.map((f) => f.card)]);
  return { added: fresh.length, changed };
}

/** Estado de aprendizaje de una jugada del repertorio. */
export function learnState(c?: Card): 'new' | 'learning' | 'known' {
  if (!c || c.reps === 0) return 'new';
  return c.interval >= 7 ? 'known' : 'learning';
}

export { cardId };
