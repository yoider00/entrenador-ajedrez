// Lectura de los diagramas de un libro escaneado: busca los tableros en todas las
// páginas, agrupa las casillas por parecido y pide nombrar cada grupo una vez.
import { get, set } from '../store';
import type { PdfDoc } from '../importers/pdf';
import { findBoards } from '../importers/boards';
import { boardLabels, clusterTiles, cutTiles, tileImage, plausible, looksEmpty, inferredLabel, looksFlipped, TILE, type BoardTiles, type Cluster } from '../importers/tiles';
import type { FoundBoard } from '../importers/rasterbook';
import { h, modal } from '../ui';

const SCAN_WIDTH = 1000;
const THUMB_CELL = 36;

/** Recorre las páginas buscando tableros. */
export async function scanBoards(doc: PdfDoc, onPage: (p: number, n: number, found: number) => void): Promise<BoardTiles[]> {
  const out: BoardTiles[] = [];
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const thumb = document.createElement('canvas');
  thumb.width = thumb.height = THUMB_CELL * 8;
  const tctx = thumb.getContext('2d')!;
  for (let p = 1; p <= doc.numPages; p++) {
    onPage(p, doc.numPages, out.length);
    const page = await doc.getPage(p);
    const base = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: SCAN_WIDTH / base.width });
    canvas.width = Math.round(vp.width); canvas.height = Math.round(vp.height);
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    try { await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise; } catch { page.cleanup(); continue; }
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const gray = new Uint8ClampedArray(canvas.width * canvas.height);
    for (let i = 0; i < gray.length; i++) gray[i] = img[i * 4] * 0.299 + img[i * 4 + 1] * 0.587 + img[i * 4 + 2] * 0.114;
    for (const rect of findBoards(gray, canvas.width, canvas.height)) {
      const { tiles, empty, dark, fine } = cutTiles(gray, canvas.width, rect);
      // Solo se guardan las casillas con figura, para ahorrar memoria.
      tctx.drawImage(canvas, rect.x, rect.y, rect.w, rect.h, 0, 0, thumb.width, thumb.height);
      out.push({ page: p, rect, pageSize: { w: canvas.width, h: canvas.height }, tiles: tiles.map((t, i) => (empty[i] && fine.empty[i] ? new Float32Array(0) : t)), empty, dark, fine, thumb: thumb.toDataURL('image/jpeg', 0.8) });
    }
    page.cleanup();
  }
  return out;
}

/** La casilla de muestra de un grupo, en color si el tablero guardó su miniatura. */
function sampleImage(boards: BoardTiles[], c: Cluster): HTMLElement {
  const size = TILE * 3;
  const at = c.sampleAt;
  const src = at && boards[at.board].thumb;
  if (!at || !src) return h('img', { src: tileImage(c.sample, 3), width: size, height: size, alt: `Grupo ${c.id + 1}` });
  const cv = h('canvas', { width: size, height: size, role: 'img', 'aria-label': `Grupo ${c.id + 1}` }) as HTMLCanvasElement;
  const img = new Image();
  img.onload = () => {
    const x = (at.square % 8) * THUMB_CELL; const y = Math.floor(at.square / 8) * THUMB_CELL;
    cv.getContext('2d')!.drawImage(img, x, y, THUMB_CELL, THUMB_CELL, 0, 0, size, size);
  };
  img.src = src;
  return cv;
}

interface SavedKey { kind: string; centroid: number[]; label: string }
/** Clase de casilla de un grupo: solo se comparan grupos de la misma agrupación y el mismo color. */
const kindOf = (c: Cluster) => (c.mode === 'fine' ? `fine:${c.parity}` : `scan:${+c.dark}`);
// Lo nombrado se guarda por libro; la versión cambia cuando cambia la huella de las casillas.
const savedKey = (bookId: string) => `pieces2:${bookId}`;

const PIECES: { label: string; glyph: string; name: string }[] = [
  { label: 'wK', glyph: '♔', name: 'Rey blanco' }, { label: 'wQ', glyph: '♕', name: 'Dama blanca' }, { label: 'wR', glyph: '♖', name: 'Torre blanca' },
  { label: 'wB', glyph: '♗', name: 'Alfil blanco' }, { label: 'wN', glyph: '♘', name: 'Caballo blanco' }, { label: 'wP', glyph: '♙', name: 'Peón blanco' },
  { label: 'bK', glyph: '♚', name: 'Rey negro' }, { label: 'bQ', glyph: '♛', name: 'Dama negra' }, { label: 'bR', glyph: '♜', name: 'Torre negra' },
  { label: 'bB', glyph: '♝', name: 'Alfil negro' }, { label: 'bN', glyph: '♞', name: 'Caballo negro' }, { label: 'bP', glyph: '♟', name: 'Peón negro' },
];

const dist = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) { const d = a[i] - b[i]; s += d * d; }
  return s / a.length;
};

/**
 * Pide nombrar los grupos de casillas y devuelve las etiquetas de cada tablero.
 * null si el usuario lo deja para más tarde.
 */
