// Bot «humano»: elige jugadas como lo haría una persona de un Elo dado, no como un motor rebajado.
//
// Cómo decide:
//  1. En la apertura juega teoría (más larga cuanto más Elo), eligiendo entre las líneas del catálogo.
//  2. Fuera de la teoría pide al motor varias candidatas a poca profundidad (un humano flojo no ve lejos)
//     y elige entre ellas según cuánto empeora cada una, con más tolerancia cuanto menos Elo.
//  3. Prefiere lo «natural» para un humano: recapturar, dar jaque, capturar, desarrollar; le cuesta ver
//     las jugadas tranquilas que el motor encuentra, sobre todo las que retroceden.
//  4. A veces se le escapa algo (despiste): juega una jugada natural que no está entre las del motor.
//  5. Remata lo evidente: no deja pasar un mate en uno ni una pieza regalada si su Elo lo permite.
import { Chess, type Move } from 'chess.js';
import type { PvLine, SearchResult } from './engine';

export interface BotStyle {
  elo: number;
}

/** Probabilidad de ganar (0–1) para el bando que mueve, a partir de una línea del motor. */
export function winProb(l: PvLine, white: boolean): number {
  let cp: number;
  if (l.mate !== undefined) cp = l.mate > 0 ? 3000 - l.mate * 10 : -3000 - l.mate * 10;
  else cp = l.cp ?? 0;
  if (!white) cp = -cp;
  return 1 / (1 + Math.exp(-0.00368 * cp));
}

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
/** Interpolación lineal por tramos sobre el Elo. */
function byElo(elo: number, pts: [number, number][]): number {
  if (elo <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    const [e1, v1] = pts[i - 1], [e2, v2] = pts[i];
    if (elo <= e2) return v1 + (v2 - v1) * (elo - e1) / (e2 - e1);
  }
  return pts[pts.length - 1][1];
}

/** Parámetros del bot según el Elo. */
export function botParams(elo: number) {
  return {
    /** Profundidad de búsqueda: cuánto «ve» por delante. */
    depth: Math.round(byElo(elo, [[600, 2], [1000, 3], [1400, 5], [1800, 8], [2200, 11], [2600, 14]])),
    /** Candidatas que considera. */
    multipv: elo < 1800 ? 6 : 5,
    /** Tolerancia (en probabilidad de ganar) al elegir entre candidatas. */
    temp: byElo(elo, [[600, 0.30], [1000, 0.18], [1400, 0.10], [1800, 0.05], [2200, 0.025], [2600, 0.01]]),
    /** Probabilidad por jugada de un despiste (jugada natural fuera de las candidatas). */
    slip: byElo(elo, [[600, 0.28], [1000, 0.17], [1400, 0.09], [1800, 0.04], [2200, 0.015], [2600, 0.004]]),
    /** Jugadas de teoría (en medias jugadas) que conoce. */
    book: Math.round(byElo(elo, [[600, 4], [1000, 6], [1400, 10], [1800, 14], [2200, 20], [2600, 26]])),
    /** Peso de lo «natural» frente a la evaluación. */
    natural: byElo(elo, [[600, 1.0], [1200, 0.7], [1800, 0.4], [2400, 0.15]]),
  };
}

const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/** Cuánto le «apetece» una jugada a un humano, sin calcular (0 neutro, positivo atractivo). */
export function naturalness(chess: Chess, m: Move, last?: Move): number {
  let s = 0;
  if (last?.captured && m.to === last.to && m.captured) s += 1.6;           // recapturar
  if (m.san.includes('+')) s += 0.6;                                         // jaque
  if (m.captured) s += 0.5 + 0.15 * (VALUE[m.captured] - (VALUE[m.piece] > VALUE[m.captured] ? 1 : 0));
  if (m.promotion) s += 1.5;
  if (m.flags.includes('k') || m.flags.includes('q')) s += 0.7;             // enrocar
  const rank = (sq: string) => Number(sq[1]);
  const fwd = m.color === 'w' ? rank(m.to) - rank(m.from) : rank(m.from) - rank(m.to);
  if (m.piece !== 'p' && m.piece !== 'k' && fwd < 0) s -= 0.6;               // retroceder cuesta verlo
  const home = m.color === 'w' ? '1' : '8';
  if ((m.piece === 'n' || m.piece === 'b') && m.from[1] === home && chess.history().length < 24) s += 0.5; // desarrollar
  if (m.piece === 'k' && !m.flags.includes('k') && !m.flags.includes('q') && chess.history().length < 50) s -= 0.8;
  if (m.piece === 'q' && chess.history().length < 10) s -= 0.4;              // sacar la dama pronto
  if (m.piece === 'p' && ['a', 'b', 'g', 'h'].includes(m.from[0]) && chess.history().length < 16 && !m.captured) s -= 0.3;
  if (last && m.from === last.to) s += 0.1;
  return s;
}

/** ¿La jugada deja colgando la pieza que acaba de mover? (comprobación barata, sin motor) */
function hangs(chess: Chess, m: Move): boolean {
  const c = new Chess(chess.fen());
  c.move(m.san);
  const attackers = c.moves({ verbose: true }).filter((x) => x.to === m.to && x.captured);
  if (!attackers.length) return false;
  const cheapest = Math.min(...attackers.map((x) => VALUE[x.piece] || 10));
  return cheapest < VALUE[m.piece] || !c.attackers(m.to as any, m.color).length;
}

export interface BotChoice { uci: string; san: string; kind: 'book' | 'engine' | 'slip' | 'forced' }

/**
 * Elige la jugada a partir de las candidatas del motor. Función pura (salvo el azar) para poder probarla.
 * `lines` debe venir de un análisis multipv de la posición actual.
 */
