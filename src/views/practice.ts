import { Chess } from 'chess.js';
import type { Mount, Nav } from '../main';
import { db, START_FEN, type Book, type Chapter, type Study } from '../db';
import { h, toast } from '../ui';
import { Board, moveToUci, type Key, type Color } from '../board';
import { createMovesPanel, positionAt } from '../movelist';
import { addCard } from '../srs';
import { explainMove, positionPlans } from '../coach';
import { explainNote, fenHistory, moveLabel, plansView, prevMove, rich } from '../coachview';
import { bookOpinion, bookSaysBad, glyphKind, markHtml } from '../glyphs';
import { lineGuide } from '../openings/data';
import { logActivity } from '../history';
import { countPhases, phaseChips, phaseLabel, phaseOfFen, type PhaseFilter } from '../phase';

/** De dónde sale la sesión: un capítulo de libro o una línea de apertura. */
interface Source {
  backLabel: string;
  back: () => void;
  /** Etiqueta de las posiciones que van al repaso. */
  tag: string;
  pageTitle: string;
  pageSub: (s: Study) => string;
  /** Contenido propio del panel inferior (si no, el texto del libro). */
  page?: (s: Study, side: Color | 'both') => HTMLElement;
  /** Título del aviso al empezar una partida desde la posición inicial. */
  startTitle?: string;
  side?: Color;
  /** Familia de apertura que se practica (para el historial). */
  opening?: string;
  doneText: (mistakes: number, added: number) => string;
}

interface OpeningParam { name: string; es: string; eco: string; sans: string[]; family: string; from?: Record<string, any> }

export const mountPractice: Mount = (el, nav, params) => {
  let teardown: (() => void) | undefined;
  (async () => {
    if (params.opening) { teardown = runSession(el, nav, openingSource(nav, params.opening, params.side), [openingStudy(params.opening)]); return; }
    const phase = (params.phase ?? '') as PhaseFilter;
    const inPhase = (s: Study) => !phase || phaseOfFen(s.fen) === phase;
    if (phase && !params.bookId) {
      // Todas las posiciones de esa fase de todos los libros, mezcladas.
      const where = new Map<string, { b: Book; c: Chapter }>();
      const mixed: Study[] = [];
      for (const b of await db.books()) for (const c of b.chapters) for (const s of c.studies) {
        if (isPlayable(s) && inPhase(s)) { mixed.push(s); where.set(s.id, { b, c }); }
      }
      for (let i = mixed.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [mixed[i], mixed[j]] = [mixed[j], mixed[i]]; }
      if (!mixed.length) return renderPicker(el, nav);
      teardown = runSession(el, nav, mixedSource(nav, phase, where), mixed);
      return;
    }
    const book = params.bookId ? await db.book(params.bookId) : undefined;
    const chapter = book?.chapters.find((c) => c.id === params.chapterId);
    if (!book || !chapter) return renderPicker(el, nav);
    const playable = chapter.studies.filter((s) => isPlayable(s) && inPhase(s));
    const queue = params.studyId ? chapter.studies.filter((s) => s.id === params.studyId && isPlayable(s)) : playable;
    if (!queue.length) return renderPicker(el, nav);
    teardown = runSession(el, nav, bookSource(nav, book, chapter), queue);
  })();
  return () => teardown?.();
};

const isPlayable = (s: Study) => s.pendingText === undefined && s.moves.length > 0;

