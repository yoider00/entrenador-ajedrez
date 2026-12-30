import { netGet } from '../net';
import { Chess } from 'chess.js';
import type { Mount, Nav } from '../main';
import { db, type Puzzle, type PuzzleState } from '../db';
import { h, toast } from '../ui';
import { addCard } from '../srs';
import { explainMove } from '../coach';
import { explainNote, moveLabel, rich } from '../coachview';
import { LineSolver } from './solver';
import { uciToMove } from '../board';
import { createMovesPanel } from '../movelist';
import { logActivity, saveLevelTest } from '../history';
import { countPhases, phaseChips, phaseLabel, puzzlePhase, type Phase, type PhaseFilter } from '../phase';

/** Lo que hay que cerrar al salir de la vista. */
type Disposable = { destroy(): void };

declare global {
  interface Window {
    desktop: {
      pickPuzzleFile(): Promise<string | null>;
      cachedPuzzleFile(): Promise<string | null>;
      downloadPuzzles(): Promise<string>;
      samplePuzzles(file: string, opts?: object): Promise<Puzzle[]>;
      openExternal(url: string): Promise<void>;
      onPuzzleProgress(cb: (p: { phase: string; done: number; total: number; lines?: number }) => void): () => void;
    };
  }
}

export const THEMES: Record<string, string> = {
  '': 'Todos los temas', mateIn1: 'Mate en 1', mateIn2: 'Mate en 2', mateIn3: 'Mate en 3', fork: 'Ataque doble', pin: 'Clavada',
  skewer: 'Enfilada', discoveredAttack: 'Ataque a la descubierta', hangingPiece: 'Pieza colgada', sacrifice: 'Sacrificio',
  deflection: 'Desviación', attraction: 'Atracción', backRankMate: 'Mate del pasillo', trappedPiece: 'Pieza atrapada',
  rookEndgame: 'Final de torres', pawnEndgame: 'Final de peones',
  promotion: 'Coronación', defensiveMove: 'Jugada defensiva', quietMove: 'Jugada tranquila', zugzwang: 'Zugzwang',
};
// Nombres del resto de temas de Lichess (no salen en el filtro, sí en cada problema).
const MORE_THEMES: Record<string, string> = {
  opening: 'Apertura', middlegame: 'Medio juego', endgame: 'Final',
  mate: 'Mate', mateIn4: 'Mate en 4', mateIn5: 'Mate en 5 o más', advantage: 'Ventaja', crushing: 'Ventaja decisiva',
  equality: 'Igualdad', short: 'Corto', long: 'Largo', veryLong: 'Muy largo', oneMove: 'Una jugada',
  kingsideAttack: 'Ataque en el flanco de rey', queensideAttack: 'Ataque en el flanco de dama', exposedKing: 'Rey expuesto',
  attackingF2F7: 'Ataque a f2/f7', advancedPawn: 'Peón avanzado', capturingDefender: 'Eliminar al defensor',
  clearance: 'Despeje', interference: 'Interferencia', intermezzo: 'Jugada intermedia', doubleCheck: 'Jaque doble',
  xRayAttack: 'Rayos X', castling: 'Enroque', enPassant: 'Captura al paso', underPromotion: 'Subpromoción',
  bishopEndgame: 'Final de alfiles', knightEndgame: 'Final de caballos', queenEndgame: 'Final de damas',
  queenRookEndgame: 'Final de dama y torre', smotheredMate: 'Mate ahogado', anastasiaMate: 'Mate de Anastasia',
  arabianMate: 'Mate árabe', bodenMate: 'Mate de Boden', doubleBishopMate: 'Mate de los dos alfiles',
  dovetailMate: 'Mate de la cola de golondrina', hookMate: 'Mate del gancho', killBoxMate: 'Mate en caja',
  vukovicMate: 'Mate de Vuković', cornerMate: 'Mate en la esquina', operaMate: 'Mate de la Ópera',
  morphysMate: 'Mate de Morphy', pillsburysMate: 'Mate de Pillsbury', triangleMate: 'Mate del triángulo',
  balestraMate: 'Mate de la ballesta', blindSwineMate: 'Mate de los cerdos ciegos', epauletteMate: 'Mate de las charreteras',
  swallowstailMate: 'Mate de la cola de golondrina', master: 'Partida de maestro', masterVsMaster: 'Maestro contra maestro',
  superGM: 'Partida de superGM', playerGames: 'Partida de jugador',
};
/** Qué significa cada tema táctico, para explicar la idea del problema. */
const THEME_LESSON: Record<string, string> = {
  fork: 'Ataque doble: una pieza ataca dos objetivos a la vez y el rival solo puede salvar uno.',
  pin: 'Clavada: la pieza atacada no puede moverse sin dejar expuesta otra más valiosa (o el rey).',
  skewer: 'Enfilada: se ataca una pieza valiosa; al apartarse, queda expuesta la que estaba detrás.',
  discoveredAttack: 'Ataque a la descubierta: al mover una pieza se abre la línea de otra que ataca.',
  discoveredCheck: 'Jaque a la descubierta: la pieza que se mueve abre un jaque y queda libre para atacar otra cosa.',
  doubleCheck: 'Jaque doble: dos piezas dan jaque a la vez y el rey está obligado a moverse.',
  hangingPiece: 'Pieza colgada: una pieza rival estaba sin defensa suficiente y se gana.',
  trappedPiece: 'Pieza atrapada: la pieza rival no tiene casillas seguras a las que huir.',
  deflection: 'Desviación: se obliga a una pieza defensora a abandonar su tarea.',
  attraction: 'Atracción: se obliga a una pieza (a menudo el rey) a ir a una casilla mala.',
  overloading: 'Sobrecarga: una pieza rival defiende dos cosas a la vez y no llega a todo.',
  capturingDefender: 'Eliminar al defensor: se captura la pieza que protegía el objetivo.',
  interference: 'Interferencia: una pieza se interpone entre una pieza rival y lo que defendía.',
  clearance: 'Despeje: se libera una casilla o una línea para otra pieza propia.',
  intermezzo: 'Jugada intermedia: antes de la respuesta esperada se intercala una amenaza más fuerte.',
  xRayAttack: 'Rayos X: una pieza actúa a través de otra sobre la misma línea.',
  sacrifice: 'Sacrificio: se entrega material para conseguir algo mayor.',
  quietMove: 'Jugada tranquila: sin jaque ni captura, pero crea una amenaza imparable.',
  defensiveMove: 'Jugada defensiva: la mejor opción es neutralizar la amenaza rival.',
  zugzwang: 'Zugzwang: el rival está obligado a mover y cualquier jugada empeora su posición.',
  backRankMate: 'Mate del pasillo: el rey queda encerrado tras sus propios peones en la primera fila.',
  smotheredMate: 'Mate de la coz: un caballo da mate a un rey rodeado por sus propias piezas.',
  exposedKing: 'Rey expuesto: el rey rival tiene poca protección y se aprovecha con jaques.',
  kingsideAttack: 'Ataque en el flanco de rey: las piezas se lanzan contra el enroque rival.',
  advancedPawn: 'Peón avanzado: un peón cerca de coronar decide la partida.',
  promotion: 'Coronación: el peón llega a la última fila y se convierte en dama u otra pieza.',
  underPromotion: 'Subpromoción: coronar en una pieza distinta de la dama es lo mejor.',
};

