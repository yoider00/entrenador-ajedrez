// Diagnóstico completo: un perfil de tu juego por áreas, sacado de todo lo que has hecho en la app
// y del análisis de tus partidas, con la prioridad de entrenamiento y por qué.
import { Chess } from 'chess.js';
import { endgameProgress } from './endgames';
import { LESSONS } from '../endgames/lessons';
import { get } from '../store';
import type { Mount } from '../main';
import { h } from '../ui';
import { Engine } from '../engine';
import { addCard } from '../srs';
import { openGuided } from './guided';
import { db } from '../db';
import { activity, type Activity } from '../history';
import { themeName, THEMES } from './tactics';
import { figurine, escapeHtml } from '../notation';
import { myGames, gamePgn } from '../games/games';
import {
  analyzePending, diagReports, needsDiag, summarize, rateScore, lossScore,
  type DiagGame, type Area, type GamesSummary, type ErrKind,
} from '../games/diagnosis';
import type { Phase } from '../phase';

const DAY = 86_400_000;
const MAX_GAMES = 25;
const pct = (ok: number, n: number) => `${Math.round((100 * ok) / Math.max(1, n))} %`;
const PHASE_ES: Record<Phase, string> = { opening: 'Apertura', middlegame: 'Medio juego', endgame: 'Final' };
const KIND_ES: Record<ErrKind, [string, string]> = {
  hang: ['Piezas que dejas colgando', 'Tras tu jugada el rival gana una pieza (no un peón) en el acto.'],
  missed: ['Tácticas que no ves', 'Había una captura o un jaque que ganaba y jugaste otra cosa.'],
  positional: ['Errores de posición', 'Sin táctica inmediata: un plan equivocado, una casilla cedida o un cambio malo.'],
};

interface BotGame { t: number; pgn: string; result: string; elo: number; side: 'white' | 'black'; why: string }

/** Tus partidas recientes, de la app y las importadas, en un formato común. */
async function collectGames(): Promise<DiagGame[]> {
  const bot: BotGame[] = (await get('bot-games')) ?? [];
  const out: DiagGame[] = [];
  for (const g of bot) {
    const c = new Chess();
    try { c.loadPgn(g.pgn); } catch { continue; }
    if (c.history().length < 10) continue;
    const s = g.result === '1/2-1/2' ? 0.5 : (g.result === '1-0') === (g.side === 'white') ? 1 : 0;
    out.push({ id: `bot:${g.t}`, source: 'bot', me: g.side, sans: c.history(), score: s, date: g.t, label: `Contra el bot de ${g.elo}`, pgn: g.pgn });
  }
  for (const g of await myGames()) {
    if (g.sans.length < 10) continue;
    out.push({ id: `my:${g.id}`, source: 'import', me: g.me, sans: g.sans, score: g.score, date: g.date, label: `${g.white} – ${g.black}`, pgn: gamePgn(g) });
  }
  return out.sort((a, b) => b.date - a.date).slice(0, MAX_GAMES);
}

function tally(items: Activity[], keys: (a: Activity) => string[]) {
  const m = new Map<string, [number, number]>();
  for (const a of items) for (const k of keys(a)) { const v = m.get(k) ?? [0, 0]; v[1]++; if (a.ok) v[0]++; m.set(k, v); }
  return m;
}
const avg = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x !== null); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null; };

