// Preparar un rival: sus partidas públicas, su árbol de aperturas y lo que te espera contra él.
import { get, set, del } from '../store';
import { Chess } from 'chess.js';
import { fetchLichess, fetchChessCom, myGames, type MyGame, type Side, type Site } from './games';
import { fenKey, reports, buildRepertoire } from './insight';

export interface RivalMeta { id: string; site: Exclude<Site, 'pgn'>; user: string; t: number; games: number }
export interface Rival extends RivalMeta { list: MyGame[] }

/** Hasta qué media jugada se recuerda su árbol. */
const TREE_PLIES = 30;

export const rivalKey = (id: string) => `rival:${id}`;
export const rivalReportsKey = (id: string) => `rival-reports:${id}`;

export async function rivals(): Promise<RivalMeta[]> { return (await get('rivals')) ?? []; }
export async function rival(id: string): Promise<Rival | undefined> {
  const meta = (await rivals()).find((r) => r.id === id);
  const list: MyGame[] | undefined = await get(rivalKey(id));
  return meta && list ? { ...meta, list } : undefined;
}

/** Descarga (o actualiza) las partidas públicas de un rival. */
export async function fetchRival(site: RivalMeta['site'], user: string, max: number): Promise<RivalMeta> {
  const list = site === 'lichess' ? await fetchLichess(user, max) : await fetchChessCom(user, max);
  if (!list.length) throw new Error('Ese usuario no tiene partidas de ajedrez normal públicas.');
  const id = `${site}:${user.toLowerCase()}`;
  const meta: RivalMeta = { id, site, user, t: Date.now(), games: list.length };
  await set(rivalKey(id), list);
  await set('rivals', [meta, ...(await rivals()).filter((r) => r.id !== id)]);
  return meta;
}

export async function deleteRival(id: string) {
  await set('rivals', (await rivals()).filter((r) => r.id !== id));
  await del(rivalKey(id));
  await del(rivalReportsKey(id));
}

export interface Branch { san: string; n: number; /** Puntos del rival (0–1) en esas partidas. */ pts: number }
/** Árbol por posición: lo que se jugó desde cada una en sus partidas con un color. */
export type Tree = Map<string, Map<string, { n: number; pts: number }>>;

export function buildTree(list: MyGame[], side: Side): Tree {
  const tree: Tree = new Map();
  for (const g of list) {
    if (g.me !== side) continue;
    const c = new Chess();
    for (let i = 0; i < Math.min(g.sans.length, TREE_PLIES); i++) {
      const k = fenKey(c.fen());
      const node = tree.get(k) ?? tree.set(k, new Map()).get(k)!;
      const b = node.get(g.sans[i]) ?? { n: 0, pts: 0 };
      b.n++; b.pts += g.score;
      node.set(g.sans[i], b);
      c.move(g.sans[i]);
    }
  }
  return tree;
}

export function branches(tree: Tree, fen: string): Branch[] {
  const node = tree.get(fenKey(fen));
  if (!node) return [];
  return [...node].map(([san, b]) => ({ san, n: b.n, pts: b.pts / b.n })).sort((a, b) => b.n - a.n);
}

/** Jugada del rival al azar, con el peso de lo que juega de verdad. */
export function pickWeighted(list: Branch[]): Branch | undefined {
  const total = list.reduce((s, b) => s + b.n, 0);
  let r = Math.random() * total;
  for (const b of list) { r -= b.n; if (r <= 0) return b; }
  return list[0];
}

/** Tu repertorio (desde tus partidas): posición → tu jugada. */
export async function myRepertoireMap(): Promise<Map<string, string>> {
  const games = await myGames();
  if (!games.length) return new Map();
  const rep = await reports();
  const nodes = await buildRepertoire(games.filter((g) => rep[g.id]), rep);
  return new Map(nodes.map((n) => [n.key, n.move]));
}

export interface LikelyStep { san: string; who: 'rival' | 'you'; /** De dónde sale la jugada. */ from: 'his' | 'rep' | 'faced'; n: number; total: number }

/**
 * La línea más probable contra él: él juega lo que más repite; tú, tu repertorio si lo tienes
 * (si no, lo que más le han jugado). Se para cuando la posición sale de sus partidas.
 */
export function likelyLine(tree: Tree, hisSide: Side, mine: Map<string, string>): LikelyStep[] {
  const c = new Chess();
  const out: LikelyStep[] = [];
  const you: Side = hisSide === 'white' ? 'black' : 'white';
  for (let ply = 0; ply < 24; ply++) {
    const fen = c.fen();
    const list = branches(tree, fen);
    const total = list.reduce((s, b) => s + b.n, 0);
    const hisTurn = (c.turn() === 'w') === (hisSide === 'white');
    let step: LikelyStep | undefined;
    if (hisTurn) {
      if (!list.length || total < 2) break;
      step = { san: list[0].san, who: 'rival', from: 'his', n: list[0].n, total };
    } else {
      const rep = mine.get(`${you}|${fenKey(fen)}`);
      if (rep) step = { san: rep, who: 'you', from: 'rep', n: list.find((b) => b.san === rep)?.n ?? 0, total };
      else if (list.length && total >= 2) step = { san: list[0].san, who: 'you', from: 'faced', n: list[0].n, total };
      else break;
    }
    try { c.move(step.san); } catch { break; }
    out.push(step);
    // Si tu jugada lo saca de sus partidas, la línea acaba aquí.
    if (!branches(tree, c.fen()).length) break;
  }
  return out;
}