export const themeName = (t: string) => THEMES[t] ?? MORE_THEMES[t] ?? t;

/** Problemas del test de nivel y cuánto se mueve la estimación tras cada uno. */
const TEST_LEN = 15;
const TEST_STEPS = [350, 300, 250, 200, 170, 140, 120, 100, 90, 80, 70, 60, 50, 50, 50];
const TEST_ORDER: Phase[] = ['middlegame', 'endgame', 'opening'];

export function levelName(r: number) {
  return r < 1000 ? 'Principiante' : r < 1400 ? 'Aficionado' : r < 1800 ? 'Jugador de club' : r < 2100 ? 'Avanzado' : 'Experto';
}

export const mountTactics: Mount = (el, nav, params) => {
  let solver: Disposable | null = null;
  (async () => {
    let puzzles = await db.puzzles();
    // En el móvil los problemas vienen dentro de la app: se guardan la primera vez.
    if (__MOBILE__ && puzzles.length === 0) {
      el.replaceChildren(h('section.shelf', {}, h('p.muted', {}, 'Preparando los problemas…')));
      puzzles = await (window as any).desktop.bundledPuzzles();
      await db.savePuzzles(puzzles);
    }
    if (puzzles.length === 0) renderSetup(el, nav, () => nav.go('tactics', params), (s) => (solver = s));
    else solver = runTrainer(el, nav, puzzles, await db.puzzleState(), { test: !!params.test, theme: params.theme, phase: params.phase });
  })();
  return () => solver?.destroy();
};