/** Calcula las seis áreas. Cada una dice de qué datos sale y cuánto se fía. */
function buildAreas(hist: Activity[], rating: number, rec: Record<string, number>, gs: GamesSummary, bot: { games: number; pts: number; perf: number | null }): Area[] {
  const recent = hist.filter((a) => a.t >= Date.now() - 90 * DAY);
  const puzzles = recent.filter((a) => a.kind === 'puzzle');
  const pOk = puzzles.filter((a) => a.ok).length;
  const byPhase = tally(puzzles, (a) => (a.phase ? [a.phase] : []));
  const themes = [...tally(puzzles, (a) => (a.themes ?? []).filter((t) => THEMES[t] && !['opening', 'middlegame', 'endgame'].includes(t)))]
    .filter(([, [, n]]) => n >= 4).sort((a, b) => a[1][0] / a[1][1] - b[1][0] / b[1][1]);
  const drills = recent.filter((a) => a.kind === 'practice' && a.opening && a.phase === 'opening');
  const plans = recent.filter((a) => a.kind === 'practice' && a.opening && a.phase === 'middlegame');
  const okN = (xs: Activity[]) => xs.filter((a) => a.ok).length;
  const hasGames = gs.games >= 3;
  const gm = (p: Phase) => (hasGames && gs.moves[p] >= 15 ? lossScore(gs.lossPct[p]) : null);
  const gameLine = (p: Phase) => (hasGames && gs.moves[p] >= 15 ? [`En tus partidas pierdes de media un ${gs.lossPct[p].toFixed(1)} % de probabilidad de ganar por jugada en ${PHASE_ES[p].toLowerCase()} (${gs.errRate[p].toFixed(1)} errores cada 40 jugadas).`] : []);

  // Solo es «flojo» si está por debajo de tu media y del 75 %: con un único tema medido no hay con qué comparar.
  const overall = puzzles.length ? pOk / puzzles.length : 0;
  const weakTheme = themes.find(([, [ok, n]]) => ok / n < Math.min(0.75, overall));
  const tactics: Area = {
    id: 'tactics', es: 'Táctica',
    score: puzzles.length >= 10 ? avg([Math.max(0, Math.min(100, (rating - 600) / 18)), rateScore(pOk, puzzles.length)]) : null,
    evidence: [
      `Puntuación de táctica: ${rating}.`,
      ...(puzzles.length ? [`Aciertas el ${pct(pOk, puzzles.length)} de ${puzzles.length} problemas en los últimos 90 días.`] : []),
      ...(weakTheme ? [`Tu tema más flojo: ${themeName(weakTheme[0]).toLowerCase()} (${pct(weakTheme[1][0], weakTheme[1][1])}).`] : []),
      ...(hasGames && gs.kinds.missed ? [`En tus partidas se te escaparon ${gs.kinds.missed} golpes tácticos.`] : []),
    ],
    advice: weakTheme ? `Haz series cortas de ${themeName(weakTheme[0]).toLowerCase()} hasta pasar del 70 % de acierto; luego mezcla temas.` : 'Resuelve problemas a diario: 15 minutos cada día rinden más que una sesión larga a la semana.',
    action: { label: weakTheme ? `Entrenar ${themeName(weakTheme[0]).toLowerCase()}` : 'Ir a Táctica', view: 'tactics', params: weakTheme ? { theme: weakTheme[0] } : {} },
    confidence: Math.min(1, puzzles.length / 60),
  };

  const lineS = rec.line ? Math.min(100, (rec.line / 14) * 100) : null;
  const memS = rec.memoryTried >= 3 ? rateScore(rec.memory, rec.memoryTried) : null;
  const coordS = rec.coords ? Math.min(100, (rec.coords / 30) * 100) : null;
  const hangShare = hasGames && gs.errors ? gs.kinds.hang / gs.errors : null;
  const calc: Area = {
    id: 'calc', es: 'Cálculo y visualización',
    score: avg([lineS, memS, coordS, hangShare !== null ? Math.round(100 - hangShare * 100) : null]),
    evidence: [
      ...(rec.line ? [`Sigues líneas de memoria de hasta ${rec.line} jugadas.`] : []),
      ...(rec.memoryTried ? [`Resuelves sin mirar ${rec.memory} de ${rec.memoryTried} problemas de memoria.`] : []),
      ...(rec.coords ? [`Récord de coordenadas: ${rec.coords} casillas en 30 segundos.`] : []),
      ...(hangShare !== null ? [`El ${Math.round(hangShare * 100)} % de tus errores en partidas son piezas que dejas colgando: señal de que no revisas las respuestas del rival.`] : []),
    ],
    advice: 'Antes de cada jugada, pregúntate qué captura, jaque o amenaza tiene el rival después. Para entrenar la cabeza, alarga poco a poco las líneas que sigues de memoria.',
    action: { label: 'Ir a Visualizar', view: 'visual' },
    confidence: Math.min(1, ((rec.line ? 1 : 0) + (rec.memoryTried >= 3 ? 1 : 0) + (rec.coords ? 1 : 0) + (hasGames ? 1 : 0)) / 3),
  };

  const openings: Area = {
    id: 'openings', es: 'Aperturas',
    score: avg([gm('opening'), drills.length >= 3 ? rateScore(okN(drills), drills.length) : null]),
    evidence: [
      ...gameLine('opening'),
      ...(drills.length ? [`Repasas variantes sin fallos en el ${pct(okN(drills), drills.length)} de ${drills.length} intentos.`] : []),
    ],
    advice: 'Repasa las variantes de tu repertorio donde fallas y, sobre todo, entiende el plan de cada una: la teoría de memoria sin plan se olvida.',
    action: { label: 'Ir a Mi repertorio', view: 'repertoire' },
    confidence: Math.min(1, (gs.moves.opening / 100) + drills.length / 20),
  };

  const mpz = byPhase.get('middlegame');
  const middle: Area = {
    id: 'middle', es: 'Medio juego y planes',
    score: avg([gm('middlegame'), plans.length >= 3 ? rateScore(okN(plans), plans.length) : null, mpz && mpz[1] >= 8 ? rateScore(mpz[0], mpz[1]) : null]),
    evidence: [
      ...gameLine('middlegame'),
      ...(plans.length ? [`Encuentras la jugada de plan a la primera en el ${pct(okN(plans), plans.length)} de ${plans.length} ejercicios.`] : []),
      ...(mpz ? [`Problemas de medio juego: ${pct(mpz[0], mpz[1])} de acierto.`] : []),
    ],
    advice: 'Aprende las estructuras de peones de tus aperturas y entrena sus planes: en el medio juego se decide la mayoría de las partidas entre aficionados.',
    action: { label: 'Entrenar planes', view: 'openings', params: { filter: 'middle' } },
    confidence: Math.min(1, gs.moves.middlegame / 150 + plans.length / 20 + (mpz?.[1] ?? 0) / 60),
  };

  const epz = byPhase.get('endgame');
  // Entrenador de finales: lecciones intentadas, superadas y superadas sin fallos.
  const eprog = endgameProgress();
  const eTried = LESSONS.filter((l) => eprog[l.id]?.tries).length;
  const eDone = LESSONS.filter((l) => eprog[l.id]?.done).length;
  const eClean = LESSONS.filter((l) => eprog[l.id]?.clean).length;
  const eScore = eTried >= 3 ? Math.round((100 * (0.7 * eDone + 0.3 * eClean)) / eTried) : null;
  const endgame: Area = {
    id: 'endgame', es: 'Finales',
    score: avg([gm('endgame'), epz && epz[1] >= 8 ? rateScore(epz[0], epz[1]) : null, eScore]),
    evidence: [
      ...gameLine('endgame'),
      ...(epz ? [`Problemas de final: ${pct(epz[0], epz[1])} de acierto en ${epz[1]}.`] : []),
      ...(eTried ? [`Entrenador de finales: ${eDone} de ${LESSONS.length} superadas (${eClean} sin fallos).`] : []),
    ],
    advice: eDone < LESSONS.length
      ? 'Aprende los finales clave (mates básicos, rey y peón, Lucena, Philidor) en el entrenador de finales: dan puntos fáciles en posiciones que otros no saben ganar.'
      : 'Ya dominas los finales clave: sigue con problemas de final para aplicarlos en posiciones nuevas.',
    action: eDone < LESSONS.length ? { label: 'Entrenar finales', view: 'endgames', params: {} } : { label: 'Problemas de final', view: 'tactics', params: { phase: 'endgame' } },
    confidence: Math.min(1, gs.moves.endgame / 60 + (epz?.[1] ?? 0) / 40 + eTried / 10),
  };

  const conv = gs.hadWin >= 2 ? Math.round(100 * (1 - gs.wasted / gs.hadWin)) : null;
  const practical: Area = {
    id: 'practical', es: 'Juego práctico',
    score: avg([bot.games >= 3 ? rateScore(bot.pts, bot.games) : null, conv]),
    evidence: [
      ...(bot.games ? [`Contra el bot: ${bot.pts} de ${bot.games} puntos${bot.perf ? `, rendimiento estimado ${bot.perf}` : ''}.`] : []),
      ...(gs.hadWin ? [`Estuviste ganando en ${gs.hadWin} partidas y no ganaste ${gs.wasted}.`] : []),
      ...(gs.hadLoss ? [`Estuviste perdido en ${gs.hadLoss} y salvaste algo en ${gs.saved}.`] : []),
      ...(gs.firstErr !== null ? [`Tu primer error grave llega de media en la jugada ${Math.floor(gs.firstErr / 2) + 1}.`] : []),
    ],
    advice: conv !== null && conv < 70 ? 'Cuando vayas ganando, simplifica: cambia piezas, no abras tu rey y busca la jugada segura antes que la brillante.' : 'Juega partidas lentas contra el bot un poco por encima de tu nivel y revísalas siempre al terminar.',
    action: { label: 'Ir a Jugar', view: 'play' },
    confidence: Math.min(1, (bot.games + gs.games) / 10),
  };
  return [tactics, calc, openings, middle, endgame, practical];
}

