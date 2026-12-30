import type { Mount, Nav } from '../main';
import { db, uid, type Book, type Chapter, type Study } from '../db';
import { h, modal, toast, confirmBox, pickFile, askText } from '../ui';
import { pgnToChapters } from '../importers/pgn';
import { extractFromText } from '../importers/text';
import { epubText } from '../importers/epub';
import { openPdf, pdfText, renderPage, type PdfDoc } from '../importers/pdf';
import { openEditor } from './editor';
import { readDiagrams, buildBook, browserInflate } from '../importers/vecdiagrams';
import { readMovetext } from '../importers/movetext';
import { diagramStudies } from '../importers/rasterbook';
import { scanBoards, labelBoards } from './recognize';
import { findBoards } from '../importers/boards';

const KIND_LABEL: Record<Book['kind'], string> = {
  pgn: 'PGN', 'pdf-text': 'PDF con texto', 'pdf-scan': 'PDF escaneado', 'pdf-vector': 'PDF con diagramas', epub: 'EPUB',
};
/** Versión del lector de libros. Los libros leídos con una anterior pueden volver a leerse. */
const READER = 2;
/** El lector 2 mejoró los PDF de texto y los escaneados; los de diagramas vectoriales se leen igual. */
const readWithOld = (b: Book) => isPdfKind(b.kind) && b.kind !== 'pdf-vector' && (b.reader ?? 1) < READER;
const isPdfKind = (k: Book['kind']) => k === 'pdf-text' || k === 'pdf-scan' || k === 'pdf-vector';
const playable = (s: Study) => s.pendingText === undefined && s.moves.length > 0;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export const mountLibrary: Mount = (el, nav, params) => {
  if (params.bookId) renderBook(el, nav, params.bookId, params.chapterId);
  else renderShelf(el, nav);
};

// ---------------------------------------------------------------- Estantería

/** Quita tildes y mayúsculas para buscar «Caro-Kann» escribiendo «caro kann». */
const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9ñ]+/g, ' ').trim();
type SortId = 'recent' | 'opened' | 'title' | 'ready';
const SORTS: [SortId, string][] = [['recent', 'Importados hace menos'], ['opened', 'Abiertos hace menos'], ['title', 'Título (A–Z)'], ['ready', 'Más ejercicios listos']];
type KindFilter = '' | 'pgn' | 'pdf' | 'epub' | 'pending';
/** Cuántos libros se pintan de una vez (el resto con «Mostrar más»). */
const PAGE = 48;
const openedMap = (): Record<string, number> => JSON.parse(localStorage.getItem('book.opened') ?? '{}');