async function renderPicker(el: HTMLElement, nav: Nav) {
  const books = await db.books();
  const all = books.flatMap((b) => b.chapters.flatMap((c) => c.studies.filter(isPlayable)));
  const counts = countPhases(all, (s) => phaseOfFen(s.fen));
  let phase = (localStorage.getItem('practice.phase') ?? '') as PhaseFilter;
  if (phase && !counts[phase]) phase = '';
  const draw = () => {
    const rows = books.flatMap((b) => b.chapters
      .map((c) => ({ b, c, n: c.studies.filter((s) => isPlayable(s) && (!phase || phaseOfFen(s.fen) === phase)).length }))
      .filter((x) => x.n > 0));
    const what = (n: number) => `${n === 1 ? 'posición' : 'posiciones'}${phase ? ` de ${phaseLabel(phase).toLowerCase()}` : ''}`;
    el.replaceChildren(h('section.shelf', {},
      h('header.shelf-head', {}, h('div', {}, h('h1', {}, 'Practicar'), h('p', {}, 'Elige un capítulo. El tablero te pedirá la jugada del libro en cada posición.'))),
      all.length ? phaseChips(phase, counts, (p) => { phase = p; localStorage.setItem('practice.phase', p); draw(); }, 'Fase de la partida') : '',
      phase ? h('div.mix-row', {},
        h('p', {}, h('b', {}, `${counts[phase].toLocaleString('es')} ${what(counts[phase])}`), h('span.muted', {}, counts[phase] === 1 ? ' en todos tus libros.' : ' en todos tus libros, mezcladas.')),
        h('button.primary', { onclick: () => nav.go('practice', { phase }) }, counts[phase] === 1 ? 'Practicarla' : 'Practicarlas todas')) : '',
      list(rows, what)));
  };
  const list = (rows: { b: Book; c: Chapter; n: number }[], what: (n: number) => string) =>
    rows.length === 0
      ? h('div.empty', {}, h('h2', {}, 'No hay capítulos listos'), h('p', {}, 'Importa un libro y deja al menos un ejercicio con posición.'),
          h('button.primary', { onclick: () => nav.go('library') }, 'Ir a tus libros'))
      : h('div', {}, ...rows.map(({ b, c, n }) => h('div.study', {},
          h('div', {}, h('div.study-title', {}, c.title), h('div.study-meta', {}, `${b.title} · ${n} ${what(n)}`)),
          h('button.primary', { onclick: () => nav.go('practice', { bookId: b.id, chapterId: c.id, phase: phase || undefined }) }, 'Practicar'))));
  draw();
}

function mixedSource(nav: Nav, phase: PhaseFilter, where: Map<string, { b: Book; c: Chapter }>): Source {
  const name = phaseLabel(phase).toLowerCase();
  return {
    backLabel: 'Practicar', back: () => nav.go('practice'), tag: `Practicar · ${phaseLabel(phase)}`,
    pageTitle: 'Del libro',
    pageSub: (s) => { const w = where.get(s.id); return w ? `${w.b.title} · ${w.c.title}${s.page ? ` · página ${s.page}` : ''}` : ''; },
    doneText: (m, a) => `Terminaste las posiciones de ${name}: ${m} errores en total, ${a} posiciones al repaso.`,
  };
}

const openingStudy = (o: OpeningParam): Study => ({ id: 'op:' + o.name, title: o.es, fen: START_FEN, moves: o.sans.map((san) => ({ san })) });

function openingSource(nav: Nav, o: OpeningParam, side?: Color): Source {
  return {
    startTitle: 'Juega la línea de la apertura',
    backLabel: 'Aperturas', back: () => nav.go('openings', { family: o.family, line: o.name, from: o.from }),
    tag: `Aperturas · ${o.es}`, pageTitle: 'La apertura', pageSub: () => `${o.eco} · ${o.name}`, side, opening: o.family,
    page: (_s, side) => {
      const g = lineGuide({ eco: o.eco, name: o.name, es: o.es, variation: '', sans: o.sans })?.guide;
      const plan = side === 'black' ? g?.black : g?.white;
      return h('div', {},
        g ? h('p.book-comment', { html: rich(g.idea) }) : h('p.small.muted', {}, 'Esta línea no tiene guía escrita: juega las jugadas de la teoría y lee los comentarios del entrenador.'),
        plan?.length ? h('div', {}, h('div.page-title', { style: 'font-size:15px;margin-top:10px' }, side === 'black' ? 'Tu plan con negras' : 'Tu plan con blancas'),
          h('ul.plan-list', {}, ...plan.map((t) => h('li', { html: rich(t) })))) : '');
    },
    doneText: (m, a) => m ? `Línea terminada: ${m} ${m === 1 ? 'error' : 'errores'}, ${a} al repaso.` : 'Línea terminada sin errores. Repítela otro día para fijarla.',
  };
}

