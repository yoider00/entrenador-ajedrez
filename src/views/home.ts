// Inicio: primero lo que toca hoy, después dónde lo dejaste y, en una tira, cómo vas.
import { Chessground } from 'chessground';
import { Chess } from 'chess.js';
import type { Mount, Nav } from '../main';
import { db, START_FEN, type Book } from '../db';
import { get } from '../store';
import { h } from '../ui';
import { dueCards } from '../srs';
import { activity, levelTests, dayStart } from '../history';
import { buildPlan, type PlanItem } from './progress';
import { current } from '../profiles';
import { endgameProgress } from './endgames';
import { themeChosen, setTheme, theme } from '../theme';
import { LESSONS } from '../endgames/lessons';

const DAY = 86_400_000;
const playable = (b: Book) => b.chapters.reduce((n, c) => n + c.studies.filter((s) => s.pendingText === undefined && s.moves.length > 0).length, 0);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const ago = (t: number) => { const d = Math.floor((dayStart(Date.now()) - dayStart(t)) / DAY); return d <= 0 ? 'hoy' : d === 1 ? 'ayer' : `hace ${d} días`; };

function greeting() {
  const hr = new Date().getHours();
  return hr < 6 ? 'Buenas noches' : hr < 13 ? 'Buenos días' : hr < 20 ? 'Buenas tardes' : 'Buenas noches';
}

/** Días seguidos con algo entrenado, contando hoy o, si hoy aún no, desde ayer. */
function streak(days: Set<number>) {
  let d = dayStart(Date.now());
  if (!days.has(d)) d -= DAY;
  let n = 0;
  while (days.has(d)) { n++; d = dayStart(d - DAY / 2); }
  return n;
}

interface BotGame { t: number; pgn: string; result: string; elo: number; side: 'white' | 'black'; opening?: string }

export const mountHome: Mount = (el, nav) => {
  let alive = true;
  let stopBoard = () => {};
  (async () => {
    const [books, cards, pstate, hist, tests, games] = await Promise.all([db.books(), db.cards(), db.puzzleState(), activity(), levelTests(), get<BotGame[]>('bot-games')]);
    const plan = await buildPlan(nav, hist, Math.round(pstate.rating), tests);
    if (!alive) return;
    stopBoard = render(el, nav, { books, cards, rating: Math.round(pstate.rating), plan, hist: hist.map((a) => a.t), lastGame: (games ?? []).at(-1), level: tests.at(-1)?.rating });
  })();
  return () => { alive = false; stopBoard(); };
};

/** La primera vez: la app se puede poner con otros colores. */
function lookHint(nav: Nav) {
  const box = h('div.look-hint', {}, h('p', {}, 'Puedes elegir los colores de la app y del tablero.'),
    h('button', { onclick: () => nav.go('look') }, 'Elegir colores'),
    h('button.ghost', { onclick: () => { setTheme(theme()); box.remove(); } }, 'Dejar estos'));
  return box;
}

interface HomeData {
  books: Book[]; cards: Awaited<ReturnType<typeof db.cards>>; rating: number; plan: PlanItem[];
  hist: number[]; lastGame?: BotGame; level?: number;
}