export const mountDiagnosis: Mount = (el, nav) => {
  let alive = true;
  let engine: Engine | null = null;
  const render = async () => {
    const [hist, state, games, reps, bot] = await Promise.all([activity(), db.puzzleState(), collectGames(), diagReports(), get('bot-games') as Promise<BotGame[] | undefined>]);
    if (!alive) return;
    const rec: Record<string, number> = { coords: 0, line: 0, memory: 0, memoryTried: 0, ...JSON.parse(localStorage.getItem('visual.records') ?? '{}') };
    const gs = summarize(games, reps);
    const botList = (bot ?? []).slice(-30);
    const botPts = botList.reduce((s, g) => s + (g.result === '1/2-1/2' ? 0.5 : (g.result === '1-0') === (g.side === 'white') ? 1 : 0), 0);
    const perf = botList.length >= 3 ? Math.round(botList.reduce((s, g) => s + g.elo, 0) / botList.length + 400 * (2 * botPts - botList.length) / botList.length) : null;
    const rating = Math.round(state.rating);
    const areas = buildAreas(hist, rating, rec, gs, { games: botList.length, pts: botPts, perf });
    const scored = areas.filter((a) => a.score !== null && a.confidence >= 0.25).sort((a, b) => a.score! - b.score!);
    const pending = games.filter((g) => needsDiag(g, reps));

    // Nivel de juego estimado: precisión en partidas > rendimiento contra el bot > táctica.
    const level = gs.elo !== null ? { v: gs.elo, from: `según la precisión de tus jugadas en ${gs.games} partidas analizadas` }
      : perf !== null ? { v: perf, from: `según tus resultados contra el bot (${botList.length} partidas)` }
      : { v: Math.max(600, rating - 150), from: 'calculado a partir de tu puntuación de táctica (juega y analiza partidas para afinarlo)' };

    const bar = (a: Area) => h('div.dg-area', { class: a.score === null ? 'none' : '' },
      h('div.dg-area-head', {}, h('b', {}, a.es), h('span', {}, a.score === null ? 'faltan datos' : `${a.score}`)),
      h('div.dg-track', {}, h('div', { style: `width:${a.score ?? 0}%`, class: a.score === null ? '' : a.score < 45 ? 'low' : a.score < 65 ? 'mid' : 'high' })),
      a.score !== null && a.confidence < 0.5 ? h('span.small.muted', {}, 'Con pocos datos todavía: tómalo como orientación.') : '');

    const prioCard = (a: Area, i: number) => h('div.dg-prio', {},
      h('span.dg-n', {}, String(i + 1)),
      h('div', {}, h('b', {}, `${a.es} (${a.score})`), h('p', {}, a.advice),
        h('ul.dg-ev', {}, ...a.evidence.map((e) => h('li', {}, e)))),
      h(i === 0 ? 'button.primary' : 'button', { onclick: () => nav.go(a.action.view as any, { ...(a.action.params ?? {}) }) }, a.action.label));

    const progress = h('p.small.muted');
    const analyzeBtn = h('button.primary', {
      onclick: async () => {
        analyzeBtn.setAttribute('disabled', '');
        engine ??= new Engine();
        await analyzePending(games, engine, () => alive, (d, t) => { progress.textContent = t ? `Analizando con el motor: ${d} de ${t} partidas…` : ''; });
        if (alive) render();
      },
    }, `Analizar ${pending.length} ${pending.length === 1 ? 'partida' : 'partidas'}`);

    const kindRows = (Object.keys(KIND_ES) as ErrKind[]).map((k) => {
      const n = gs.kinds[k];
      return h('div.dg-kind', {}, h('div.dg-area-head', {}, h('b', {}, KIND_ES[k][0]), h('span', {}, gs.errors ? `${n} (${Math.round((100 * n) / gs.errors)} %)` : '0')),
        h('div.dg-track', {}, h('div.mid', { style: `width:${gs.errors ? (100 * n) / gs.errors : 0}%` })), h('span.small.muted', {}, KIND_ES[k][1]));
    });

    el.replaceChildren(h('section.shelf.dg-view', {},
      h('header.shelf-head', {}, h('div', {},
        h('button.ghost.back', { onclick: () => nav.go('progress') }, '‹ Progreso'),
        h('h1', {}, 'Diagnóstico'),
        h('p', {}, 'Todo lo que la app sabe de tu juego, en un solo sitio: tácticas, cálculo, aperturas, planes, finales y tus partidas analizadas con el motor. Cuantos más datos, más fiable.'))),

      h('div.dg-top', {},
        h('div.dg-card.dg-level', {}, h('span.small.muted', {}, 'Nivel de juego estimado'), h('b', {}, String(level.v)), h('span.small.muted', {}, level.from)),
        h('div.dg-card', {}, h('h2', {}, 'Tu perfil'), h('div.dg-areas', {}, ...areas.map(bar)))),

      h('div.dg-card', {},
        h('h2', {}, 'Qué entrenar ahora'),
        scored.length ? h('div.dg-prios', {}, ...scored.slice(0, 3).map(prioCard))
          : h('p.muted', {}, 'Todavía no hay datos suficientes. Resuelve unos problemas de Táctica, juega un par de partidas en Jugar y vuelve aquí.'),
        scored.length >= 4 ? h('p.small.muted', {}, `Tus puntos fuertes: ${scored.slice(-2).reverse().map((a) => `${a.es.toLowerCase()} (${a.score})`).join(' y ')}.`) : ''),

      h('div.dg-card', {},
        h('h2', {}, 'Tus partidas'),
        h('p.small.muted', {}, games.length
          ? `Se analizan tus últimas ${MAX_GAMES} partidas como máximo: las que juegas en Jugar y las que importaste en Mi repertorio. Llevas ${gs.games} de ${games.length} analizadas.`
          : 'Aún no hay partidas. Juega contra el bot en Jugar o importa las tuyas desde Mi repertorio.'),
        pending.length ? h('div.c-actions', {}, analyzeBtn, progress) : '',
        gs.games ? h('div.dg-games', {},
          h('div', {}, h('h3', {}, 'Tipos de error'), ...kindRows),
          h('div', {}, h('h3', {}, 'Por fase'),
            h('table.dg-table', {}, h('tr', {}, h('th', {}, ''), h('th', {}, 'Jugadas'), h('th', {}, 'Pérdida media'), h('th', {}, 'Errores / 40')),
              ...(['opening', 'middlegame', 'endgame'] as Phase[]).map((p) => h('tr', {}, h('td', {}, PHASE_ES[p]), h('td', {}, String(gs.moves[p])),
                h('td', {}, gs.moves[p] ? `${gs.lossPct[p].toFixed(1)} %` : '—'), h('td', {}, gs.moves[p] ? gs.errRate[p].toFixed(1) : '—')))),
            h('p.small.muted', {}, 'Pérdida media: cuánta probabilidad de ganar regalas por jugada. Por debajo del 3 % es juego de club fuerte.'))) : '',
        gs.worst.length ? h('div', {}, h('div.dg-worst-head', {}, h('h3', {}, 'Tus errores más caros'),
            h('div.dg-worst-actions', {},
              h('button', { onclick: async (e: Event) => {
                const b = e.target as HTMLButtonElement; b.disabled = true;
                let n = 0;
                for (const { game, err } of gs.worst) {
                  const c = new Chess(); for (const s of game.sans.slice(0, err.ply)) c.move(s);
                  if (!err.best) continue;
                  const m = new Chess(c.fen()).move(err.best);
                  await addCard(c.fen(), [m.from + m.to + (m.promotion ?? '')], 'Tus errores');
                  n++;
                }
                b.textContent = `${n} ${n === 1 ? 'posición añadida' : 'posiciones añadidas'} al repaso`;
                nav.refreshBadge();
              } }, 'Pasar estos errores a mi Repaso'),
              h('button', { onclick: () => openGuided(nav, gs.worst[0].game, { view: 'diagnosis', params: { rail: 'progress' } }, 'progress') }, 'Revisión guiada de la partida con el peor error'))),
          h('div.dg-worst', {}, ...gs.worst.map(({ game, err }) => h('button.dg-err', { onclick: () => nav.go('analysis', { pgn: game.pgn, ply: err.ply, rail: 'progress' }) },
            h('b', { html: `${Math.floor(err.ply / 2) + 1}${err.ply % 2 ? '…' : '.'}${figurine(escapeHtml(err.san))}` }),
            h('span', { html: err.best ? `mejor era ${figurine(escapeHtml(err.best))}` : '' }),
            h('span.small.muted', {}, `${game.label} · ${KIND_ES[err.kind][0].toLowerCase()} · −${Math.round(err.loss * 100)} %`))))) : ''),

      h('details.dg-card.dg-how', {}, h('summary', {}, 'Cómo se calcula'),
        h('p.small', {}, 'Cada área va de 0 a 100 y mezcla lo que haya disponible: tu acierto en los ejercicios de la app (últimos 90 días) y la precisión de tus jugadas en partidas, medida con Stockfish como la probabilidad de ganar que pierdes en cada jugada.'),
        h('p.small', {}, 'El nivel estimado usa la misma tabla con la que se calibró el bot de Jugar: pérdida media en posiciones igualadas → Elo. Es una estimación con un margen de unos ±200 puntos, no un Elo oficial.'),
        h('p.small', {}, 'Las prioridades son las áreas con la puntuación más baja entre las que tienen datos suficientes.'))));
  };
  el.replaceChildren(h('section.shelf', {}, h('p.muted', {}, 'Preparando tu diagnóstico…')));
  render();
  return () => { alive = false; engine?.destroy(); };
};
