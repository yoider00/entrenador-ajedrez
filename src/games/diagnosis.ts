// Diagnóstico: analiza tus partidas jugada a jugada (contra el bot y las importadas) y junta todo lo que
// sabe la app de ti en un perfil por áreas, con tus puntos fuertes, los flojos y qué entrenar.
import { get, set } from '../store';
import { Chess } from 'chess.js';
import type { Engine, PvLine } from '../engine';
import { phaseOfFen, type Phase } from '../phase';
import { uciToMove } from '../board';
import type { Side } from './games';

const DEPTH = 10;
const VERSION = 2;
const KEY = 'diag-reports';

/** Una partida tuya lista para analizar, venga de donde venga. */
export interface DiagGame {
  id: string;
  source: 'bot' | 'import';
  me: Side;
  sans: string[];
  /** 1 ganaste, 0.5 tablas, 0 perdiste. */
  score: number;
  date: number;
  label: string;
  pgn?: string;
}

export type ErrKind = 'hang' | 'missed' | 'positional';
export interface MoveErr { ply: number; loss: number; phase: Phase; kind: ErrKind; san: string; best?: string }

export interface DiagReport {
  v: number;
  /** Jugadas tuyas analizadas, por fase. */
  moves: Record<Phase, number>;
  /** Pérdida total (probabilidad de ganar, 0–1) por fase. */
  lossSum: Record<Phase, number>;
  errors: MoveErr[];
  /** Llegaste a estar claramente ganando (≥ 80 %). */
  hadWin: boolean;
  /** Llegaste a estar claramente perdido (≤ 20 %). */
  hadLoss: boolean;
  /** Jugadas y pérdida solo en posiciones igualadas (15–85 %): es lo que mide la tabla de Elo. */
  even: [number, number];
}

/** Probabilidad de ganar (0–1) para un bando a partir de una línea del motor. */
export const wp = (l: PvLine | undefined, white: boolean) => {
  if (!l) return 0.5;
  let cp = l.mate !== undefined ? (l.mate > 0 ? 3000 - l.mate * 10 : -3000 - l.mate * 10) : l.cp ?? 0;
  if (!white) cp = -cp;
  return 1 / (1 + Math.exp(-0.00368 * cp));
};

export async function diagReports(): Promise<Record<string, DiagReport>> { return (await get(KEY)) ?? {}; }
export async function saveReport(id: string, r: DiagReport) { const reps = await diagReports(); reps[id] = r; await set(KEY, reps); }
export const needsDiag = (g: DiagGame, r: Record<string, DiagReport>) => r[g.id]?.v !== VERSION;

