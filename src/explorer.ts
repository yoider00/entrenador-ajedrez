// Explorador de aperturas de Lichess: qué se juega de verdad en cada posición y cómo puntúa.
// «Maestros» es abierto; «Tu nivel» (base de Lichess por Elo) pide una clave personal de Lichess.
import { Chess } from 'chess.js';
import { h } from './ui';
import { figurine, escapeHtml } from './notation';
import { db as store } from './db';

let level = 1500;
/** Nivel aproximado del usuario para elegir la franja de Elo: su puntuación de táctica menos 150. */
export const myLevel = () => level;
export async function loadLevel() { try { level = Math.max(800, (await store.puzzleState()).rating - 150); } catch { /* se queda en 1500 */ } return level; }

export type ExplorerDb = 'masters' | 'lichess';
export interface ExMove { san: string; uci: string; games: number; white: number; draws: number; black: number; avg?: number }
export interface ExResult { total: number; white: number; draws: number; black: number; moves: ExMove[]; opening?: { eco: string; name: string } }

export const TOKEN_KEY = 'lichess.token';
const DB_KEY = 'explorer.db';
export const lichessToken = () => localStorage.getItem(TOKEN_KEY) || '';
const BANDS = [0, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2500];
/** Franjas de Elo de la base de Lichess alrededor de un nivel (la suya y la siguiente). */
export function bandsFor(elo: number): number[] {
  let i = BANDS.length - 1;
  while (i > 0 && BANDS[i] > elo) i--;
  return i < BANDS.length - 1 ? [BANDS[i], BANDS[i + 1]] : [BANDS[i - 1], BANDS[i]];
}
export const bandLabel = (b: number[]) => { const hi = BANDS[BANDS.indexOf(b[b.length - 1]) + 1]; return hi ? `${b[0]}–${hi - 1}` : `${b[0]}+`; };

const cache = new Map<string, ExResult>();

export async function explore(fen: string, db: ExplorerDb, elo = 1500): Promise<ExResult> {
  const q = db === 'masters'
    ? `masters?fen=${encodeURIComponent(fen)}&moves=12&topGames=0`
    : `lichess?fen=${encodeURIComponent(fen)}&ratings=${bandsFor(elo).join(',')}&speeds=blitz,rapid,classical&moves=12&topGames=0&recentGames=0`;
  const hit = cache.get(q);
  if (hit) return hit;
  const url = `https://explorer.lichess.ovh/${q}`;
  const token = db === 'lichess' ? lichessToken() : '';
  if (db === 'lichess' && !token) throw new Error('needs-token');
  const desk = (window as any).desktop;
  let status = 0, text = '';
  if (desk?.netGet) { const r = await desk.netGet(url, 'application/json', token || undefined); status = r.ok ? 200 : r.status; text = r.text; }
  else {
    try { const r = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} }); status = r.status; text = r.ok ? await r.text() : ''; } catch { status = 0; }
  }
  if (status !== 200) throw new Error(
    status === 401 ? 'Lichess no acepta la clave guardada. Crea una nueva y pégala otra vez.' :
    status === 429 ? 'Lichess pide esperar un minuto antes de seguir consultando.' :
    status === 0 ? 'No hay conexión a internet.' : `Lichess respondió con un error (${status}).`);
  const d = JSON.parse(text);
  const res: ExResult = {
    total: d.white + d.draws + d.black, white: d.white, draws: d.draws, black: d.black, opening: d.opening ?? undefined,
    moves: (d.moves ?? []).map((m: any) => ({ san: m.san, uci: m.uci, games: m.white + m.draws + m.black, white: m.white, draws: m.draws, black: m.black, avg: m.averageRating })),
  };
  cache.set(q, res);
  return res;
}

const fmtN = (n: number) => (n >= 1e6 ? `${(n / 1e6).toLocaleString('es', { maximumFractionDigits: 1 })} mill.` : n >= 1e4 ? `${Math.round(n / 1e3)} mil` : n.toLocaleString('es'));
const pct = (a: number, n: number) => (n ? Math.round((100 * a) / n) : 0);

