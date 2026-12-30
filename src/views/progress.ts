// Progreso: plan del día hecho a medida y gráficos de lo entrenado.
import type { Mount, Nav } from '../main';
import { db } from '../db';
import { h } from '../ui';
import { dueCards } from '../srs';
import { activity, dayStart, levelTests, type Activity, type LevelTest } from '../history';
import { phaseLabel, phaseOfFen, type Phase } from '../phase';
import { THEMES, themeName, levelName } from './tactics';
import { loadOpenings } from '../openings/data';

const DAY = 86_400_000;
const PHASE_LIST: Phase[] = ['opening', 'middlegame', 'endgame'];
const pct = (ok: number, n: number) => `${Math.round((ok / n) * 100)} %`;
const dateEs = (t: number) => new Date(t).toLocaleDateString('es', { day: 'numeric', month: 'short' });

export interface PlanItem { title: string; why: string; done: number; goal: number; label: string; go: () => void }

/** Aciertos e intentos agrupados por una clave. */
function tally<T>(items: T[], keys: (x: T) => string[], ok: (x: T) => boolean) {
  const m = new Map<string, [number, number]>();
  for (const x of items) for (const k of keys(x)) {
    const v = m.get(k) ?? [0, 0];
    v[1]++; if (ok(x)) v[0]++;
    m.set(k, v);
  }
  return m;
}

/** El punto más flojo: la clave con menos acierto entre las que tienen intentos suficientes. */
function weakest(m: Map<string, [number, number]>, min: number) {
  let best: { k: string; ok: number; n: number } | null = null;
  for (const [k, [ok, n]] of m) if (n >= min && (!best || ok / n < best.ok / best.n)) best = { k, ok, n };
  return best;
}

export async function buildPlan(nav: Nav, hist: Activity[], rating: number, tests: LevelTest[]): Promise<PlanItem[]> {
  const today = dayStart(Date.now());
  const todays = hist.filter((a) => a.t >= today);
  const items: PlanItem[] = [];

  // 1. Repaso: lo que toca hoy.
  const due = dueCards(await db.cards()).length;
  const reviewed = todays.filter((a) => a.kind === 'review').length;
  if (due || reviewed) items.push({
    title: 'Repasa tus posiciones pendientes', why: 'Lo que fallaste vuelve justo antes de que lo olvides.',
    done: reviewed, goal: reviewed + due, label: 'Ir al repaso', go: () => nav.go('review'),
  });

  // 2. Táctica: el tema o la fase donde más fallas.
  const goal = rating < 1200 ? 15 : rating < 1800 ? 12 : 10;
  const puzzles = hist.filter((a) => a.kind === 'puzzle').slice(-400);
  const theme = weakest(tally(puzzles, (a) => (a.themes ?? []).filter((t) => t && THEMES[t] && !PHASE_LIST.includes(t as Phase)), (a) => a.ok), 4);
  const phase = weakest(tally(puzzles, (a) => (a.phase ? [a.phase] : []), (a) => a.ok), 5);
  const lastTest = tests[tests.length - 1];
  const testPhase = lastTest ? PHASE_LIST.filter((p) => lastTest.byPhase[p][1]).sort((a, b) => lastTest.byPhase[a][0] / lastTest.byPhase[a][1] - lastTest.byPhase[b][0] / lastTest.byPhase[b][1])[0] : undefined;
  if (theme && theme.ok / theme.n < 0.85) {
    items.push({
      title: `${goal} problemas de ${themeName(theme.k).toLowerCase()}`, why: `Es tu tema más flojo: aciertas el ${pct(theme.ok, theme.n)} (${theme.n} intentos).`,
      done: todays.filter((a) => a.kind === 'puzzle' && a.themes?.includes(theme.k)).length, goal, label: 'Entrenar', go: () => nav.go('tactics', { theme: theme.k, phase: '' }),
    });
  } else {
    const p = (phase && phase.ok / phase.n < 0.85 ? phase.k : testPhase) as Phase | undefined;
    items.push({
      title: p ? `${goal} problemas de ${phaseLabel(p).toLowerCase()}` : `${goal} problemas de táctica`,
      why: p && phase?.k === p ? `En ${phaseLabel(p).toLowerCase()} aciertas el ${pct(phase.ok, phase.n)}.` : p ? `Es la fase en la que más fallaste en el test de nivel.` : 'Problemas cerca de tu puntuación, de todos los temas.',
      done: todays.filter((a) => a.kind === 'puzzle' && (!p || a.phase === p)).length, goal, label: 'Entrenar',
      go: () => nav.go('tactics', { phase: p ?? '', theme: '' }),
    });
  }

  // 3. Libros: la fase que menos dominas (o la que menos practicas).
  const studies = (await db.books()).flatMap((b) => b.chapters.flatMap((c) => c.studies)).filter((s) => s.pendingText === undefined && s.moves.length > 0);
  const avail = new Map<Phase, number>();
  for (const s of studies) { const p = phaseOfFen(s.fen); avail.set(p, (avail.get(p) ?? 0) + 1); }
  if (avail.size) {
    const book = hist.filter((a) => a.kind === 'practice' && !a.opening && a.t >= Date.now() - 30 * DAY);
    const per = tally(book, (a) => (a.phase && avail.has(a.phase) ? [a.phase] : []), (a) => a.ok);
    const w = weakest(per, 3);
    const p = (w && w.ok / w.n < 0.8 ? w.k : [...avail.keys()].sort((a, b) => (per.get(a)?.[1] ?? 0) - (per.get(b)?.[1] ?? 0))[0]) as Phase;
    const n = Math.min(5, avail.get(p)!);
    items.push({
      title: `${n} ${n === 1 ? 'posición' : 'posiciones'} de ${phaseLabel(p).toLowerCase()} de tus libros`,
      why: w?.k === p ? `En tus libros aciertas el ${pct(w.ok, w.n)} de las posiciones de ${phaseLabel(p).toLowerCase()}.` : `Es la fase que menos has practicado este mes.`,
      done: todays.filter((a) => a.kind === 'practice' && !a.opening && a.phase === p).length, goal: n, label: 'Practicar', go: () => nav.go('practice', { phase: p }),
    });
  }

  // 4. Aperturas: la línea que hace más tiempo que no repasas.
  const ops = hist.filter((a) => a.kind === 'practice' && a.opening);
  const last = new Map<string, number>();
  for (const a of ops) last.set(a.opening!, a.t);
  const doneOp = todays.filter((a) => a.kind === 'practice' && a.opening).length;
  if (last.size) {
    const [key] = [...last].sort((a, b) => a[1] - b[1])[0];
    const fam = (await loadOpenings().catch(() => [])).find((f) => f.key === key);
    items.push({
      title: `Repasa la ${fam?.es ?? key}`, why: `Hace ${Math.max(1, Math.round((Date.now() - last.get(key)!) / DAY))} días que no la practicas.`,
      done: Math.min(doneOp, 1), goal: 1, label: 'Abrir', go: () => nav.go('openings', { family: key }),
    });
  } else {
    items.push({
      title: 'Empieza tu repertorio de aperturas', why: rating < 1400 ? 'Para empezar: la Italiana con blancas y 1…e5 con negras.' : 'Elige una apertura y practica su línea principal con tu bando.',
      done: Math.min(doneOp, 1), goal: 1, label: 'Ver aperturas', go: () => nav.go('openings', rating < 1400 ? { family: 'Italian Game' } : {}),
    });
  }
  return items;
}