/** Analiza una partida: una búsqueda por posición, y de ahí la pérdida de cada jugada tuya. */
export async function analyzeGame(g: DiagGame, engine: Engine, alive: () => boolean): Promise<DiagReport | null> {
  const c = new Chess();
  const fens = [c.fen()];
  for (const s of g.sans) { try { c.move(s); } catch { break; } fens.push(c.fen()); }
  const evals: { line?: PvLine }[] = [];
  for (const fen of fens) {
    if (!alive()) return null;
    const ch = new Chess(fen);
    if (ch.isGameOver()) { evals.push({ line: ch.isCheckmate() ? { multipv: 1, depth: 0, mate: ch.turn() === 'w' ? -1 : 1, pv: [] } : { multipv: 1, depth: 0, cp: 0, pv: [] } }); continue; }
    const r = await engine.analyse(fen, { depth: DEPTH });
    evals.push({ line: r.lines[0] });
  }
  const white = g.me === 'white';
  const rep: DiagReport = { v: VERSION, moves: { opening: 0, middlegame: 0, endgame: 0 }, lossSum: { opening: 0, middlegame: 0, endgame: 0 }, errors: [], hadWin: false, hadLoss: false, even: [0, 0] };
  for (let i = 0; i < fens.length - 1; i++) {
    const mine = (i % 2 === 0) === white;
    const before = wp(evals[i].line, white);
    if (before >= 0.8) rep.hadWin = true;
    if (before <= 0.2) rep.hadLoss = true;
    if (!mine) continue;
    const after = wp(evals[i + 1].line, white);
    let playedUci = '';
    try { const m = new Chess(fens[i]).move(g.sans[i]); playedUci = m.from + m.to + (m.promotion ?? ''); } catch { /* */ }
    // Si jugaste lo que recomienda el motor, la diferencia es ruido de la búsqueda, no un error tuyo.
    const loss = playedUci && playedUci === evals[i].line?.pv[0] ? 0 : Math.max(0, before - after);
    const phase = i < 20 ? 'opening' : phaseOfFen(fens[i]) === 'endgame' ? 'endgame' : phaseOfFen(fens[i]) === 'opening' ? 'opening' : 'middlegame';
    rep.moves[phase]++;
    rep.lossSum[phase] += loss;
    if (before > 0.15 && before < 0.85) { rep.even[0]++; rep.even[1] += loss; }
    if (loss >= 0.12) {
      const bestUci = evals[i].line?.pv[0];
      let best: string | undefined, bestIsTactic = false;
      if (bestUci) { try { const m = new Chess(fens[i]).move(uciToMove(bestUci)); best = m.san; bestIsTactic = !!m.captured || m.san.includes('+'); } catch { /* */ } }
      // ¿El rival gana material enseguida? Entonces dejaste algo colgando.
      const reply = evals[i + 1].line?.pv[0];
      let hang = false;
      if (reply) { try { const m = new Chess(fens[i + 1]).move(uciToMove(reply)); hang = !!m.captured && m.captured !== 'p'; } catch { /* */ } }
      const kind: ErrKind = hang ? 'hang' : bestIsTactic && before - after >= 0.15 ? 'missed' : 'positional';
      rep.errors.push({ ply: i, loss, phase, kind, san: g.sans[i], best });
    }
  }
  return rep;
}

/** Analiza las partidas que faltan (de la más reciente a la más antigua) y guarda cada informe. */
export async function analyzePending(games: DiagGame[], engine: Engine, alive: () => boolean, onStep: (done: number, total: number) => void) {
  const reps = await diagReports();
  const todo = games.filter((g) => needsDiag(g, reps));
  let done = 0;
  onStep(0, todo.length);
  for (const g of todo) {
    const r = await analyzeGame(g, engine, alive);
    if (!r || !alive()) return;
    reps[g.id] = r;
    await set(KEY, reps);
    onStep(++done, todo.length);
  }
}

// ───────────── Nivel estimado a partir de la precisión ─────────────

/**
 * Pérdida media por jugada (en % de probabilidad de ganar, posiciones igualadas) → Elo aproximado.
 * Es la tabla con la que se calibró el bot de Jugar, así que mide con la misma vara.
 */
const LOSS_TO_ELO: [number, number][] = [[14, 600], [11, 800], [7.4, 1200], [3.5, 1600], [2.0, 2000], [1.1, 2400], [0.6, 2700]];
export function eloFromLoss(lossPct: number): number {
  if (lossPct >= LOSS_TO_ELO[0][0]) return LOSS_TO_ELO[0][1];
  for (let i = 1; i < LOSS_TO_ELO.length; i++) {
    const [l1, e1] = LOSS_TO_ELO[i - 1], [l2, e2] = LOSS_TO_ELO[i];
    if (lossPct >= l2) return Math.round((e1 + (e2 - e1) * (l1 - lossPct) / (l1 - l2)) / 25) * 25;
  }
  return LOSS_TO_ELO[LOSS_TO_ELO.length - 1][1];
}