/** Panel «Partidas reales»: llama a onPlay con la jugada elegida. */
export function createExplorerPanel(opts: { onPlay: (san: string) => void; elo: () => number }) {
  let db: ExplorerDb = (localStorage.getItem(DB_KEY) as ExplorerDb) || 'masters';
  let fen = '';
  let timer = 0, seq = 0;
  let open = localStorage.getItem('explorer.open') !== '0';
  const body = h('div.ex-body');
  const chips = h('div.chips.ex-chips');
  const toggle = h('button.ghost.ex-toggle', { 'aria-expanded': String(open), onclick: () => { open = !open; localStorage.setItem('explorer.open', open ? '1' : '0'); toggle.setAttribute('aria-expanded', String(open)); body.hidden = !open; chips.hidden = !open; if (open) load(); } }, 'Partidas reales');
  const el = h('section.ex', {}, h('div.ex-head', {}, toggle, chips), body);
  body.hidden = !open; chips.hidden = !open;

  const drawChips = () => {
    const chip = (id: ExplorerDb, label: string) => h('button.chip', { 'aria-pressed': String(db === id), onclick: () => { db = id; localStorage.setItem(DB_KEY, id); drawChips(); load(); } }, label);
    chips.replaceChildren(chip('masters', 'Maestros'), chip('lichess', `Tu nivel (${bandLabel(bandsFor(opts.elo()))})`));
  };

  const tokenBox = () => {
    const input = h('input.ex-token', { type: 'password', placeholder: 'Pega aquí tu clave de Lichess', autocomplete: 'off', 'aria-label': 'Clave personal de Lichess' }) as HTMLInputElement;
    return h('div.ex-connect', {},
      h('p.small', {}, 'Lichess solo enseña las partidas por nivel a usuarios con sesión. Para verlas aquí necesitas una clave personal de tu cuenta de Lichess (gratis, sin ningún permiso especial):'),
      h('ol.small', {},
        h('li', {}, 'Entra en Lichess, abre ', h('button.link', { onclick: () => (window as any).desktop?.openExternal?.('https://lichess.org/account/oauth/token') ?? window.open('https://lichess.org/account/oauth/token') }, 'Preferencias › Claves de API'), ' y crea una clave nueva sin marcar ninguna casilla.'),
        h('li', {}, `Copia la clave y pégala aquí. Se guarda solo en ${__MOBILE__ ? 'este teléfono' : 'este ordenador'} y no entra en las copias de seguridad.`)),
      h('div.ex-row', {}, input, h('button.primary', { onclick: () => { const v = input.value.trim(); if (!v) return; localStorage.setItem(TOKEN_KEY, v); load(); } }, 'Guardar clave')),
      h('p.small.muted', {}, 'Mientras tanto puedes usar la base de maestros.'));
  };

  const render = (r: ExResult) => {
    const white = new Chess(fen).turn() === 'w';
    if (!r.total) { body.replaceChildren(h('p.small.muted', {}, db === 'masters' ? 'Ningún maestro ha llegado a esta posición.' : 'Nadie de tu nivel ha llegado a esta posición en Lichess.')); return; }
    const rows = r.moves.map((m) => {
      const score = pct((white ? m.white : m.black) + m.draws / 2, m.games);
      return h('button.ex-move', { onclick: () => opts.onPlay(m.san), title: `Puntuación para quien mueve: ${score} %` },
        h('b.ex-san', { html: figurine(escapeHtml(m.san)) }),
        h('span.ex-share', {}, m.games && pct(m.games, r.total) === 0 ? '<1 %' : `${pct(m.games, r.total)} %`),
        h('span.ex-bar', { 'aria-label': `Blancas ${pct(m.white, m.games)} %, tablas ${pct(m.draws, m.games)} %, negras ${pct(m.black, m.games)} %` },
          h('i.w', { style: `width:${pct(m.white, m.games)}%` }, pct(m.white, m.games) >= 12 ? `${pct(m.white, m.games)}` : ''),
          h('i.d', { style: `width:${pct(m.draws, m.games)}%` }, pct(m.draws, m.games) >= 12 ? `${pct(m.draws, m.games)}` : ''),
          h('i.b', { style: `width:${pct(m.black, m.games)}%` }, pct(m.black, m.games) >= 12 ? `${pct(m.black, m.games)}` : '')),
        h('span.ex-n', {}, fmtN(m.games)));
    });
    body.replaceChildren(
      h('p.small.muted.ex-total', {}, `${fmtN(r.total)} partidas ${db === 'masters' ? 'de maestros' : `de jugadores de ${bandLabel(bandsFor(opts.elo()))} en Lichess`}. Barra: blancas · tablas · negras (%).`),
      h('div.ex-list', {}, ...rows),
      db === 'lichess' ? h('button.link.small.ex-forget', { onclick: () => { localStorage.removeItem(TOKEN_KEY); load(); } }, 'Quitar la clave de Lichess') : '');
  };

  const load = () => {
    if (!open || !fen) return;
    clearTimeout(timer);
    const my = ++seq;
    if (db === 'lichess' && !lichessToken()) { body.replaceChildren(tokenBox()); return; }
    body.classList.add('loading');
    timer = window.setTimeout(async () => {
      try {
        const r = await explore(fen, db, opts.elo());
        if (my === seq) render(r);
      } catch (e) {
        if (my === seq) body.replaceChildren(h('p.small.ex-error', {}, (e as Error).message),
          db === 'lichess' ? h('button.link.small.ex-forget', { onclick: () => { localStorage.removeItem(TOKEN_KEY); load(); } }, 'Quitar la clave de Lichess') : '');
      } finally { if (my === seq) body.classList.remove('loading'); }
    }, 250);
  };

  drawChips();
  return {
    el,
    update(f: string) { if (f === fen) return; fen = f; load(); },
    refreshLevel() { drawChips(); },
  };
}