// ── Gráficos (SVG sencillo con los colores de la app) ─────────────────

const NS = 'http://www.w3.org/2000/svg';
function svg(tag: string, attrs: Record<string, string | number>, ...kids: (SVGElement | string)[]) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  for (const k of kids) e.append(k);
  return e;
}

/** Línea de la puntuación de táctica. */
function ratingChart(points: { t: number; r: number }[], W: number) {
  const H = 200, L = 44, R = 16, T = 14, B = 26;
  const rs = points.map((p) => p.r);
  const lo = Math.floor((Math.min(...rs) - 20) / 50) * 50, hi = Math.ceil((Math.max(...rs) + 20) / 50) * 50;
  const x = (i: number) => L + (i / Math.max(1, points.length - 1)) * (W - L - R);
  const y = (r: number) => T + (1 - (r - lo) / (hi - lo)) * (H - T - B);
  const step = Math.max(50, Math.ceil((hi - lo) / 4 / 50) * 50);
  const grid: SVGElement[] = [];
  for (let v = lo; v <= hi; v += step) grid.push(
    svg('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'ch-grid' }),
    svg('text', { x: L - 8, y: y(v) + 4, 'text-anchor': 'end', class: 'ch-axis' }, String(v)));
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.r).toFixed(1)}`).join(' ');
  const lastP = points[points.length - 1];
  const hits = points.map((p, i) => svg('circle', { cx: x(i), cy: y(p.r), r: 7, class: 'ch-hit' }, svg('title', {}, `${dateEs(p.t)}: ${p.r}`)));
  return svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': `Puntuación de táctica: de ${points[0].r} a ${lastP.r}` },
    ...grid,
    svg('path', { d, class: 'ch-line' }),
    svg('circle', { cx: x(points.length - 1), cy: y(lastP.r), r: 4.5, class: 'ch-dot' }),
    svg('text', { x: L, y: H - 6, class: 'ch-axis' }, dateEs(points[0].t)),
    svg('text', { x: W - R, y: H - 6, 'text-anchor': 'end', class: 'ch-axis' }, dateEs(lastP.t)),
    ...hits);
}

/** Barras: ejercicios por día en las últimas cuatro semanas. */
function activityChart(hist: Activity[], W: number) {
  const days = 28, H = 150, L = 30, R = 8, T = 12, B = 24;
  const start = dayStart(Date.now()) - (days - 1) * DAY;
  const counts = Array.from({ length: days }, () => 0);
  for (const a of hist) if (a.t >= start) counts[Math.min(days - 1, Math.floor((dayStart(a.t) - start) / DAY + 0.5))]++;
  const max = Math.max(4, ...counts);
  const top = Math.ceil(max / 4) * 4;
  const bw = (W - L - R) / days;
  const y = (v: number) => T + (1 - v / top) * (H - T - B);
  const kids: SVGElement[] = [];
  for (const v of [0, top / 2, top]) kids.push(svg('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'ch-grid' }), svg('text', { x: L - 6, y: y(v) + 4, 'text-anchor': 'end', class: 'ch-axis' }, String(v)));
  counts.forEach((c, i) => {
    const x0 = L + i * bw + 2, w = bw - 4, t = start + i * DAY;
    const g = svg('g', {}, svg('title', {}, `${dateEs(t)}: ${c} ${c === 1 ? 'ejercicio' : 'ejercicios'}`));
    g.append(svg('rect', { x: x0, y: T, width: w, height: H - T - B, class: 'ch-hit' }));
    if (c) { const hgt = y(0) - y(c); g.append(svg('path', { d: `M${x0},${y(0)} v${-(hgt - 3)} q0,-3 3,-3 h${w - 6} q3,0 3,3 v${hgt - 3} z`, class: 'ch-bar' })); }
    kids.push(g);
  });
  kids.push(svg('text', { x: L, y: H - 6, class: 'ch-axis' }, dateEs(start)), svg('text', { x: W - R, y: H - 6, 'text-anchor': 'end', class: 'ch-axis' }, 'hoy'));
  return svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': `Ejercicios por día en las últimas cuatro semanas: ${counts.reduce((a, b) => a + b, 0)} en total` }, ...kids);
}

/** Contenedor que dibuja el gráfico al ancho real (el texto no se escala) y lo rehace si cambia. */
function fitted(draw: (w: number) => SVGElement) {
  const box = h('div.chart-box');
  let last = 0;
  const ro = new ResizeObserver(() => {
    const w = Math.round(box.clientWidth);
    if (w && w !== last) { last = w; box.replaceChildren(draw(w)); }
  });
  ro.observe(box);
  return box;
}

/** Filas con barra de acierto (texto y porcentaje siempre visibles). */
function rateRows(rows: { label: string; ok: number; n: number }[], empty: string) {
  if (!rows.length) return h('p.small.muted', {}, empty);
  return h('div.pg-rates', {}, ...rows.map((r) => h('div.pg-rate', { title: `${r.ok} de ${r.n}` },
    h('span.pg-rl', {}, r.label),
    h('div.pg-track', {}, h('div', { style: `width:${(r.ok / r.n) * 100}%` })),
    h('b', {}, pct(r.ok, r.n)), h('span.small.muted', {}, String(r.n)))));
}

export const mountProgress: Mount = (el, nav) => {
  let alive = true;
  el.replaceChildren(h('section.shelf', {}, h('p.muted', {}, 'Calculando tu progreso…')));
  (async () => {
    const [hist, tests, state, cards] = await Promise.all([activity(), levelTests(), db.puzzleState(), db.cards()]);
    if (!alive) return;
    const rating = Math.round(state.rating);
    const plan = await buildPlan(nav, hist, rating, tests);
    if (!alive) return;
    const lastTest = tests[tests.length - 1];
    const days30 = new Set(hist.filter((a) => a.t >= Date.now() - 30 * DAY).map((a) => dayStart(a.t))).size;
    const learned = cards.filter((c) => c.interval >= 21).length;

    const recent = hist.filter((a) => a.t >= Date.now() - 90 * DAY);
    const phaseRows = (kind: 'puzzle' | 'practice') => {
      const m = tally(recent.filter((a) => a.kind === kind && !a.opening), (a) => (a.phase ? [a.phase] : []), (a) => a.ok);
      return PHASE_LIST.filter((p) => m.get(p)).map((p) => ({ label: phaseLabel(p), ok: m.get(p)![0], n: m.get(p)![1] }));
    };
    const themeStats = [...tally(recent.filter((a) => a.kind === 'puzzle'), (a) => (a.themes ?? []).filter((t) => THEMES[t] && !PHASE_LIST.includes(t as Phase)), (a) => a.ok)]
      .filter(([, [, n]]) => n >= 4).map(([k, [ok, n]]) => ({ label: themeName(k), ok, n }));
    const byRate = [...themeStats].sort((a, b) => a.ok / a.n - b.ok / b.n);
    const ratingPts = hist.filter((a) => a.kind === 'puzzle' && a.rating).slice(-300).map((a) => ({ t: a.t, r: a.rating! }));

    const card = (title: string, ...body: (Node | string)[]) => h('section.pg-card', {}, h('h2', {}, title), ...body);
    const doneCount = plan.filter((p) => p.done >= p.goal).length;

    el.replaceChildren(h('section.shelf.progress-view', {},
      h('header.shelf-head', {}, h('div', {},
        h('h1', {}, 'Tu progreso'),
        h('p', {}, lastTest
          ? `Nivel ${lastTest.rating} (${levelName(lastTest.rating).toLowerCase()}) según tu test del ${dateEs(lastTest.t)}. Tu puntuación de Táctica hoy: ${rating}.`
          : `Tu puntuación de Táctica es ${rating}. Haz el test de nivel para que el plan se ajuste a ti.`)),
        h('div.pg-head-actions', {},
          h('button.primary', { onclick: () => nav.go('diagnosis', { rail: 'progress' }) }, 'Ver el diagnóstico completo'),
          h('button', { onclick: () => nav.go('tactics', { test: true }) }, lastTest ? 'Repetir el test de nivel' : 'Hacer el test de nivel'))),

      h('section.pg-plan', {},
        h('div.pg-plan-head', {}, h('h2', {}, 'Tu plan de hoy'), h('span.muted', {}, `${doneCount} de ${plan.length} hechas`)),
        h('ol.pg-items', {}, ...plan.map((p) => {
          const done = p.done >= p.goal;
          return h(`li.pg-item${done ? '.done' : ''}`, {},
            h('span.pg-check', { 'aria-hidden': 'true' }, done ? '✓' : ''),
            h('div.pg-what', {}, h('b', {}, p.title), h('span.small.muted', {}, p.why),
              h('div.pg-prog', {}, h('div.pg-track', {}, h('div', { style: `width:${Math.min(100, (p.done / p.goal) * 100)}%` })), h('span.small', {}, `${Math.min(p.done, p.goal)}/${p.goal}`))),
            h(done ? 'button.ghost' : 'button.primary', { onclick: p.go }, done ? 'Seguir' : p.label));
        }))),

      h('div.stat-row.pg-stats', {},
        h('div.stat', {}, h('b', {}, String(rating)), h('span', {}, 'puntuación de táctica')),
        h('div.stat', {}, h('b', {}, String(state.solved)), h('span', {}, 'problemas resueltos')),
        h('div.stat', {}, h('b', {}, String(days30)), h('span', {}, 'días entrenados este mes')),
        h('div.stat', {}, h('b', {}, String(learned)), h('span', {}, 'posiciones aprendidas'))),

      h('div.pg-grid', {},
        card('Puntuación de táctica', ratingPts.length >= 2 ? fitted((w) => ratingChart(ratingPts, w)) : h('p.small.muted', {}, 'La gráfica aparece cuando resuelvas un par de problemas.')),
        card('Ejercicios por día', hist.length ? fitted((w) => activityChart(hist, w)) : h('p.small.muted', {}, 'Aún no hay actividad registrada: cada problema, posición o repaso cuenta.')),
        card('Acierto por fase', h('h3.pg-sub', {}, 'Táctica'), rateRows(phaseRows('puzzle'), 'Sin problemas en los últimos 90 días.'),
          h('h3.pg-sub', {}, 'Tus libros'), rateRows(phaseRows('practice'), 'Sin posiciones de libros en los últimos 90 días.')),
        card('Temas de táctica',
          byRate.length >= 2 ? h('div', {},
            h('h3.pg-sub', {}, 'Para mejorar'), rateRows(byRate.slice(0, Math.min(4, Math.ceil(byRate.length / 2))), ''),
            h('h3.pg-sub', {}, 'Tus puntos fuertes'), rateRows(byRate.slice(-Math.min(4, Math.floor(byRate.length / 2))).reverse(), ''))
            : h('p.small.muted', {}, 'Con unos cuantos problemas de cada tema verás aquí tus puntos fuertes y flojos.')),
        tests.length ? card('Tests de nivel', h('div.pg-tests', {}, ...[...tests].reverse().slice(0, 6).map((t) =>
          h('div.pg-test', {}, h('span.muted', {}, dateEs(t.t)), h('b', {}, String(t.rating)), h('span.small.muted', {}, `${t.solved}/${t.total} aciertos`))))) : '')));
  })();
  return () => { alive = false; };
};