/** Resumen de varias partidas analizadas. */
export interface GamesSummary {
  games: number;
  moves: Record<Phase, number>;
  /** Pérdida media por jugada (%) por fase. */
  lossPct: Record<Phase, number>;
  /** Errores por cada 40 jugadas tuyas, por fase. */
  errRate: Record<Phase, number>;
  kinds: Record<ErrKind, number>;
  errors: number;
  /** Partidas en las que estuviste ganando y no ganaste. */
  wasted: number;
  hadWin: number;
  /** Partidas en las que estuviste perdido y salvaste medio punto o más. */
  saved: number;
  hadLoss: number;
  /** Media jugada media de tu primer error grave. */
  firstErr: number | null;
  elo: number | null;
  worst: { game: DiagGame; err: MoveErr }[];
}

const P: Phase[] = ['opening', 'middlegame', 'endgame'];
export function summarize(games: DiagGame[], reps: Record<string, DiagReport>): GamesSummary {
  const s: GamesSummary = {
    games: 0, moves: { opening: 0, middlegame: 0, endgame: 0 }, lossPct: { opening: 0, middlegame: 0, endgame: 0 },
    errRate: { opening: 0, middlegame: 0, endgame: 0 }, kinds: { hang: 0, missed: 0, positional: 0 }, errors: 0,
    wasted: 0, hadWin: 0, saved: 0, hadLoss: 0, firstErr: null, elo: null, worst: [],
  };
  const loss = { opening: 0, middlegame: 0, endgame: 0 };
  const errs = { opening: 0, middlegame: 0, endgame: 0 };
  const firsts: number[] = [];
  let evenN = 0, evenLoss = 0;
  for (const g of games) {
    const r = reps[g.id];
    if (!r || r.v !== VERSION) continue;
    s.games++;
    evenN += r.even[0]; evenLoss += r.even[1];
    for (const p of P) { s.moves[p] += r.moves[p]; loss[p] += r.lossSum[p]; }
    for (const e of r.errors) { errs[e.phase]++; s.kinds[e.kind]++; s.errors++; s.worst.push({ game: g, err: e }); }
    if (r.hadWin) { s.hadWin++; if (g.score < 1) s.wasted++; }
    if (r.hadLoss) { s.hadLoss++; if (g.score > 0) s.saved++; }
    const big = r.errors.find((e) => e.loss >= 0.2);
    if (big) firsts.push(big.ply);
  }
  for (const p of P) {
    s.lossPct[p] = s.moves[p] ? (100 * loss[p]) / s.moves[p] : 0;
    s.errRate[p] = s.moves[p] ? (40 * errs[p]) / s.moves[p] : 0;
  }
  if (firsts.length) s.firstErr = Math.round(firsts.reduce((a, b) => a + b, 0) / firsts.length);
  if (evenN >= 60) s.elo = eloFromLoss((100 * evenLoss) / evenN);
  s.worst.sort((a, b) => b.err.loss - a.err.loss);
  s.worst = s.worst.slice(0, 6);
  return s;
}

// ───────────── Perfil por áreas ─────────────

export type AreaId = 'tactics' | 'calc' | 'openings' | 'middle' | 'endgame' | 'practical';
export interface Area {
  id: AreaId;
  es: string;
  /** 0–100, o null si no hay datos suficientes. */
  score: number | null;
  /** Lo que se ha medido, en frases cortas. */
  evidence: string[];
  /** Qué hacer para mejorar. */
  advice: string;
  action: { label: string; view: string; params?: Record<string, unknown> };
  /** Cuánto se fía el cálculo: 0–1. */
  confidence: number;
}

const clamp = (x: number) => Math.max(0, Math.min(100, Math.round(x)));
/** Puntuación 0–100 a partir de un acierto (0–1), con un mínimo de intentos para fiarse. */
export const rateScore = (ok: number, n: number) => (n ? clamp(((ok + 1) / (n + 2)) * 100) : null);
/** Puntuación a partir de la pérdida media (%): 1 % → 95, 12 % → 10. */
export const lossScore = (pct: number) => clamp(100 - pct * 8);