function renderSetup(el: HTMLElement, nav: Nav, done: () => void, setSolver: (s: Disposable) => void) {
  const status = h('p.muted');
  const bar = h('div.progress', { hidden: true }, h('div'));
  const busy = (on: boolean) => el.querySelectorAll('button').forEach((b) => ((b as HTMLButtonElement).disabled = on));

  const importFrom = async (file: string) => {
    status.textContent = 'Eligiendo problemas variados de cada nivel…';
    const stop = window.desktop.onPuzzleProgress((p) => {
      bar.hidden = false;
      if (p.phase === 'download') status.textContent = `Descargando: ${(p.done / 1e6).toFixed(0)} de ${(p.total / 1e6).toFixed(0)} MB`;
      else status.textContent = `Leyendo la base: ${(p.lines ?? 0).toLocaleString('es')} problemas revisados`;
      (bar.firstElementChild as HTMLElement).style.width = `${p.total ? (p.done / p.total) * 100 : 0}%`;
    });
    try {
      const list = await window.desktop.samplePuzzles(file);
      await db.savePuzzles(list);
      toast(`${list.length.toLocaleString('es')} problemas listos`, 'ok');
      done();
    } catch (e: any) {
      toast(`No se pudieron leer los problemas: ${e.message ?? e}`, 'error');
      busy(false);
    } finally { stop(); }
  };

  el.replaceChildren(h('section.shelf', {},
    h('header.shelf-head', {}, h('div', {}, h('h1', {}, 'Táctica'),
      h('p', {}, 'Problemas reales de partidas, de la base libre de Lichess, adaptados a tu nivel: cada acierto o fallo ajusta tu puntuación.'))),
    h('div.empty', { style: 'text-align:left' },
      h('h2', {}, 'Consigue los problemas'),
      h('p', {}, 'La base completa de Lichess pesa unos 311 MB. La app la descarga una vez, elige unos 40.000 problemas repartidos por niveles y los guarda para usarlos sin internet.'),
      h('div.row', {},
        h('button.primary', {
          onclick: async () => {
            busy(true);
            try {
              const cached = await window.desktop.cachedPuzzleFile();
              await importFrom(cached ?? await window.desktop.downloadPuzzles());
            } catch (e: any) { toast(`La descarga falló: ${e.message ?? e}`, 'error'); busy(false); }
          },
        }, 'Descargar problemas de Lichess'),
        h('button', {
          onclick: async () => { const f = await window.desktop.pickPuzzleFile(); if (f) { busy(true); importFrom(f); } },
        }, 'Ya tengo el archivo'),
        h('button.ghost', { onclick: () => dailyPuzzle(el, nav, setSolver) }, 'Probar el problema del día')),
      bar, status)));
}

async function dailyPuzzle(el: HTMLElement, nav: Nav, setSolver: (s: Disposable) => void) {
  try {
    const res = await netGet('https://lichess.org/api/puzzle/daily');
    if (!res.ok) throw new Error(res.status === 429 ? 'Lichess pide esperar un minuto' : res.status ? `Lichess respondió ${res.status}` : 'no hay conexión');
    const j = JSON.parse(res.text);
    let fen: string = j.puzzle.fen;
    if (!fen) { const c = new Chess(); for (const san of j.game.pgn.split(' ')) c.move(san); fen = c.fen(); }
    // El problema del día empieza con la jugada del usuario; se antepone la última del rival para mostrarla.
    const p: Puzzle = { id: j.puzzle.id, fen, moves: j.puzzle.solution, rating: j.puzzle.rating, themes: j.puzzle.themes, url: `https://lichess.org/training/${j.puzzle.id}` };
    setSolver(runTrainer(el, nav, [p], await db.puzzleState(), { daily: true }));
  } catch (e: any) {
    toast(`No se pudo traer el problema del día: ${e.message ?? e}. Hace falta internet.`, 'error');
  }
}