function render(el: HTMLElement, nav: Nav, d: HomeData): () => void {
  const due = dueCards(d.cards);
  const pending = d.plan.filter((p) => p.done < p.goal);
  const name = current().name;
  const firstName = name === 'Perfil principal' ? '' : `, ${name.split(' ')[0]}`;

  // ── Hoy
  const planCard = (p: PlanItem, main: boolean) => {
    const done = p.done >= p.goal;
    return h(`article.today-card${main ? '.main' : ''}${done ? '.done' : ''}`, {},
      h('div.today-top', {}, h('span.today-check', { 'aria-hidden': 'true' }, done ? '✓' : ''), h('h3', {}, p.title)),
      h('p.small.muted', {}, p.why),
      h('div.pg-prog', {}, h('div.pg-track', {}, h('div', { style: `width:${Math.min(100, (p.done / p.goal) * 100)}%` })), h('span.small', {}, `${Math.min(p.done, p.goal)}/${p.goal}`)),
      h(done ? 'button.ghost' : main ? 'button.primary' : 'button', { onclick: p.go }, done ? 'Seguir' : p.label));
  };
  const firstOpen = d.plan.findIndex((p) => p.done < p.goal);
  const today = d.plan.length
    ? h('div.today-grid', {}, ...d.plan.slice(0, 3).map((p, i) => planCard(p, i === firstOpen)))
    : h('article.today-card.main', {},
        h('div.today-top', {}, h('h3', {}, 'Empieza a entrenar')),
        h('p.small.muted', {}, 'Resuelve unos problemas de táctica o practica un capítulo de tus libros. Lo que falles irá a tu repaso y el plan de cada día se ajustará a ti.'),
        h('button.primary', { onclick: () => nav.go('tactics') }, 'Resolver problemas'));
  const summary = !d.plan.length ? 'Aún no hay plan: en cuanto entrenes un poco, aquí verás qué toca cada día.'
    : pending.length ? `${plural(pending.length, 'tarea pendiente', 'tareas pendientes')} para hoy${due.length ? ` · ${plural(due.length, 'posición', 'posiciones')} de repaso` : ''}.`
    : 'Has terminado el plan de hoy. Lo que hagas ahora es extra.';

  // ── Continuar
  const cont: HTMLElement[] = [];
  const lastBook = d.books.find((b) => b.id === localStorage.getItem('lastBook')) ?? d.books.find((b) => playable(b) > 0);
  if (lastBook) cont.push(h('button.cont-card', { onclick: () => nav.go('library', { bookId: lastBook.id }) },
    lastBook.cover ? h('img.cont-cover', { src: lastBook.cover, alt: '' }) : h('span.cont-cover.blank', {}, lastBook.title.slice(0, 1)),
    h('span.cont-body', {}, h('span.small.muted', {}, 'Libro'), h('b', {}, lastBook.title), h('span.small.muted', {}, plural(playable(lastBook), 'ejercicio listo', 'ejercicios listos')))));
  let lastOp: { key: string; name: string; t: number } | null = null;
  try { lastOp = JSON.parse(localStorage.getItem('openings.last') || 'null'); } catch { /* */ }
  if (lastOp) cont.push(h('button.cont-card', { onclick: () => nav.go('openings', { family: lastOp!.key }) },
    h('span.cont-ico', { 'aria-hidden': 'true', html: '<svg class="rail-ico"><use href="#i-openings" /></svg>' }),
    h('span.cont-body', {}, h('span.small.muted', {}, 'Apertura'), h('b', {}, lastOp.name), h('span.small.muted', {}, `Estudiada ${ago(lastOp.t)}`))));
  const g = d.lastGame;
  if (g) {
    let moves = 0; try { const c = new Chess(); c.loadPgn(g.pgn); moves = Math.ceil(c.history().length / 2); } catch { /* */ }
    const score = g.result === '1/2-1/2' ? 'Tablas' : (g.result === '1-0') === (g.side === 'white') ? 'Ganaste' : 'Perdiste';
    cont.push(h('button.cont-card', { onclick: () => nav.go('play') },
      h('span.cont-ico', { 'aria-hidden': 'true', html: '<svg class="rail-ico"><use href="#i-play" /></svg>' }),
      h('span.cont-body', {}, h('span.small.muted', {}, 'Última partida'), h('b', {}, `${score} contra el bot de ${g.elo}`), h('span.small.muted', {}, `${moves} jugadas · ${ago(g.t)}`))));
  }
  const eg = endgameProgress();
  const nextLesson = LESSONS.find((l) => !eg[l.id]?.done);
  if (cont.length < 3 && nextLesson && Object.keys(eg).length) cont.push(h('button.cont-card', { onclick: () => nav.go('endgames', { lesson: nextLesson.id }) },
    h('span.cont-ico', { 'aria-hidden': 'true', html: '<svg class="rail-ico"><use href="#i-endgame" /></svg>' }),
    h('span.cont-body', {}, h('span.small.muted', {}, 'Siguiente final'), h('b', {}, nextLesson.title), h('span.small.muted', {}, `${LESSONS.filter((l) => eg[l.id]?.done).length} de ${LESSONS.length} superados`))));

  // ── Cómo vas
  const days = new Set(d.hist.map(dayStart));
  const st = streak(days);
  const month = [...days].filter((x) => x >= Date.now() - 30 * DAY).length;
  const learned = d.cards.filter((c) => c.interval >= 21).length;
  const stat = (v: string, label: string) => h('div.lvl-stat', {}, h('b', {}, v), h('span', {}, label));

  // Tablero pequeño con la próxima posición del repaso (o la de inicio).
  const heroFen = due[0]?.fen ?? START_FEN;
  const mini = h('div.today-board', { 'aria-hidden': 'true' });

  el.replaceChildren(h('section.home2', {},
    h('header.home-head', {},
      h('div', {}, h('h1', {}, `${greeting()}${firstName}`), h('p.muted', {}, summary)),
      due.length ? h('button.primary.big', { onclick: () => nav.go('review') }, `Repasar ${due.length}`) : ''),
    themeChosen() ? '' : lookHint(nav),
    h('section.home-block', {}, h('h2', {}, 'Tu entrenamiento de hoy'),
      h('div.today-wrap', {}, today, due.length ? h('button.today-board-btn', { onclick: () => nav.go('review'), title: 'Próxima posición del repaso' }, mini, h('span.small.muted', {}, 'Próxima del repaso')) : ''),
      d.plan.length > 3 ? h('button.link.today-more', { onclick: () => nav.go('progress') }, `Ver el plan completo (${d.plan.length} tareas)`) : ''),
    cont.length ? h('section.home-block', {}, h('h2', {}, 'Continuar'), h('div.cont-grid', {}, ...cont)) : '',
    h('section.home-block', {},
      h('div.section-head', {}, h('h2', {}, 'Cómo vas'), h('button.link', { onclick: () => nav.go('progress') }, 'Ver tu progreso')),
      h('div.lvl-strip', {},
        stat(String(d.rating), 'táctica'),
        d.level ? stat(String(d.level), 'nivel en el test') : '',
        stat(st ? plural(st, 'día', 'días') : '0', st ? 'seguidos entrenando' : 'de racha: entrena hoy'),
        stat(String(month), 'días este mes'),
        stat(String(learned), 'posiciones aprendidas')))));

  if (!due.length) return () => {};
  const inner = h('div.hero-board-inner');
  mini.append(inner);
  const api = Chessground(inner, { fen: heroFen, orientation: heroFen.split(' ')[1] === 'b' ? 'black' : 'white', viewOnly: true, coordinates: false, animation: { enabled: false } });
  const ro = new ResizeObserver(() => api.redrawAll());
  ro.observe(mini);
  return () => { ro.disconnect(); api.destroy(); };
}