export async function labelBoards(bookId: string, title: string, boards: BoardTiles[]): Promise<FoundBoard[] | null> {
  const clusters = clusterTiles(boards);
  // Lo aprendido en una lectura anterior del mismo libro pone nombre a los grupos conocidos.
  const saved: SavedKey[] = (await get(savedKey(bookId))) ?? [];
  for (const c of clusters) {
    let best: SavedKey | null = null; let bestD = Infinity;
    for (const s of saved) { if (s.kind !== kindOf(c) || s.centroid.length !== c.centroid.length) continue; const d = dist(c.centroid, s.centroid); if (d < bestD) { bestD = d; best = s; } }
    if (best && bestD < (c.mode === 'fine' ? 0.02 : 0.01)) c.label = best.label;
    else if (looksEmpty(c)) c.label = 'x';
  }
  // Los grupos grandes se nombran a mano; los pequeños toman la figura del grupo más parecido.
  const tilesTotal = clusters.reduce((n, c) => n + c.members.length, 0);
  // En un libro corto se enseñan todos: son pocos y así ningún diagrama queda a medias.
  // Si no, los que cubren el 95 % de las casillas (hasta 80 grupos), para que la mayoría
  // de los diagramas se pueda leer sin abrir los pequeños.
  const sizes = clusters.map((c) => c.members.length).sort((x, y) => y - x);
  let covered = 0; let k = 0;
  while (k < sizes.length && covered < tilesTotal * 0.95) covered += sizes[k++];
  const minMain = clusters.length <= 80 ? 0 : Math.max(3, sizes[Math.min(k, 80) - 1] ?? 3);
  const main = clusters.filter((c) => c.members.length >= minMain);
  const small = clusters.filter((c) => c.members.length < minMain);

  return new Promise((resolve) => {
    let done = false;
    const left = h('span.muted');
    const valid = h('span.muted');
    const update = () => {
      const missing = main.filter((c) => !c.label).length;
      const unknown = small.filter((c) => !inferredLabel(c, clusters)).length;
      left.textContent = missing ? `Faltan ${missing} ${missing === 1 ? 'grupo' : 'grupos'} por nombrar.`
        : unknown ? `Todos los grupos grandes tienen nombre. ${unknown} pequeños no se parecen a ninguno: ábrelos abajo si quieres más diagramas.`
        : 'Todos los grupos tienen nombre.';
      const labels = boardLabels(boards, clusters);
      const ok = labels.filter(plausible).length;
      valid.textContent = `${ok} de ${boards.length} diagramas forman una posición válida.`;
    };
    const card = (c: Cluster) => {
      const el = h('div.piece-group', { 'data-empty': String(!c.label) });
      const buttons = [...PIECES, { label: 'x', glyph: '·', name: 'No es una pieza' }].map((p) =>
        h('button.piece-pick', {
          type: 'button', title: p.name, 'aria-label': p.name, 'aria-pressed': String(c.label === p.label),
          onclick: () => {
            c.label = p.label;
            el.dataset.empty = 'false';
            for (const b of el.querySelectorAll('button.piece-pick')) b.setAttribute('aria-pressed', String(b === btnFor(p.label)));
            update();
            saveSoon();
          },
        }, p.glyph));
      const btnFor = (label: string) => buttons[[...PIECES.map((x) => x.label), 'x'].indexOf(label)];
      el.append(
        sampleImage(boards, c),
        h('div.small.muted', {}, `${c.members.length} ${c.members.length === 1 ? 'casilla' : 'casillas'}`),
        h('div.piece-picks', {}, ...buttons));
      return el;
    };
    // Cada nombre se guarda al momento: si la ventana se cierra o el libro se vuelve a leer,
    // lo ya nombrado vuelve a aparecer en la siguiente lectura.
    const save = () => set(savedKey(bookId), clusters.filter((c) => c.label).map((c) => ({ kind: kindOf(c), centroid: Array.from(c.centroid, (v) => Math.round(v * 1000) / 1000), label: c.label! })));
    let saveTimer = 0;
    const saveSoon = () => { clearTimeout(saveTimer); saveTimer = window.setTimeout(() => void save(), 400); };
    const finish = async (ok: boolean) => {
      done = true;
      clearTimeout(saveTimer);
      close();
      await save();
      if (!ok) return resolve(null);
      const labels = boardLabels(boards, clusters);
      // Los diagramas vistos desde las negras se giran para leerlos como de costumbre.
      resolve(boards.map((b, i) => ({ page: b.page, labels: looksFlipped(labels[i]) ? [...labels[i]].reverse() : labels[i] })));
    };
    const body = h('div.stack', {},
      h('p', {}, `Encontré ${boards.length} diagramas. Sus casillas están agrupadas por parecido: dime qué figura hay en cada grupo y leeré todas las posiciones. Lo que no sea una figura (casillas vacías, manchas, números), márcalo con «·»; las que parecen vacías ya vienen marcadas.`),
      h('div.piece-groups', {}, ...main.map(card)),
      small.length ? h('details.small-groups', {},
        h('summary', {}, `Grupos pequeños (${small.length}): toman solos la figura del grupo más parecido. Ábrelos solo si quieres revisarlos.`),
        h('div.piece-groups', {}, ...small.map(card))) : '',
      h('div.row.spread', {},
        h('div.stack', {}, left, valid),
        h('div.row', {},
          h('button', { onclick: () => finish(false) }, 'Más tarde'),
          h('button.primary', { onclick: () => finish(true) }, 'Leer los diagramas'))));
    const close = modal(`Piezas de «${title}»`, body, { wide: true, onClose: () => { if (!done) { done = true; clearTimeout(saveTimer); void save(); resolve(null); } } });
    update();
  });
}