function runTrainer(el: HTMLElement, nav: Nav, puzzles: Puzzle[], state: PuzzleState, opts: { daily?: boolean; test?: boolean; theme?: string; phase?: PhaseFilter } = {}): Disposable {
  let theme = opts.theme && THEMES[opts.theme] ? opts.theme : '';
  let phase = (opts.phase ?? localStorage.getItem('tactics.phase') ?? '') as PhaseFilter;
  const test = opts.test ? {
    n: 0, est: 1200, solved: 0, used: new Set<string>(),
    byPhase: { opening: [0, 0], middlegame: [0, 0], endgame: [0, 0] } as Record<Phase, [number, number]>,
  } : null;
  const phases = new Map<string, Phase>(puzzles.map((p) => [p.id, puzzlePhase(p)]));
  const phaseCounts = countPhases(puzzles, (p) => phases.get(p.id)!);
  if (phase && !phaseCounts[phase]) phase = '';
  const phaseRow = h('div');
  const renderPhase = () => phaseRow.replaceChildren(phaseChips(phase, phaseCounts, (p) => {
    phase = p; localStorage.setItem('tactics.phase', p); renderPhase(); nextPuzzle();
  }, 'Fase de la partida'));
  let puzzle: Puzzle | null = null;
  let failed = false;
  let streak = 0;

  const boardEl = h('div.board');
  const status = h('div.status');
  const controls = h('div.controls');
  const stats = h('div.stat-row');
  const details = h('div.page');
  const themeSel = h('select', { 'aria-label': 'Tema', onchange: (e: Event) => { theme = (e.target as HTMLSelectElement).value; nextPuzzle(); } },
    ...Object.entries(THEMES).map(([k, v]) => h('option', { value: k, selected: k === theme }, v))) as HTMLSelectElement;

  const setStatus = (kind: string, title: string, text = '', why: string[] = []) => {
    status.className = `status ${kind}`;
    status.replaceChildren(h('strong', {}, title), text ? h('span', {}, text) : '', why.length ? h('span.why', { html: rich(why.join(' ')) }) : '');
  };
  // Las jugadas de la solución, explicadas, para el resumen final.
  let solution: HTMLElement[] = [];
  const coachEl = h('div.coach', { 'aria-live': 'polite' });
  /** Jugadas tuyas que fallaste (índice en la lista). */
  let missed = new Set<number>();
  const moves = createMovesPanel({
    onView: (p) => { solver.peek(p); renderMoves(); },
    onLive: () => { solver.live(); renderMoves(); },
  });
  /** Lista de jugadas: las hechas y un hueco para la siguiente mientras el problema sigue. */
  const renderMoves = () => {
    if (!puzzle) return;
    const played = solver.played();
    const myTurn = (solver.chess.turn() === 'w') === (solver.user === 'white');
    moves.update({
      moves: [...played.map((san) => ({ san })), ...(solver.done ? [] : [{ san: '' }])],
      startFen: puzzle.fen, played: played.length, view: solver.view, missed,
      guessing: !solver.done && myTurn,
    });
  };

  const renderStats = () => test ? stats.replaceChildren(
    h('div.stat', {}, h('b', {}, `${Math.min(test.n + 1, TEST_LEN)}/${TEST_LEN}`), h('span', {}, 'test de nivel')),
    h('div.stat', {}, h('b', {}, String(test.solved)), h('span', {}, 'aciertos')),
    h('div.stat', {}, h('b', {}, String(test.n - test.solved)), h('span', {}, 'fallos'))) : stats.replaceChildren(
    h('div.stat', {}, h('b', {}, String(Math.round(state.rating))), h('span', {}, 'tu puntuación')),
    h('div.stat', {}, h('b', {}, String(streak)), h('span', {}, 'racha')),
    h('div.stat', {}, h('b', {}, String(state.solved)), h('span', {}, 'resueltos')),
    h('div.stat', {}, h('b', {}, String(state.failed)), h('span', {}, 'fallados')));

  const rate = async (won: boolean) => {
    if (!puzzle || opts.daily) return;
    const ph = phases.get(puzzle.id)!;
    if (test) {
      test.byPhase[ph][1]++;
      if (won) { test.byPhase[ph][0]++; test.solved++; }
      test.est = Math.min(3000, Math.max(400, test.est + (won ? 1 : -1) * TEST_STEPS[test.n]));
      test.n++;
      logActivity({ kind: 'puzzle', ok: won, phase: ph, themes: puzzle.themes, difficulty: puzzle.rating });
      renderStats();
      return;
    }
    const expected = 1 / (1 + 10 ** ((puzzle.rating - state.rating) / 400));
    const k = state.solved + state.failed < 30 ? 40 : 20;
    state.rating = Math.max(400, state.rating + k * ((won ? 1 : 0) - expected));
    if (won) state.solved++; else state.failed++;
    state.recent = [puzzle.id, ...state.recent].slice(0, 300);
    await db.savePuzzleState(state);
    logActivity({ kind: 'puzzle', ok: won, phase: ph, themes: puzzle.themes, rating: Math.round(state.rating), difficulty: puzzle.rating });
    renderStats();
  };

  /** Problema del test: cerca de la estimación actual y rotando las fases. */
  const pickTest = (t: NonNullable<typeof test>): Puzzle | null => {
    const want = TEST_ORDER[t.n % TEST_ORDER.length];
    let pool = puzzles.filter((p) => !t.used.has(p.id) && phases.get(p.id) === want);
    if (!pool.length) pool = puzzles.filter((p) => !t.used.has(p.id));
    for (const width of [50, 100, 200, 400, 5000]) {
      const near = pool.filter((p) => Math.abs(p.rating - t.est) <= width);
      if (near.length) { const p = near[Math.floor(Math.random() * near.length)]; t.used.add(p.id); return p; }
    }
    return null;
  };

  /** Resultado del test: nivel estimado, aciertos por fase y siguiente paso. */
  const showResult = async (t: NonNullable<typeof test>) => {
    const rating = Math.round(t.est / 10) * 10;
    state.rating = rating;
    await db.savePuzzleState(state);
    await saveLevelTest({ t: Date.now(), rating, solved: t.solved, total: TEST_LEN, byPhase: t.byPhase });
    const rows = TEST_ORDER.map((p) => ({ p, ok: t.byPhase[p][0], n: t.byPhase[p][1] })).filter((r) => r.n);
    const worst = [...rows].sort((a, b) => a.ok / a.n - b.ok / b.n)[0];
    el.replaceChildren(h('section.shelf.test-result', {},
      h('header.shelf-head', {}, h('div', {},
        h('h1', {}, `Tu nivel: ${rating}`),
        h('p', {}, `${levelName(rating)}. Resolviste ${t.solved} de ${TEST_LEN} problemas. Tu puntuación de Táctica empieza ahora en ${rating}.`))),
      h('div.tr-phases', {}, ...rows.map((r) => h('div.tr-row', {},
        h('span', {}, phaseLabel(r.p)),
        h('div.tr-bar', { title: `${r.ok} de ${r.n}` }, h('div', { style: `width:${(r.ok / r.n) * 100}%` })),
        h('b', {}, `${r.ok}/${r.n}`)))),
      worst && worst.ok < worst.n ? h('p.muted', {}, `Donde más fallaste: ${phaseLabel(worst.p).toLowerCase()}. Tu plan del día lo tendrá en cuenta.`) : h('p.muted', {}, 'Sin fallos en ninguna fase: el plan del día subirá la dificultad.'),
      h('div.row', {},
        h('button.primary', { onclick: () => nav.go('progress') }, 'Ver tu plan de entrenamiento'),
        h('button', { onclick: () => nav.go('tactics') }, 'Seguir con Táctica'))));
  };

  const pick = (): Puzzle | null => {
    if (opts.daily) return puzzles[0];
    if (test) return pickTest(test);
    const pool = puzzles.filter((p) => !state.recent.includes(p.id) && (!theme || p.themes.includes(theme)) && (!phase || phases.get(p.id) === phase));
    if (!pool.length) return null;
    for (const width of [75, 150, 300, 600, 5000]) {
      const near = pool.filter((p) => Math.abs(p.rating - state.rating) <= width);
      if (near.length) return near[Math.floor(Math.random() * near.length)];
    }
    return pool[0];
  };

  const nextPuzzle = () => {
    if (test && test.n >= TEST_LEN) { showResult(test); return; }
    puzzle = pick();
    failed = false;
    solution = [];
    coachEl.replaceChildren();
    if (!puzzle) { setStatus('hint', phase ? `No quedan problemas de ese tema en la fase «${phaseLabel(phase)}»` : 'No quedan problemas de ese tema', 'Elige otro tema u otra fase.'); return; }
    // En la base de Lichess la primera jugada es la del rival; en el del día ya empieza el usuario.
    missed = new Set();
    solver.load(puzzle.fen, puzzle.moves, !opts.daily);
    renderMoves();
    const moverWhite = opts.daily ? puzzle.fen.split(' ')[1] === 'w' : puzzle.fen.split(' ')[1] === 'b';
    setStatus('', `Juegan las ${moverWhite ? 'blancas' : 'negras'}`, 'Encuentra la mejor jugada.');
    controls.replaceChildren(
      h('button', { onclick: () => { markFailed(); solver.hint(false); renderMoves(); setStatus('hint', 'Pista', 'La pieza marcada es la que se mueve.'); } }, 'Pista'),
      h('button', { onclick: () => { markFailed(); solver.hint(true); renderMoves(); const san = solver.expectedSan(); setStatus('hint', `La solución es ${san}`, 'Hazla en el tablero para seguir.', san ? ['Por qué:', ...explainMove(solver.fen(), san, { sound: true })] : []); } }, 'Ver solución'),
      h('button.ghost', { onclick: () => nextPuzzle(), hidden: opts.daily || !!test }, 'Saltar'));
    details.replaceChildren(h('div.page-title', {}, opts.daily ? 'Problema del día de Lichess' : 'Problema'),
      h('p.small.muted', {}, 'La puntuación del problema se muestra al terminar.'));
  };

  const markFailed = async () => {
    if (failed || !puzzle) return;
    failed = true; streak = 0;
    await rate(false);
    // El repaso empieza en la posición que tienes que resolver.
    const c = new Chess(puzzle.fen);
    let line = puzzle.moves;
    if (!opts.daily) { c.move(uciToMove(puzzle.moves[0])); line = puzzle.moves.slice(1); }
    await addCard(c.fen(), line, `Táctica · ${puzzle.themes.slice(0, 2).map(themeName).join(', ')}`);
    nav.refreshBadge();
  };

  const solver: LineSolver = new LineSolver(boardEl, {
    onCorrect: (san, fen) => {
      const why = explainMove(fen, san, { sound: true });
      solution.push(explainNote(`Tu jugada ${moveLabel(fen, san)}`, fen, san, { sound: true }));
      setStatus('ok', 'Bien', 'Sigue.', why);
      renderMoves();
    },
    onOpponent: (san, fen) => {
      const note = explainNote(`${solution.length ? 'Respuesta del rival' : 'El rival acaba de jugar'} ${moveLabel(fen, san)}`, fen, san);
      solution.push(note);
      coachEl.replaceChildren(note);
      renderMoves();
    },
    onWrong: async (legal) => {
      missed.add(solver.played().length);
      renderMoves();
      await markFailed();
      setStatus('bad', legal ? 'No es la mejor' : 'Esa jugada no es legal', 'Inténtalo otra vez o mira la solución. El problema se añadió a tu repaso.');
    },
    onDone: async () => {
      renderMoves();
      if (!failed) { streak++; await rate(true); }
      setStatus(failed ? 'hint' : 'ok', failed ? 'Resuelto con ayuda' : 'Resuelto', `Problema de ${puzzle!.rating} puntos.`);
      controls.replaceChildren(
        !opts.daily ? h('button.primary', { onclick: nextPuzzle }, test && test.n >= TEST_LEN ? 'Ver el resultado' : 'Siguiente problema') : h('button.primary', { onclick: () => nav.go('tactics') }, 'Volver'),
        h('button', { onclick: () => nav.go('analysis', { fen: solver.chess.fen() }) }, 'Analizar'),
        puzzle!.url ? h('button.ghost', { onclick: () => window.desktop.openExternal(puzzle!.url) }, 'Ver en Lichess') : '');
      const lessons = puzzle!.themes.map((t) => THEME_LESSON[t]).filter(Boolean);
      coachEl.replaceChildren(h('h3', {}, 'La solución explicada'),
        lessons.length ? h('section.coach-note', {}, h('h3', {}, 'La idea del problema'), h('ul', {}, ...lessons.map((l) => h('li', {}, l)))) : '',
        ...solution);
      details.replaceChildren(h('div.page-title', {}, `Problema de ${puzzle!.rating}`),
        h('div.themes', {}, ...puzzle!.themes.map((t) => h('span.theme', {}, themeName(t)))));
    },
  });

  el.replaceChildren(h('div.trainer', {},
    h('div.board-col', {}, boardEl),
    h('div.side', {}, stats, opts.daily || test ? null : phaseRow, opts.daily || test ? null : h('div.row', {}, themeSel, h('button.ghost', { onclick: () => nav.go('tactics', { test: true }) }, 'Test de nivel')),
      test ? h('p.small.muted', {}, 'Test de nivel: 15 problemas que se ajustan a tus aciertos. Las pistas cuentan como fallo.') : null, status, moves.el, controls, coachEl, details)));
  renderStats();
  renderPhase();
  nextPuzzle();
  return { destroy: () => { moves.destroy(); solver.destroy(); } };
}