function bookSource(nav: Nav, book: Book, chapter: Chapter): Source {
  return {
    backLabel: book.title, back: () => nav.go('library', { bookId: book.id }), tag: `${book.title} · ${chapter.title}`,
    pageTitle: 'Del libro', pageSub: (s) => `${chapter.title}${s.page ? ` · página ${s.page}` : ''}`,
    doneText: (m, a) => `Capítulo terminado: ${m} errores en total, ${a} posiciones al repaso.`,
  };
}

function runSession(el: HTMLElement, nav: Nav, src: Source, queue: Study[]) {
  let index = 0;
  let study = queue[0];
  let chess = new Chess();
  let ply = 0;
  let mistakes = 0;
  let sessionMistakes = 0;
  let added = 0;
  let failedAtPly = new Set<number>();
  /** Se pidió pista o se vio la jugada en este ejercicio. */
  let helped = false;
  let userSide: Color | 'both' = src.side ?? 'white';
  let timer = 0;
  let finished = false;

  const boardEl = h('div.board');
  const board = new Board(boardEl, chess, { userColor: 'none', onMove: (o, d) => onUserMove(o, d) });
  const status = h('div.status');
  const coachEl = h('div.coach', { 'aria-live': 'polite' });
  const page = h('div.page');
  const progress = h('div.progress', {}, h('div'));
  /** Jugada que se está mirando hacia atrás; null = la posición en juego. */
  let view: number | null = null;
  const moves = createMovesPanel({ onView: (p) => jump(p), onLive: () => goLive() });
  const sideSel = h('select', { 'aria-label': 'Bando que juegas', onchange: () => { sideSel.dataset.userTouched = '1'; userSide = sideSel.value as Color | 'both'; start(); } },
    h('option', { value: 'white' }, 'Juego con blancas'),
    h('option', { value: 'black' }, 'Juego con negras'),
    h('option', { value: 'both' }, 'Juego ambos bandos')) as HTMLSelectElement;
  const controls = h('div.controls', {},
    h('button', { onclick: () => hint() }, 'Pista'),
    h('button', { onclick: () => reveal() }, 'Ver la jugada'),
    h('button', { onclick: () => start() }, 'Reiniciar'),
    h('button', { onclick: () => addCurrentToReview() }, 'Añadir al repaso'),
    h('button.ghost', { onclick: () => nav.go('analysis', { fen: chess.fen() }) }, 'Analizar esta posición'));

  el.replaceChildren(h('div.trainer.practice', {},
    h('div.board-col', {}, boardEl),
    h('div.side', {},
      h('header.p-head', {},
        h('button.ghost.back', { onclick: () => src.back() }, `‹ ${src.backLabel}`),
        h('div.p-title', {}, h('h2', { id: 'study-title' }), h('span.small.muted', { id: 'pos-count' })),
        h('div.p-meta', {}, progress, sideSel)),
      status, moves.el, controls, coachEl, page)));

  const isUserTurn = () => userSide === 'both' || (chess.turn() === 'w') === (userSide === 'white');

  const setStatus = (kind: '' | 'ok' | 'bad' | 'hint', title: string, text = '', why: string[] = []) => {
    status.className = `status ${kind}`;
    status.replaceChildren(h('strong', {}, title), text ? h('span', {}, text) : '', why.length ? h('span.why', { html: rich(why.join(' ')) }) : '');
  };

  const sans = () => study.moves.map((m) => m.san);

  /** Comentario de la última jugada hecha y planes de la posición actual. */
  const renderCoach = () => {
    const parts: HTMLElement[] = [];
    if (ply > 0) {
      const hist = fenHistory(study.fen || START_FEN, sans(), ply);
      const before = hist[ply - 1];
      const who = userSide === 'both' ? 'Última jugada' : !isUserTurn() ? 'Tu jugada' : 'El rival jugó';
      const bm = study.moves[ply - 1];
      const bad = bookSaysBad(bm);
      const note = explainNote(`${who} ${moveLabel(before, bm.san)}`, before, bm.san,
        { prev: prevMove(study.fen || START_FEN, sans(), ply - 1), sound: !bad, kind: bad ? 'warn' : '' });
      // Lo que opina el libro va primero, con su signo junto a la jugada.
      note.querySelector('h3')?.insertAdjacentHTML('beforeend', markHtml(glyphKind(bm.glyph), 'book'));
      note.querySelector('ul')?.prepend(...bookOpinion(bm).map((t) => h('li.book-say', { html: rich(t) })));
      parts.push(note);
    }
    if (ply < study.moves.length && !chess.isGameOver()) {
      const plans = plansView(positionPlans(chess.fen(), undefined, fenHistory(study.fen || START_FEN, sans(), ply).slice(0, -1)), chess.fen());
      // En tu turno los planes van plegados: son una ayuda, no la solución.
      if (isUserTurn()) plans.querySelectorAll('details').forEach((d) => ((d as HTMLDetailsElement).open = false));
      parts.push(plans);
    }
    coachEl.replaceChildren(...parts);
  };

  const renderMoves = () => moves.update({
    moves: study.moves, startFen: study.fen || START_FEN, played: ply, view, total: study.moves.length,
    missed: failedAtPly, guessing: !finished && isUserTurn(),
  });

  /** Mira una jugada ya hecha sin perder la posición en juego. */
  const jump = (p: number) => {
    clearTimeout(timer);
    view = p;
    board.show(new Chess(positionAt(study.fen || START_FEN, study.moves, p)));
    board.shapes([]);
    board.setUserColor('none');
    renderMoves();
  };

  const goLive = () => {
    if (view === null) return;
    view = null;
    board.show(chess);
    board.setUserColor('none');
    renderMoves();
    advance();
  };

  const renderPage = () => {
    page.replaceChildren(
      h('div.page-title', {}, src.pageTitle),
      h('div.page-sub', {}, src.pageSub(study)),
      src.page ? src.page(study, userSide) : study.intro ? h('p.book-comment', {}, study.intro) : h('p.small.muted', {}, 'Los comentarios del autor aparecen en la lista de jugadas a medida que avanzas.'));
    el.querySelector('#study-title')!.textContent = study.title;
    el.querySelector('#pos-count')!.textContent = `Posición ${index + 1} de ${queue.length}`;
    (progress.firstElementChild as HTMLElement).style.width = `${(ply / study.moves.length) * 100}%`;
    renderMoves();
    renderCoach();
  };


  const start = () => {
    clearTimeout(timer);
    finished = false;
    chess = new Chess(study.fen || START_FEN);
    board.show(chess);
    ply = 0; mistakes = 0; failedAtPly = new Set(); helped = false; view = null;
    // En un ejercicio juegas el bando que mueve; en una partida, el bando elegido.
    const fromStart = (study.fen || START_FEN) === START_FEN;
    if (!fromStart && sideSel.dataset.userTouched !== '1') userSide = chess.turn() === 'w' ? 'white' : 'black';
    sideSel.value = userSide;
    board.setOrientation(userSide === 'black' ? 'black' : 'white');
    board.shapes([]);
    setStatus('', fromStart ? (src.startTitle ?? 'Reproduce la partida del libro') : 'Encuentra la jugada del libro', fromStart ? 'Mueve cuando sea tu turno.' : `Juegan las ${chess.turn() === 'w' ? 'blancas' : 'negras'}.`);
    advance();
  };

  /** Juega las respuestas del libro hasta que te toque. */
  const advance = () => {
    renderPage();
    if (ply >= study.moves.length) return finish();
    if (isUserTurn()) { board.setUserColor(userSide === 'both' ? 'both' : userSide); board.sync(); return; }
    board.setUserColor('none');
    timer = window.setTimeout(() => {
      const mv = chess.move(study.moves[ply].san);
      ply++;
      board.sync([mv.from as Key, mv.to as Key]);
      advance();
    }, 550);
  };

  const remainingLine = (fromPly: number) => {
    const c = new Chess(chess.fen());
    const out: string[] = [];
    for (let i = fromPly; i < Math.min(study.moves.length, fromPly + 10); i++) {
      try { out.push(moveToUci(c.move(study.moves[i].san))); } catch { break; }
    }
    return out;
  };

  const onUserMove = async (from: Key, to: Key) => {
    if (finished) return;
    const promo = await board.promotion(from, to);
    if (promo === null || finished) return;
    const expected = study.moves[ply];
    const probe = new Chess(chess.fen());
    let san: string | null = null;
    try {
      san = probe.move({ from, to, promotion: promo }).san;
    } catch { san = null; }

    if (san && san === expected.san) {
      const mv = chess.move(san);
      ply++;
      mistakes = 0;
      board.shapes([]);
      board.sync([mv.from as Key, mv.to as Key]);
      setStatus('ok', 'Correcto', [...bookOpinion(expected), /[A-Za-zÀ-ÿ0-9]/.test(expected.comment ?? '') ? expected.comment! : ''].filter(Boolean).join(' '));
      advance();
      return;
    }
    // Jugada distinta a la del libro: se deshace.
    board.sync();
    boardEl.classList.remove('shake'); void boardEl.offsetWidth; boardEl.classList.add('shake');
    mistakes++; sessionMistakes++;
    if (!failedAtPly.has(ply)) {
      failedAtPly.add(ply);
      await addCard(chess.fen(), remainingLine(ply), src.tag);
      added++;
      nav.refreshBadge();
    }
    if (mistakes >= 3) reveal();
    else if (mistakes === 2) hint();
    else setStatus('bad', san ? 'No es la jugada del libro' : 'Esa jugada no es legal', 'Piénsalo otra vez. La posición se añadió a tu repaso.',
      san ? ['Lo que hacía tu jugada:', ...explainMove(chess.fen(), san)] : []);
  };

  const expectedMove = () => {
    const c = new Chess(chess.fen());
    try { return c.move(study.moves[ply].san); } catch { return null; }
  };

  const hint = () => {
    if (view !== null) goLive();
    const mv = expectedMove(); if (!mv || finished) return;
    helped = true;
    board.shapes([{ orig: mv.from as Key, brush: 'blue' }]);
    setStatus('hint', 'Pista', 'La pieza marcada es la que se mueve.');
  };

  const reveal = () => {
    if (view !== null) goLive();
    const mv = expectedMove(); if (!mv || finished) return;
    helped = true;
    board.shapes([{ orig: mv.from as Key, dest: mv.to as Key, brush: 'blue' }]);
    setStatus('hint', `La jugada del libro es ${mv.san}`, 'Hazla en el tablero para seguir.', ['Por qué:', ...explainMove(chess.fen(), mv.san, { sound: true })]);
  };

  const addCurrentToReview = async () => {
    if (ply >= study.moves.length) return toast('El ejercicio ya terminó.', 'info');
    await addCard(chess.fen(), remainingLine(ply), src.tag);
    nav.refreshBadge();
    toast('Posición añadida a tu repaso', 'ok');
  };

  const finish = () => {
    finished = true;
    logActivity({ kind: 'practice', ok: failedAtPly.size === 0 && !helped, phase: phaseOfFen(study.fen || START_FEN), opening: src.opening });
    board.setUserColor('none');
    const clean = failedAtPly.size === 0;
    const next = index + 1 < queue.length;
    status.className = `status ${clean ? 'ok' : 'hint'}`;
    status.replaceChildren(
      h('strong', {}, clean ? 'Ejercicio completado sin errores' : `Completado con ${failedAtPly.size} ${failedAtPly.size === 1 ? 'posición fallada' : 'posiciones falladas'}`),
      h('span', {}, clean ? '' : 'Las posiciones falladas te esperan en Repaso.'),
      h('div.row', { style: 'margin-top:8px' },
        next ? h('button.primary', { onclick: () => { index++; study = queue[index]; sideSel.dataset.userTouched = ''; start(); } }, 'Siguiente posición') : h('span.muted', {}, src.doneText(sessionMistakes, added)),
        h('button', { onclick: () => start() }, 'Repetir')));
  };

  start();
  return () => { clearTimeout(timer); moves.destroy(); board.destroy(); };
}
