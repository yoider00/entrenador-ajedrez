// Tus partidas: se traen de Lichess, de Chess.com o de un archivo PGN y se guardan en el equipo.
import { get, set } from '../store';
import { Chess } from 'chess.js';
import { splitPgn, parsePgnGame } from '../importers/pgn';
import { START_FEN } from '../db';

export type Site = 'lichess' | 'chesscom' | 'pgn';
export type Side = 'white' | 'black';

export interface MyGame {
  id: string;
  site: Site;
  url?: string;
  white: string;
  black: string;
  me: Side;
  /** Resultado visto desde tu bando: 1 gana, 0.5 tablas, 0 pierde. */
  score: number;
  date: number;
  speed?: string;
  sans: string[];
}

export interface Accounts { lichess?: string; chesscom?: string; count?: number }

export async function myGames(): Promise<MyGame[]> { return (await get('my-games')) ?? []; }
export async function saveMyGames(g: MyGame[]) { await set('my-games', g); }
export async function accounts(): Promise<Accounts> { return (await get('my-accounts')) ?? {}; }
export async function saveAccounts(a: Accounts) { await set('my-accounts', a); }

/** Descarga texto: en la app de escritorio lo hace el proceso principal (sin límites de CORS). */
async function getText(url: string, accept: string): Promise<string> {
  const desk = (window as any).desktop;
  if (desk?.netGet) {
    const r = await desk.netGet(url, accept);
    if (!r.ok) throw httpError(r.status);
    return r.text;
  }
  const r = await fetch(url, { headers: { Accept: accept } });
  if (!r.ok) throw httpError(r.status);
  return r.text();
}

const httpError = (status: number) => new Error(
  status === 404 ? 'No existe ese usuario.' :
  status === 429 ? 'El servidor pide esperar un minuto antes de volver a pedir partidas.' :
  status === 0 ? 'No hay conexión a internet.' : `El servidor respondió con un error (${status}).`);

function speedOf(tc?: string): string | undefined {
  if (!tc || tc === '-') return tc === '-' ? 'correspondence' : undefined;
  const m = tc.match(/^(\d+)(?:\+(\d+))?$/);
  if (!m) return tc.includes('/') ? 'correspondence' : undefined;
  const t = Number(m[1]) + 40 * Number(m[2] ?? 0);
  return t < 180 ? 'bullet' : t < 480 ? 'blitz' : t < 1500 ? 'rapid' : 'classical';
}

export const SPEED_ES: Record<string, string> = { bullet: 'Bala', blitz: 'Blitz', rapid: 'Rápida', classical: 'Clásica', correspondence: 'Por correspondencia' };

function dateOf(hd: Record<string, string>): number {
  const d = (hd.UTCDate || hd.Date || '').replace(/\./g, '-');
  const t = (hd.UTCTime || hd.StartTime || '00:00:00');
  const ms = Date.parse(`${d}T${t}Z`);
  return Number.isFinite(ms) ? ms : 0;
}

const norm = (s: string) => s.trim().toLowerCase();

/** Convierte una partida PGN; null si no es ajedrez normal o no sabemos cuál es tu bando. */
export function gameFromPgn(raw: string, site: Site, me?: string): MyGame | null {
  const g = parsePgnGame(raw);
  const hd = g.headers;
  if (g.error || (hd.Variant && hd.Variant !== 'Standard') || (hd.FEN && hd.FEN !== START_FEN)) return null;
  const sans = g.study.moves.map((m) => m.san);
  if (sans.length < 2) return null;
  // Normaliza la notación pasando por chess.js.
  const c = new Chess();
  try { for (const s of sans) c.move(s); } catch { return null; }
  const white = hd.White ?? '?'; const black = hd.Black ?? '?';
  let side: Side | null = null;
  if (me) side = norm(white) === norm(me) ? 'white' : norm(black) === norm(me) ? 'black' : null;
  if (!side) return null;
  const res = hd.Result ?? '*';
  const wScore = res === '1-0' ? 1 : res === '0-1' ? 0 : res === '1/2-1/2' ? 0.5 : -1;
  if (wScore < 0) return null;
  const url = (hd.Site?.startsWith('https://') ? hd.Site : undefined) ?? hd.Link;
  const date = dateOf(hd);
  const id = url ?? `${site}:${white}:${black}:${date}:${sans.slice(0, 12).join('')}`;
  return { id, site, url, white, black, me: side, score: side === 'white' ? wScore : 1 - wScore, date, speed: speedOf(hd.TimeControl), sans: c.history() };
}

/** Jugador que más se repite en un PGN: eres tú. */
export function likelyPlayer(text: string): string | undefined {
  const count = new Map<string, number>();
  for (const m of text.matchAll(/^\[(White|Black)\s+"([^"]+)"\]/gm)) count.set(m[2], (count.get(m[2]) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0];
}

export function gamesFromPgnText(text: string, me: string): MyGame[] {
  return splitPgn(text).map((p) => gameFromPgn(p, 'pgn', me)).filter((g): g is MyGame => !!g);
}

export async function fetchLichess(user: string, max: number, onProgress?: (n: number) => void): Promise<MyGame[]> {
  const url = `https://lichess.org/api/games/user/${encodeURIComponent(user)}?max=${max}&moves=true&tags=true&clocks=false&evals=false&opening=false&perfType=ultraBullet,bullet,blitz,rapid,classical,correspondence`;
  const text = await getText(url, 'application/x-chess-pgn');
  const out = splitPgn(text).map((p) => gameFromPgn(p, 'lichess', user)).filter((g): g is MyGame => !!g);
  onProgress?.(out.length);
  return out;
}

export async function fetchChessCom(user: string, max: number, onProgress?: (n: number) => void): Promise<MyGame[]> {
  const base = `https://api.chess.com/pub/player/${encodeURIComponent(user.toLowerCase())}`;
  const { archives = [] } = JSON.parse(await getText(`${base}/games/archives`, 'application/json')) as { archives?: string[] };
  const out: MyGame[] = [];
  for (const month of [...archives].reverse()) {
    if (out.length >= max) break;
    const { games = [] } = JSON.parse(await getText(month, 'application/json')) as { games?: { pgn?: string; rules?: string }[] };
    for (const g of [...games].reverse()) {
      if (out.length >= max) break;
      if (g.rules !== 'chess' || !g.pgn) continue;
      const mg = gameFromPgn(g.pgn, 'chesscom', user);
      if (mg) out.push(mg);
    }
    onProgress?.(out.length);
  }
  return out;
}

/** Junta partidas nuevas con las guardadas, sin repetir; las más recientes primero. */
export function mergeGames(old: MyGame[], fresh: MyGame[]): { all: MyGame[]; added: number } {
  const ids = new Set(old.map((g) => g.id));
  const add = fresh.filter((g) => !ids.has(g.id) && (ids.add(g.id), true));
  const all = [...old, ...add].sort((a, b) => b.date - a.date);
  return { all, added: add.length };
}

/** PGN de una partida, para abrirla en Analizar. */
export function gamePgn(g: MyGame): string {
  const res = g.me === 'white' ? (g.score === 1 ? '1-0' : g.score === 0 ? '0-1' : '1/2-1/2') : (g.score === 1 ? '0-1' : g.score === 0 ? '1-0' : '1/2-1/2');
  const body = g.sans.map((s, i) => (i % 2 === 0 ? `${i / 2 + 1}. ${s}` : s)).join(' ');
  return `[White "${g.white}"]\n[Black "${g.black}"]\n[Result "${res}"]\n\n${body} ${res}`;
}