export function pickHumanMove(chess: Chess, lines: PvLine[], elo: number, rnd: () => number = Math.random): BotChoice {
  const p = botParams(elo);
  const white = chess.turn() === 'w';
  const legal = chess.moves({ verbose: true });
  const hist = chess.history({ verbose: true });
  const last = hist[hist.length - 1];
  const toChoice = (m: Move, kind: BotChoice['kind']): BotChoice => ({ uci: m.from + m.to + (m.promotion ?? ''), san: m.san, kind });
  if (legal.length === 1) return toChoice(legal[0], 'forced');

  const byUci = new Map(legal.map((m) => [m.from + m.to + (m.promotion ?? ''), m]));
  const cands = lines.filter((l) => l.pv[0] && byUci.has(l.pv[0]));
  if (!cands.length) return toChoice(legal[Math.floor(rnd() * legal.length)], 'slip');
  const best = Math.max(...cands.map((l) => winProb(l, white)));

  // Lo evidente: mate en uno siempre (desde 900), y no dejar escapar una ventaja decisiva clara.
  const mate1 = cands.find((l) => l.mate !== undefined && (white ? l.mate === 1 : l.mate === -1));
  if (mate1 && (elo >= 900 || rnd() < 0.7)) return toChoice(byUci.get(mate1.pv[0])!, 'engine');

  // Despiste: una jugada natural que el motor no propone. Nunca cuando hay mate en contra inmediato evitable
  // por todas las candidatas y nunca en posiciones ya perdidas del todo (no cambia nada).
  if (rnd() < p.slip && best > 0.15) {
    const inCands = new Set(cands.map((l) => l.pv[0]));
    const pool = legal.filter((m) => !inCands.has(m.from + m.to + (m.promotion ?? '')));
    if (pool.length) {
      const ws = pool.map((m) => Math.exp(1.2 * naturalness(chess, m, last)) * (hangs(chess, m) && elo > 1100 ? 0.25 : 1));
      return toChoice(pool[weighted(ws, rnd)], 'slip');
    }
  }

  const ws = cands.map((l) => {
    const m = byUci.get(l.pv[0])!;
    const loss = best - winProb(l, white);
    // Un humano fuerte casi nunca regala material evidente.
    const hangPenalty = hangs(chess, m) && loss > 0.08 ? byElo(elo, [[600, 0.6], [1400, 0.25], [2000, 0.05]]) : 1;
    return Math.exp(-loss / p.temp + p.natural * naturalness(chess, m, last) * 0.6) * hangPenalty;
  });
  return toChoice(byUci.get(cands[weighted(ws, rnd)].pv[0])!, 'engine');
}

function weighted(ws: number[], rnd: () => number): number {
  const total = ws.reduce((a, b) => a + b, 0);
  let r = rnd() * total;
  for (let i = 0; i < ws.length; i++) { r -= ws[i]; if (r <= 0) return i; }
  return ws.length - 1;
}

/** Tiempo que «piensa» (ms): más en posiciones con varias opciones parecidas, menos si la jugada es obvia. */
export function thinkTime(chess: Chess, lines: PvLine[], choice: BotChoice, rnd: () => number = Math.random): number {
  if (choice.kind === 'forced') return 400;
  if (choice.kind === 'book') return 500 + rnd() * 700;
  const white = chess.turn() === 'w';
  const ps = lines.map((l) => winProb(l, white)).sort((a, b) => b - a);
  const close = ps.filter((x) => ps[0] - x < 0.05).length;
  const hist = chess.history({ verbose: true });
  const last = hist[hist.length - 1];
  if (last?.captured && choice.san.includes('x') && choice.uci.slice(2, 4) === last.to) return 500 + rnd() * 500;
  return clamp(700 + close * 450 + rnd() * 1500, 600, 4500);
}

/** Interfaz mínima del motor que necesita el bot (la cumple Engine). */
export interface Analyser { analyse(fen: string, opts: { depth?: number; movetime?: number; multipv?: number }): Promise<SearchResult> }

/** Árbol de teoría: dado el historial en SAN, jugadas posibles con su peso. */
export type BookFn = (sans: string[]) => [string, number][] | Promise<[string, number][]>;

/** Jugada del bot para la posición actual. */
export async function botMove(engine: Analyser, chess: Chess, elo: number, book?: BookFn): Promise<BotChoice & { think: number }> {
  const p = botParams(elo);
  const sans = chess.history();
  if (book && sans.length < p.book) {
    const opts = await book(sans);
    // Cuanto más se aleja de lo más jugado, más fácil que se salga de la teoría por su cuenta.
    if (opts.length && Math.random() > 0.04 * sans.length * (1400 / Math.max(600, elo))) {
      const i = weighted(opts.map(([, w]) => w), Math.random);
      const m = new Chess(chess.fen()).move(opts[i][0]);
      const choice: BotChoice = { uci: m.from + m.to + (m.promotion ?? ''), san: m.san, kind: 'book' };
      return { ...choice, think: thinkTime(chess, [], choice) };
    }
  }
  const res = await engine.analyse(chess.fen(), { depth: p.depth, multipv: p.multipv });
  const choice = pickHumanMove(chess, res.lines, elo);
  return { ...choice, think: thinkTime(chess, res.lines, choice) };
}

export const ELO_KEY = 'bot.elo';
/** Elo con el que jugar por defecto: el que el usuario eligió, o una estimación por su nivel en táctica. */
export function savedElo(fallback = 1200): number { return Number(localStorage.getItem(ELO_KEY)) || fallback; }