async function renderShelf(el: HTMLElement, nav: Nav) {
  const books = await db.books();
  const opened = openedMap();
  const readyOf = new Map(books.map((b) => [b.id, b.chapters.reduce((n, c) => n + c.studies.filter(playable).length, 0)]));
  // Índice de búsqueda: título del libro y de sus capítulos y ejercicios.
  const index = new Map(books.map((b) => [b.id, { title: norm(b.title), chapters: b.chapters.map((c) => ({ c, t: norm(c.title + ' ' + c.studies.map((x) => x.title).join(' ')) })) }]));
  let query = '';
  let kind: KindFilter = '';
  let sort: SortId = (localStorage.getItem('library.sort') as SortId) || 'recent';
  let shown = PAGE;

  const kindOf = (b: Book): KindFilter => (b.kind === 'pgn' ? 'pgn' : b.kind === 'epub' ? 'epub' : 'pdf');
  const counts = { pgn: 0, pdf: 0, epub: 0, pending: 0 };
  for (const b of books) { counts[kindOf(b) as 'pgn' | 'pdf' | 'epub']++; if (b.boardsPending || readWithOld(b)) counts.pending++; }

  const grid = h('div.books');
  const info = h('p.small.muted.lib-count');
  const more = h('div.lib-more');
  const chips = h('div.chips.lib-kinds');
  const search = h('input.lib-search', {
    type: 'search', placeholder: 'Buscar por título, capítulo o apertura…', 'aria-label': 'Buscar libros',
    oninput: (e: Event) => { query = (e.target as HTMLInputElement).value; shown = PAGE; draw(); },
  }) as HTMLInputElement;
  const sortSel = h('select', { 'aria-label': 'Ordenar', onchange: (e: Event) => { sort = (e.target as HTMLSelectElement).value as SortId; localStorage.setItem('library.sort', sort); draw(); } },
    ...SORTS.map(([id, es]) => h('option', { value: id, selected: id === sort }, es)));

  const drawChips = () => {
    const chip = (id: KindFilter, label: string, n: number) => n || id === '' ? h('button.chip', { 'aria-pressed': String(kind === id), onclick: () => { kind = id; shown = PAGE; drawChips(); draw(); } }, `${label} (${n})`) : '';
    chips.replaceChildren(chip('', 'Todos', books.length), chip('pdf', 'PDF', counts.pdf), chip('pgn', 'PGN', counts.pgn), chip('epub', 'EPUB', counts.epub), chip('pending', 'Con tareas pendientes', counts.pending));
  };

  const draw = () => {
    const words = norm(query).split(' ').filter(Boolean);
    const hits: { b: Book; where?: string; score: number }[] = [];
    for (const b of books) {
      if (kind === 'pending' ? !(b.boardsPending || readWithOld(b)) : kind && kindOf(b) !== kind) continue;
      if (!words.length) { hits.push({ b, score: 0 }); continue; }
      const ix = index.get(b.id)!;
      // Todas las palabras deben aparecer en el título o en un mismo capítulo.
      if (words.every((w) => ix.title.includes(w))) { hits.push({ b, score: ix.title.startsWith(words[0]) ? 3 : 2 }); continue; }
      const ch = ix.chapters.find((x) => words.every((w) => x.t.includes(w) || ix.title.includes(w)));
      if (ch) hits.push({ b, where: ch.c.title, score: 1 });
    }
    const by: Record<SortId, (a: Book, b: Book) => number> = {
      recent: (a, b) => b.created - a.created,
      opened: (a, b) => (opened[b.id] ?? 0) - (opened[a.id] ?? 0) || b.created - a.created,
      title: (a, b) => a.title.localeCompare(b.title, 'es', { sensitivity: 'base', numeric: true }),
      ready: (a, b) => readyOf.get(b.id)! - readyOf.get(a.id)!,
    };
    hits.sort((x, y) => (words.length ? y.score - x.score : 0) || by[sort](x.b, y.b));
    info.textContent = hits.length === books.length ? `${plural(books.length, 'libro', 'libros')}` : `${hits.length} de ${plural(books.length, 'libro', 'libros')}`;
    grid.replaceChildren(...hits.slice(0, shown).map(({ b, where }) => bookCard(b, el, nav, where)));
    if (!hits.length) grid.replaceChildren(h('div.empty.lib-none', {}, h('p', {}, words.length ? `Ningún libro coincide con «${query.trim()}».` : 'Ningún libro en este filtro.'),
      h('button', { onclick: () => { query = ''; search.value = ''; kind = ''; drawChips(); draw(); search.focus(); } }, 'Ver todos los libros')));
    more.replaceChildren(hits.length > shown ? h('button', { onclick: () => { shown += PAGE; draw(); } }, `Mostrar ${Math.min(PAGE, hits.length - shown)} más (quedan ${hits.length - shown})`) : '');
  };

  // «/» o Ctrl+F llevan al buscador mientras se ve la estantería.
  const onKey = (e: KeyboardEvent) => {
    if (!el.isConnected || !search.isConnected) { document.removeEventListener('keydown', onKey); return; }
    const typing = (e.target as HTMLElement)?.closest?.('input, textarea, select');
    if ((e.key === '/' && !typing) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f')) { e.preventDefault(); search.focus(); search.select(); }
    if (e.key === 'Escape' && document.activeElement === search && search.value) { search.value = ''; query = ''; draw(); }
  };
  document.addEventListener('keydown', onKey);

  el.replaceChildren(h('section.shelf', {},
    h('header.shelf-head', {},
      h('div', {}, h('h1', {}, 'Tus libros'),
        h('p', {}, 'Importa un libro en PGN, PDF o EPUB. Cada capítulo se convierte en posiciones que practicas en el tablero.')),
      h('button.primary', { onclick: () => importBook(nav) }, 'Importar libro')),
    books.length === 0
      ? h('div.empty', {}, h('h2', {}, 'Todavía no hay libros'),
          h('p', {}, 'Empieza por un PGN si lo tienes: es el formato que mejor se importa. Los PDF escaneados también sirven: la app busca los diagramas y te pide reconocer las piezas una sola vez.'),
          h('button.primary', { onclick: () => importBook(nav) }, 'Importar libro'))
      : h('div', {},
          h('div.lib-tools', {}, search, h('label.lib-sort', {}, h('span.small.muted', {}, 'Ordenar'), sortSel)),
          h('div.lib-filters', {}, chips, info),
          grid, more)));
  if (books.length) { drawChips(); draw(); }
  // Portadas que faltan (libros importados antes de que existieran): se generan sin bloquear la estantería.
  for (const b of books) {
    if (b.cover || !isPdfKind(b.kind)) continue;
    const blob = await db.file(b.id);
    if (!blob || !el.isConnected) continue;
    try {
      const doc = await openPdf(await blob.arrayBuffer());
      b.cover = await makeCover(doc);
      doc.loadingTask.destroy();
      const fresh = await db.book(b.id);
      if (fresh) { fresh.cover = b.cover; await db.saveBook(fresh); }
      const img = el.querySelector(`[data-cover="${b.id}"]`);
      if (img) img.replaceWith(coverEl(b));
    } catch { /* sin portada */ }
  }
}

function coverEl(b: Book) {
  return b.cover
    ? h('img.cover', { src: b.cover, alt: '', 'data-cover': b.id })
    : h(`div.cover.blank.${b.kind}`, { 'data-cover': b.id }, h('span', {}, b.title));
}

function bookCard(b: Book, el: HTMLElement, nav: Nav, where?: string) {
  const studies = b.chapters.flatMap((c) => c.studies);
  const ready = studies.filter(playable).length;
  const noLine = studies.filter((s) => s.pendingText === undefined && s.moves.length === 0).length;
  const open = () => nav.go('library', { bookId: b.id });
  const remove = async (e: Event) => {
    e.stopPropagation();
    if (await confirmBox(`¿Eliminar «${b.title}» (${KIND_LABEL[b.kind]}) y todos sus ejercicios? No se puede deshacer. Las posiciones que ya estén en tu repaso se conservan.`, 'Eliminar libro')) {
      await db.deleteBook(b.id);
      toast(`Eliminado: ${b.title}`, 'ok');
      renderShelf(el, nav);
    }
  };
  const old = readWithOld(b);
  return h('article.book-card', { onclick: open },
    coverEl(b),
    h('div.book-info', {},
      h('h3', {}, b.title),
      where ? h('div.small.lib-where', {}, `Capítulo: ${where}`) : '',
      h('div.small.muted', {}, `${KIND_LABEL[b.kind]} · ${plural(b.chapters.length, 'capítulo', 'capítulos')}`),
      h('div.small', {}, ready ? `${plural(ready, 'ejercicio listo', 'ejercicios listos')}` : 'Nada listo para practicar'),
      noLine ? h('div.small.muted', {}, `${plural(noLine, 'posición', 'posiciones')} sin solución`) : '',
      old ? h('div.small.notice', {}, 'Leído con el lector anterior: ábrelo para volver a leerlo.') : '',
      b.boardsPending ? h('div.small.notice', {}, `${plural(b.boardsPending, 'diagrama', 'diagramas')} por reconocer`) : ''),
    h('div.book-actions', {},
      h('button', { onclick: (e: Event) => { e.stopPropagation(); open(); } }, 'Abrir'),
      h('button.danger', { onclick: remove, 'aria-label': `Eliminar ${b.title}` }, 'Eliminar')));
}

async function makeCover(doc: PdfDoc): Promise<string> {
  const page = await doc.getPage(1);
  const base = page.getViewport({ scale: 1 });
  const vp = page.getViewport({ scale: 300 / base.width });
  const c = document.createElement('canvas');
  c.width = Math.round(vp.width); c.height = Math.round(vp.height);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  await page.render({ canvas: c, canvasContext: ctx, viewport: vp }).promise;
  page.cleanup();
  return c.toDataURL('image/jpeg', 0.82);
}

// ---------------------------------------------------------------- Importar y leer

async function importBook(nav: Nav) {
  const file = await pickFile('.pgn,.pdf,.epub');
  if (!file) return;
  const status = h('p', { 'data-busy': '' }, `Leyendo ${file.name}…`);
  const close = modal('Importando', h('div.stack', {}, status));
  try {
    const name = file.name.replace(/\.[^.]+$/, '');
    const ext = file.name.split('.').pop()!.toLowerCase();
    const book: Book = { id: uid(), title: name, kind: 'pgn', chapters: [], created: Date.now(), reader: READER };
    let report = '';

    if (ext === 'pgn') {
      const { chapters, errors } = pgnToChapters(await file.text());
      book.chapters = chapters;
      const n = chapters.reduce((a, c) => a + c.studies.length, 0);
      report = `${n} partidas en ${chapters.length} capítulos.` + (errors.length ? ` ${errors.length} con jugadas no válidas (se guardó hasta el error).` : '');
    } else if (ext === 'epub') {
      book.kind = 'epub';
      const { title, blocks } = await epubText(await file.arrayBuffer());
      book.title = title || name;
      const res = extractFromText(blocks);
      book.chapters = res.chapters;
      report = `${plural(res.games, 'partida', 'partidas')} en ${plural(res.chapters.length, 'capítulo', 'capítulos')}.`;
    } else if (ext === 'pdf') {
      const data = await file.arrayBuffer();
      await db.saveFile(book.id, new Blob([data], { type: 'application/pdf' }));
      report = await readPdf(book, data, (s) => (status.textContent = s));
    } else {
      throw new Error('Formato no admitido. Usa PGN, PDF o EPUB.');
    }

    await db.saveBook(book);
    close();
    toast(`Importado: ${report}`, 'ok');
    nav.go('library', { bookId: book.id });
  } catch (e: any) {
    close();
    toast(`No se pudo importar ${file.name}: ${e.message ?? e}`, 'error');
  }
}

/** Lee un PDF y rellena los capítulos del libro. Devuelve un resumen para el usuario. */
async function readPdf(book: Book, data: ArrayBuffer, say: (s: string) => void): Promise<string> {
  const doc = await openPdf(data.slice(0));
  try {
    book.pages = doc.numPages;
    book.reader = READER;
    book.boardsPending = undefined;
    try { book.cover = await makeCover(doc); } catch { /* sin portada */ }

    // 1) Diagramas dibujados con fuentes de ajedrez: se leen directamente del PDF.
    const vector = await readDiagrams(new Uint8Array(data.slice(0)), browserInflate, (p, n) => say(`Buscando diagramas… página ${p} de ${n}`));
    const { blocks, textPages } = await pdfText(doc, (p) => say(`Leyendo el texto… página ${p} de ${doc.numPages}`));
    if (vector.length >= 10) {
      book.kind = 'pdf-vector';
      const pageText = (b: { text: string; raw?: string }) => b.raw ?? b.text;
      const res = buildBook(vector, blocks.map(pageText).join('\n'), blocks.filter((b) => (b.page ?? 99) <= 12).map(pageText).join('\n'));
      book.chapters = res.chapters;
      const missing = res.positions - res.withSolution;
      return `${res.positions} diagramas en ${res.chapters.length} capítulos; ${res.withSolution} con su solución lista para practicar.`
        + (missing ? ` ${missing} sin solución reconocida.` : '');
    }

    // 2) Partidas del texto
    book.kind = textPages < doc.numPages * 0.3 ? 'pdf-scan' : 'pdf-text';
    say('Siguiendo las partidas del texto…');
    await new Promise((r) => setTimeout(r));
    const text = readMovetext(blocks);
    const chapters = text.chapters;

    // 3) Diagramas escaneados: se buscan en las páginas y se reconocen las piezas.
    const boards = await scanBoards(doc, (p, n, found) => say(`Buscando diagramas en las páginas… ${p} de ${n} (${found} encontrados)`));
    let diagramReport = '';
    if (boards.length) {
      say(`${plural(boards.length, 'diagrama encontrado', 'diagramas encontrados')}. Indica qué figura es cada grupo de casillas.`);
      const found = await labelBoards(book.id, book.title, boards);
      if (found) {
        const pages = blocks.filter((b) => !b.heading).map((b) => ({ page: b.page ?? 0, text: b.raw ?? b.text }));
        const res = diagramStudies(found, pages, text.fragments, chapters);
        placeByPage(chapters, res.studies);
        diagramReport = ` ${plural(res.positions, 'diagrama', 'diagramas')} reconocidos, ${res.withLine} con solución.`
          + (res.unreadable ? ` ${res.unreadable} no forman una posición válida y se omitieron.` : '');
      } else {
        book.boardsPending = boards.length;
        diagramReport = ` ${plural(boards.length, 'diagrama', 'diagramas')} por reconocer: hazlo desde el libro cuando quieras.`;
      }
    }
    book.chapters = chapters.filter((c) => c.studies.length);
    if (!book.chapters.length) book.chapters = [{ id: uid(), title: 'Capítulo 1', studies: [] }];
    return `${plural(text.games, 'partida', 'partidas')} en ${plural(book.chapters.length, 'capítulo', 'capítulos')}.${diagramReport}`;
  } finally {
    doc.loadingTask.destroy();
  }
}

/** Mete cada ejercicio en el capítulo de su página; sin capítulos, los agrupa de 30 en 30. */
function placeByPage(chapters: Chapter[], items: { page: number; study: Study }[]) {
  const withPage = chapters.filter((c) => c.page !== undefined).sort((a, b) => a.page! - b.page!);
  const real = withPage.filter((c) => c.title !== 'Inicio');
  if (real.length >= 3) {
    for (const it of items) {
      let target = withPage[0];
      for (const c of withPage) if (c.page! <= it.page) target = c;
      target.studies.push(it.study);
    }
    // Dentro de cada capítulo, en orden de página; los capítulos muy largos se parten en tramos.
    for (let i = 0; i < chapters.length; i++) {
      const c = chapters[i];
      c.studies.sort((a, b) => (a.page ?? 0) - (b.page ?? 0));
      if (c.studies.length <= 60) continue;
      const parts = chunk(c.studies, 30).map((studies, k, all) => ({
        id: k ? uid() : c.id, title: `${c.title} (${k + 1} de ${all.length})`, studies, page: studies[0].page ?? c.page,
      }));
      chapters.splice(i, 1, ...parts);
      i += parts.length - 1;
    }
    return;
  }
  // Sin capítulos reconocibles: tramos de 30 diagramas, con sus páginas, para moverse por el libro.
  const loose = chapters.flatMap((c) => c.studies);
  chapters.length = 0;
  const all = [...items.map((x) => x.study), ...loose].sort((a, b) => (a.page ?? 0) - (b.page ?? 0));
  chunk(all, 30).forEach((part, k) => {
    const from = part[0].page; const to = part[part.length - 1].page;
    chapters.push({ id: uid(), title: `Diagramas ${k * 30 + 1}–${k * 30 + part.length}${from ? ` · págs. ${from}–${to}` : ''}`, studies: part, page: from });
  });
}

function chunk<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

async function rereadBook(book: Book, after: () => void) {
  const blob = await db.file(book.id);
  if (!blob) return toast('No encuentro el PDF de este libro. Vuelve a importarlo.', 'error');
  const status = h('p', { 'data-busy': '' }, 'Volviendo a leer el libro…');
  const close = modal('Leyendo de nuevo', h('div.stack', {}, status));
  try {
    const copy: Book = { ...book, chapters: [] };
    const report = await readPdf(copy, await blob.arrayBuffer(), (s) => (status.textContent = s));
    await db.saveBook(copy);
    close();
    toast(`Leído de nuevo: ${report}`, 'ok');
    after();
  } catch (e: any) {
    close();
    toast(`No se pudo leer: ${e.message ?? e}`, 'error');
  }
}

// ---------------------------------------------------------------- Un libro

const lastChapter = (bookId: string) => localStorage.getItem(`chapter:${bookId}`) ?? undefined;
const PAGE_SIZE = 60;

async function renderBook(el: HTMLElement, nav: Nav, bookId: string, chapterId?: string) {
  const book = await db.book(bookId);
  if (!book) return nav.go('library');
  localStorage.setItem('lastBook', bookId);
  localStorage.setItem('book.opened', JSON.stringify({ ...openedMap(), [bookId]: Date.now() }));
  const isPdf = isPdfKind(book.kind);
  const chapters = book.chapters;
  let current = chapters.find((c) => c.id === (chapterId ?? lastChapter(bookId))) ?? chapters[0];
  let query = '';
  let shown = PAGE_SIZE;
  const save = async () => { await db.saveBook(book); draw(); };

  const toc = h('nav.toc', { 'aria-label': 'Capítulos' });
  const main = h('div.chapter-view');
  const search = h('input', { type: 'search', placeholder: 'Buscar en el libro', 'aria-label': 'Buscar en el libro' }) as HTMLInputElement;
  search.addEventListener('input', () => { query = search.value.trim().toLowerCase(); shown = PAGE_SIZE; draw(); });

  const studyRow = (ch: Chapter, s: Study) => {
    const pending = s.pendingText !== undefined;
    const meta = pending
      ? `Falta la posición${s.page ? ` · página ${s.page}` : ''}`
      : [s.moves.length ? plural(s.moves.length, 'jugada', 'jugadas') : 'Sin solución', s.page ? `página ${s.page}` : ''].filter(Boolean).join(' · ');
    return h('div.study', {},
      h('div', {},
        h('div.study-title', {}, s.title),
        h(`div.study-meta${pending ? '.pending' : ''}`, {}, meta),
        s.intro ? h('div.study-intro', {}, s.intro.length > 140 ? s.intro.slice(0, 140) + '…' : s.intro) : ''),
      h('div.row', {},
        pending
          ? isPdf
            ? h('button', { onclick: () => openViewer(book, s.page ?? 1, save, { chapterId: ch.id, studyId: s.id }) }, 'Marcar diagrama')
            : h('button', { onclick: () => editStudy(book, ch, s, save) }, 'Poner posición')
          : s.moves.length
            ? h('button', { onclick: () => nav.go('practice', { bookId, chapterId: ch.id, studyId: s.id }) }, 'Practicar')
            : h('button', { onclick: () => nav.go('analysis', { fen: s.fen }) }, 'Analizar'),
        isPdf && s.page ? h('button.ghost', { onclick: () => openViewer(book, s.page!, save) }, 'Ver página') : '',
        h('button.ghost', { onclick: () => editStudy(book, ch, s, save), 'aria-label': `Editar ${s.title}` }, 'Editar'),
        h('button.ghost', {
          onclick: async () => { if (await confirmBox(`¿Quitar «${s.title}» de este capítulo?`, 'Quitar')) { ch.studies = ch.studies.filter((x) => x !== s); save(); } },
          'aria-label': `Quitar ${s.title}`,
        }, 'Quitar')));
  };

  const go = (c: Chapter) => {
    current = c; shown = PAGE_SIZE; query = ''; search.value = '';
    localStorage.setItem(`chapter:${bookId}`, c.id);
    draw();
    main.scrollIntoView({ block: 'start' });
  };

  function drawToc() {
    toc.replaceChildren(...chapters.map((c, i) => {
      const r = c.studies.filter(playable).length;
      return h('button.toc-item', { 'aria-current': c === current ? 'true' : 'false', onclick: () => go(c) },
        h('span.toc-num', {}, String(i + 1)),
        h('span.toc-title', {}, c.title),
        h('span.toc-count', { title: `${r} de ${c.studies.length} listos para practicar` }, `${r}/${c.studies.length}`));
    }));
  }

  function drawChapter() {
    if (!current) { main.replaceChildren(h('p.muted', {}, 'Este libro no tiene capítulos todavía.')); return; }
    const idx = chapters.indexOf(current);
    const ch = current;
    let list: { ch: Chapter; s: Study }[];
    let heading: HTMLElement;
    if (query) {
      list = chapters.flatMap((c) => c.studies.filter((s) => `${s.title} ${s.intro ?? ''} ${s.page ?? ''}`.toLowerCase().includes(query)).map((s) => ({ ch: c, s })));
      heading = h('div.chapter-head', {}, h('h2', {}, `Resultados para «${query}»`), h('span.small.muted', {}, plural(list.length, 'ejercicio', 'ejercicios')));
    } else {
      list = ch.studies.map((s) => ({ ch, s }));
      const ready = ch.studies.filter(playable).length;
      heading = h('div.chapter-head', {},
        h('div', {}, h('div.small.muted', {}, `Capítulo ${idx + 1} de ${chapters.length}${ch.page ? ` · desde la página ${ch.page}` : ''}`), h('h2', {}, ch.title)),
        h('div.row', {},
          h('span.small.muted', {}, `${ready} de ${ch.studies.length} listos`),
          h('button', { onclick: () => editStudy(book!, ch, undefined, save) }, 'Añadir ejercicio'),
          h('button.primary', { disabled: ready === 0, onclick: () => nav.go('practice', { bookId, chapterId: ch.id }) }, 'Practicar capítulo')));
    }
    const rows = list.slice(0, shown).map(({ ch: c, s }) => studyRow(c, s));
    const more = list.length > shown
      ? h('button.more', { onclick: () => { shown += PAGE_SIZE; drawChapter(); } }, `Mostrar más (${list.length - shown} restantes)`)
      : '';
    const pager = query ? '' : h('div.chapter-pager', {},
      idx > 0 ? h('button', { onclick: () => go(chapters[idx - 1]) }, `‹ ${chapters[idx - 1].title}`) : h('span'),
      idx < chapters.length - 1 ? h('button', { onclick: () => go(chapters[idx + 1]) }, `${chapters[idx + 1].title} ›`) : h('span'));
    main.replaceChildren(heading,
      list.length === 0
        ? h('p.muted.small', {}, query ? 'Nada coincide con la búsqueda.' : isPdf ? 'Sin ejercicios. Abre las páginas y marca un diagrama para añadir el primero.' : 'Sin ejercicios todavía.')
        : h('div', {}, ...rows),
      more, pager);
  }

  function draw() { drawToc(); drawChapter(); }

  const total = chapters.flatMap((c) => c.studies);
  const old = readWithOld(book);
  el.replaceChildren(h('section.book-page', {},
    h('div.row', {}, h('button.ghost', { onclick: () => nav.go('library') }, '‹ Todos los libros')),
    h('header.book-head', {},
      book.cover ? h('img.cover.small-cover', { src: book.cover, alt: '' }) : '',
      h('div', {},
        h('h1', {}, book.title),
        h('p.muted', {}, `${KIND_LABEL[book.kind]} · ${plural(chapters.length, 'capítulo', 'capítulos')} · ${plural(total.filter(playable).length, 'ejercicio listo', 'ejercicios listos')}${book.pages ? ` · ${book.pages} páginas` : ''}`),
        h('div.row', {},
          isPdf && h('button', { onclick: () => openViewer(book, 1, save) }, 'Ver páginas'),
          isPdf && h('button', { onclick: async () => { if (await confirmBox(`¿Volver a leer «${book.title}»? Se sustituyen sus capítulos y ejercicios por los de la nueva lectura. Las posiciones que ya estén en tu repaso se conservan.`, 'Volver a leer')) rereadBook(book, () => renderBook(el, nav, bookId)); } }, 'Volver a leer'),
          h('button', {
            onclick: async () => {
              const t = await askText('Nombre del capítulo nuevo', '', 'Añadir capítulo');
              if (t) { const c: Chapter = { id: uid(), title: t, studies: [] }; book.chapters.push(c); current = c; save(); }
            },
          }, 'Añadir capítulo'),
          h('button', { onclick: async () => { const t = await askText('Título del libro', book.title, 'Renombrar'); if (t) { book.title = t; await db.saveBook(book); renderBook(el, nav, bookId, current?.id); } } }, 'Renombrar'),
          h('button.danger', {
            onclick: async () => { if (await confirmBox(`¿Eliminar «${book.title}» y todos sus ejercicios? Las posiciones que ya estén en tu repaso se conservan.`, 'Eliminar libro')) { await db.deleteBook(book.id); nav.go('library'); } },
          }, 'Eliminar')))),
    old ? h('div.banner', {},
      h('p', {}, 'Este libro se leyó con el lector anterior, que no seguía las partidas ni encontraba los diagramas escaneados. Vuelve a leerlo para aprovechar el nuevo.'),
      h('button.primary', { onclick: () => rereadBook(book, () => renderBook(el, nav, bookId)) }, 'Volver a leer el libro')) : '',
    !old && book.boardsPending ? h('div.banner', {},
      h('p', {}, `Hay ${plural(book.boardsPending, 'diagrama escaneado', 'diagramas escaneados')} sin reconocer. Para convertirlos en ejercicios, vuelve a leer el libro y nombra las piezas cuando te lo pida.`),
      h('button.primary', { onclick: () => rereadBook(book, () => renderBook(el, nav, bookId)) }, 'Reconocer diagramas')) : '',
    h('div.book-body', {},
      h('aside.toc-wrap', {}, search, toc),
      main)));
  draw();
}

function editStudy(book: Book, ch: Chapter, s: Study | undefined, save: () => void) {
  openEditor({
    bookId: book.id,
    study: s,
    pendingText: s?.pendingText,
    page: s?.page,
    onSave: (study) => {
      const i = s ? ch.studies.indexOf(s) : -1;
      if (i >= 0) ch.studies[i] = study; else ch.studies.push(study);
      save();
      toast('Ejercicio guardado', 'ok');
    },
  });
}

/** Tableros de la página ya dibujada, en píxeles del lienzo. */
function boardsOn(canvas: HTMLCanvasElement) {
  const { width: w, height: hh } = canvas;
  const img = canvas.getContext('2d')!.getImageData(0, 0, w, hh).data;
  const gray = new Uint8ClampedArray(w * hh);
  for (let i = 0; i < gray.length; i++) gray[i] = img[i * 4] * 0.299 + img[i * 4 + 1] * 0.587 + img[i * 4 + 2] * 0.114;
  return findBoards(gray, w, hh);
}

/**
 * Visor de páginas del PDF: arrastra un rectángulo sobre un diagrama para reconocerlo.
 * En el móvil los diagramas de la página se detectan solos y basta con tocarlos; si alguno falta, se marca a mano.
 */
async function openViewer(book: Book, startPage: number, save: () => void, target?: { chapterId: string; studyId: string }) {
  const blob = await db.file(book.id);
  if (!blob) return toast('No encuentro el PDF de este libro. Vuelve a importarlo.', 'error');
  const doc: PdfDoc = await openPdf(await blob.arrayBuffer());
  let page = Math.min(Math.max(1, startPage), doc.numPages);
  let sel: { x: number; y: number; w: number; h: number } | null = null;

  const canvas = h('canvas') as HTMLCanvasElement;
  const rectEl = h('div.sel-rect', { hidden: true });
  const wrap = h('div.page-canvas-wrap', {}, canvas, rectEl);
  // Móvil: tableros detectados, ampliación de la página y marcado a mano.
  let spots: HTMLElement[] = [];
  let zoom = 1;
  let byHand = !__MOBILE__;
  const hint = h('p.small.muted.viewer-hint', { role: 'status' });
  const zoomBtn = h('button', { 'aria-pressed': 'false', onclick: () => { zoom = zoom === 1 ? 2 : 1; zoomBtn.setAttribute('aria-pressed', String(zoom > 1)); draw(); } }, 'Ampliar');
  const handBtn = h('button', { 'aria-pressed': 'false', onclick: () => { byHand = !byHand; handBtn.setAttribute('aria-pressed', String(byHand)); wrap.classList.toggle('by-hand', byHand); showHint(); } }, 'Marcar a mano');
  const showHint = () => {
    hint.textContent = byHand ? 'Arrastra el dedo de una esquina a otra del tablero. Para volver a mover la página, desactiva «Marcar a mano».'
      : spots.length ? 'Toca un diagrama y pulsa «Reconocer diagrama».'
      : 'No veo diagramas en esta página. Si hay uno, usa «Marcar a mano».';
  };
  const pageInput = h('input', { type: 'number', min: 1, max: doc.numPages, value: page, style: 'width:80px', 'aria-label': 'Página' }) as HTMLInputElement;
  const chapterSel = h('select', { 'aria-label': 'Capítulo' },
    ...book.chapters.map((c) => h('option', { value: c.id, selected: c.id === target?.chapterId }, c.title))) as HTMLSelectElement;
  const pendingList = h('div.stack.small');
  const recognize = h('button.primary', { disabled: true, onclick: () => runRecognition() }, 'Reconocer diagrama') as HTMLButtonElement;

  const pendingOnPage = () => book.chapters.flatMap((c) => c.studies.filter((s) => s.pendingText !== undefined && s.page === page).map((s) => ({ c, s })));
  let chosen = target?.studyId ?? null;

  let drawing = 0;
  const draw = async () => {
    sel = null; rectEl.hidden = true; recognize.disabled = true;
    pageInput.value = String(page);
    const mine = ++drawing;
    await renderPage(doc, page, canvas, __MOBILE__ ? wrap.clientWidth * zoom : Math.min(820, window.innerWidth - 520));
    if (mine !== drawing) return;
    if (__MOBILE__) {
      for (const s of spots) s.remove();
      const k = canvas.getBoundingClientRect().width / canvas.width;
      spots = boardsOn(canvas).map((r, i) => h('button.board-spot', {
        'aria-label': `Diagrama ${i + 1}`, 'aria-pressed': 'false',
        style: `left:${r.x * k}px;top:${r.y * k}px;width:${r.w * k}px;height:${r.h * k}px`,
        onclick: (e: Event) => {
          sel = { x: r.x, y: r.y, w: r.w, h: r.h }; rectEl.hidden = true; recognize.disabled = false;
          for (const s of spots) s.setAttribute('aria-pressed', String(s === e.currentTarget));
        },
      }));
      wrap.append(...spots);
      showHint();
    }
    const list = pendingOnPage();
    if (!list.some((x) => x.s.id === chosen)) chosen = list[0]?.s.id ?? null;
    pendingList.replaceChildren(
      list.length ? h('span.muted', {}, 'Jugadas de esta página sin posición. Elige a cuál pertenece el diagrama:') : h('span.muted', {}, 'El ejercicio se creará en el capítulo elegido.'),
      ...list.map(({ s }) => h('label', {},
        h('input', { type: 'radio', name: 'frag', checked: s.id === chosen, onchange: () => (chosen = s.id) }),
        h('span', {}, s.pendingText!.slice(0, 80)))),
      list.length ? h('label', {}, h('input', { type: 'radio', name: 'frag', checked: chosen === null, onchange: () => (chosen = null) }), h('span', {}, 'Ninguno (ejercicio nuevo)')) : '');
  };

  // Selección con el ratón (o con el dedo, si se ha pedido marcar a mano)
  const [DOWN, MOVE, UP] = (__MOBILE__ ? ['pointerdown', 'pointermove', 'pointerup'] : ['mousedown', 'mousemove', 'mouseup']) as ['mousedown', 'mousemove', 'mouseup'];
  let start: { x: number; y: number } | null = null;
  const toCanvas = (e: MouseEvent) => {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (canvas.width / r.width), y: (e.clientY - r.top) * (canvas.height / r.height) };
  };
  wrap.addEventListener(DOWN, (e) => { if (!byHand) return; for (const s of spots) s.setAttribute('aria-pressed', 'false'); start = toCanvas(e); e.preventDefault(); });
  wrap.addEventListener(MOVE, (e) => {
    if (!start) return;
    const p = toCanvas(e);
    const scale = canvas.width / canvas.getBoundingClientRect().width;
    // Los diagramas son cuadrados: el rectángulo también.
    const side = Math.max(Math.abs(p.x - start.x), Math.abs(p.y - start.y));
    const x = p.x < start.x ? start.x - side : start.x;
    const y = p.y < start.y ? start.y - side : start.y;
    sel = { x, y, w: side, h: side };
    Object.assign(rectEl.style, {
      left: `${x / scale + canvas.offsetLeft}px`, top: `${y / scale + canvas.offsetTop}px`,
      width: `${side / scale}px`, height: `${side / scale}px`,
    });
    rectEl.hidden = false;
  });
  window.addEventListener(UP, function up() {
    if (!start) return;
    start = null;
    recognize.disabled = !sel || sel.w < 40;
  });

  const runRecognition = () => {
    if (!sel) return;
    const frag = chosen ? book.chapters.flatMap((c) => c.studies.map((s) => ({ c, s }))).find((x) => x.s.id === chosen) : undefined;
    openEditor({
      bookId: book.id,
      crop: { canvas, rect: sel },
      study: frag?.s,
      pendingText: frag?.s.pendingText,
      page,
      onSave: (study) => {
        if (frag) frag.c.studies[frag.c.studies.indexOf(frag.s)] = study;
        else book.chapters.find((c) => c.id === chapterSel.value)!.studies.push(study);
        db.saveBook(book);
        toast('Ejercicio guardado. Sigue con el siguiente diagrama.', 'ok');
        chosen = null;
        draw();
      },
    });
  };

  const go = (n: number) => { page = Math.min(Math.max(1, n), doc.numPages); draw(); };
  pageInput.addEventListener('change', () => go(Number(pageInput.value)));

  const pager = h('div.row.viewer-pager', {}, h('button', { onclick: () => go(page - 1) }, '‹ Anterior'), pageInput, h('span.muted', {}, `de ${doc.numPages}`), h('button', { onclick: () => go(page + 1) }, 'Siguiente ›'));
  modal(`${book.title} · páginas`, h('div.viewer', {},
    __MOBILE__ && pager,
    wrap,
    h('div.stack', {},
      __MOBILE__ ? h('div.row.viewer-tools', {}, zoomBtn, handBtn) : pager,
      __MOBILE__ ? hint : h('p.small.muted', {}, 'Arrastra sobre un diagrama, ajustando el cuadro al borde del tablero, y pulsa «Reconocer diagrama».'),
      recognize,
      h('label.stack', {}, h('span.small.muted', {}, 'Añadir los ejercicios nuevos a'), chapterSel),
      pendingList)), { wide: true, onClose: () => { doc.loadingTask.destroy(); save(); } });
  draw();
}
