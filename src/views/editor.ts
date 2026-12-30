import { Chessground } from 'chessground';
import type { Api } from 'chessground/api';
import type { Key, Piece, Role } from 'chessground/types';
import { Chess } from 'chess.js';
import { db, uid, START_FEN, type Study } from '../db';
import { h, modal, toast } from '../ui';
import { classify, fenToLabels, labelsToFen, learn, squareVectors } from '../importers/diagram';
import { playFragment } from '../importers/text';
import { Board } from '../board';

const ROLES: Record<string, Role> = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight', P: 'pawn' };
const GLYPH: Record<string, string> = { wK: '♔', wQ: '♕', wR: '♖', wB: '♗', wN: '♘', wP: '♙', bK: '♚', bQ: '♛', bR: '♜', bB: '♝', bN: '♞', bP: '♟' };

export interface EditorInput {
  bookId: string;
  crop?: { canvas: HTMLCanvasElement; rect: { x: number; y: number; w: number; h: number } };
  study?: Study;
  pendingText?: string;
  page?: number;
  onSave: (study: Study) => void;
}

/** Castling solo si rey y torre están en su casilla inicial. */
function inferCastling(board: string): string {
  const rows = board.split('/');
  const expand = (r: string) => r.replace(/\d/g, (d) => '.'.repeat(Number(d)));
  const r1 = expand(rows[7]); const r8 = expand(rows[0]);
  let c = '';
  if (r1[4] === 'K') { if (r1[7] === 'R') c += 'K'; if (r1[0] === 'R') c += 'Q'; }
  if (r8[4] === 'k') { if (r8[7] === 'r') c += 'k'; if (r8[0] === 'r') c += 'q'; }
  return c || '-';
}

export async function openEditor(input: EditorInput) {
  let vectors: number[][] | null = null;
  let unsure: boolean[] = [];
  let startFen = input.study?.fen || START_FEN;
  let whiteToMove = startFen.split(' ')[1] !== 'b';

  if (input.crop) {
    vectors = squareVectors(input.crop.canvas, input.crop.rect);
    const templates = await db.templates(input.bookId);
    const res = classify(vectors, templates);
    unsure = res.unsure;
    startFen = labelsToFen(res.labels, true);
  }

  let tool: string | null = null;
  let flippedDiagram = false;
  const boardEl = h('div.board');
  const api: Api = Chessground(boardEl, {
    fen: startFen,
    orientation: 'white',
    movable: { free: true, color: 'both' },
    draggable: { deleteOnDropOff: true },
    premovable: { enabled: false },
    highlight: { lastMove: false },
    animation: { enabled: false },
    events: {
      select: (key: Key) => {
        if (!tool) return;
        const piece: Piece | undefined = tool === 'x' ? undefined : { color: tool[0] === 'w' ? 'white' : 'black', role: ROLES[tool[1]] };
        api.setPieces(new Map([[key, piece]]));
        api.selectSquare(null);
        refreshUnsure();
      },
    },
  });

  const refreshUnsure = () => {
    if (!unsure.some(Boolean)) return api.setAutoShapes([]);
    const files = 'abcdefgh';
    api.setAutoShapes(unsure.flatMap((u, i) => (u ? [{ orig: `${files[i % 8]}${8 - Math.floor(i / 8)}` as Key, brush: 'yellow' }] : [])));
  };
  refreshUnsure();

  const paletteButtons: HTMLButtonElement[] = [];
  const palette = h('div.palette', {},
    ...['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP'].map((p) => {
      const b = h('button', { title: `Colocar ${GLYPH[p]}`, 'aria-pressed': 'false', onclick: () => setTool(tool === p ? null : p) }, GLYPH[p]) as HTMLButtonElement;
      b.dataset.tool = p; paletteButtons.push(b); return b;
    }));
  const eraser = h('button', { 'aria-pressed': 'false', onclick: () => setTool(tool === 'x' ? null : 'x') }, 'Borrar pieza') as HTMLButtonElement;
  eraser.dataset.tool = 'x'; paletteButtons.push(eraser);
  const setTool = (t: string | null) => {
    tool = t;
    paletteButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tool === t)));
  };

  const sideSel = h('select', { onchange: (e: Event) => { whiteToMove = (e.target as HTMLSelectElement).value === 'w'; } },
    h('option', { value: 'w', selected: whiteToMove }, 'Juegan las blancas'),
    h('option', { value: 'b', selected: !whiteToMove }, 'Juegan las negras')) as HTMLSelectElement;

  const title = h('input', { type: 'text', value: input.study?.title ?? (input.page ? `Ejercicio p. ${input.page}` : 'Ejercicio'), 'aria-label': 'Título' }) as HTMLInputElement;
  const intro = h('textarea', { placeholder: 'Enunciado o comentario (opcional)', 'aria-label': 'Comentario' }, input.study?.intro ?? '') as HTMLTextAreaElement;
  const solution = h('textarea', { placeholder: 'Solución, por ejemplo: 1.Txe3 fxe3 2.Dg4+ Rh8', 'aria-label': 'Solución' },
    input.pendingText ?? input.study?.pendingText ?? (input.study?.moves.map((m) => m.san).join(' ') ?? '')) as HTMLTextAreaElement;
  const check = h('p.small.muted', {}, '');

  const fullFen = () => {
    const board = api.getFen();
    return `${board} ${whiteToMove ? 'w' : 'b'} ${inferCastling(board)} - 0 1`;
  };

  const validate = (): string | null => {
    const fen = fullFen();
    try { new Chess(fen); } catch (e: any) { return `La posición no es válida: ${e.message ?? e}`; }
    return null;
  };

  // Grabar la solución jugando en el tablero
  let recorder: Board | null = null;
  const recordWrap = h('div');
  const recordBtn = h('button', {
    onclick: () => {
      if (recorder) { stopRecording(); return; }
      const err = validate();
      if (err) return toast(err, 'error');
      const chess = new Chess(fullFen());
      solution.value = '';
      boardEl.style.display = 'none';
      const el = h('div.board');
      recordWrap.replaceChildren(el);
      recorder = new Board(el, chess, {
        userColor: 'both',
        onMove: async (o, d) => {
          const mv = await recorder!.tryUserMove(o, d);
          if (mv) solution.value += (solution.value ? ' ' : '') + mv.san;
          recorder!.sync();
        },
      });
      recordBtn.textContent = 'Terminar de grabar';
      check.textContent = 'Juega la solución en el tablero; se escribe sola.';
    },
  }, 'Jugar la solución en el tablero') as HTMLButtonElement;
  const stopRecording = () => {
    recorder?.destroy(); recorder = null;
    recordWrap.replaceChildren();
    boardEl.style.display = '';
    recordBtn.textContent = 'Jugar la solución en el tablero';
    api.redrawAll();
  };

  const testSolution = () => {
    const err = validate();
    if (err) { check.textContent = err; return null; }
    const res = playFragment(fullFen(), solution.value);
    check.textContent = res.stoppedAt
      ? `Leí ${res.moves.length} jugadas; «${res.stoppedAt}» no es legal en esa posición.`
      : `${res.moves.length} jugadas válidas.`;
    return res;
  };

  const save = async () => {
    stopRecording();
    const err = validate();
    if (err) return toast(err, 'error');
    const res = playFragment(fullFen(), solution.value);
    if (res.moves.length === 0) return toast('Escribe o juega al menos una jugada de la solución.', 'error');
    if (res.stoppedAt) return toast(`«${res.stoppedAt}» no es legal en esa posición. Corrige la solución o la posición.`, 'error');
    if (vectors) {
      let labels = fenToLabels(api.getFen());
      if (flippedDiagram) labels = labels.reverse();
      await db.saveTemplates(input.bookId, learn(await db.templates(input.bookId), vectors, labels));
    }
    input.onSave({
      id: input.study?.id ?? uid(),
      title: title.value.trim() || 'Ejercicio',
      fen: fullFen(),
      moves: res.moves,
      intro: intro.value.trim() || undefined,
      page: input.page ?? input.study?.page,
    });
    close();
  };

  const body = h('div.editor', {},
    h('div.stack', {}, boardEl, recordWrap,
      h('div.row', {},
        h('button.ghost', { onclick: () => { api.toggleOrientation(); } }, 'Girar tablero'),
        h('button.ghost', { onclick: () => { api.set({ fen: '8/8/8/8/8/8/8/8' }); unsure = []; refreshUnsure(); } }, 'Vaciar'),
        h('button.ghost', { onclick: () => { api.set({ fen: START_FEN }); unsure = []; refreshUnsure(); } }, 'Posición inicial'),
        vectors && h('button.ghost', {
          onclick: () => {
            flippedDiagram = !flippedDiagram;
            const labels = fenToLabels(api.getFen()).reverse();
            api.set({ fen: labelsToFen(labels, true).split(' ')[0] });
            unsure = unsure.reverse(); refreshUnsure();
          },
        }, 'El diagrama está visto desde las negras'))),
    h('div.stack', {},
      input.crop && h('p.unsure-note', {}, unsure.some(Boolean)
        ? 'Las casillas marcadas en amarillo son dudosas: revísalas. Cada corrección enseña a la app las piezas de este libro.'
        : 'Revisa la posición. Cada diagrama que confirmes mejora el reconocimiento de este libro.'),
      h('div.stack', {}, h('span.small.muted', {}, __MOBILE__ ? 'Elige una pieza y toca las casillas. Para quitar una, usa «Borrar pieza».' : 'Elige una pieza y haz clic en las casillas. Arrastra fuera del tablero para quitar.'), palette, h('div.row', {}, eraser, sideSel)),
      h('label.stack', {}, h('span.small.muted', {}, 'Título'), title),
      h('label.stack', {}, h('span.small.muted', {}, 'Enunciado'), intro),
      h('label.stack', {}, h('span.small.muted', {}, 'Solución del libro'), solution),
      h('div.row', {}, recordBtn, h('button', { onclick: testSolution }, 'Comprobar')),
      check,
      h('div.row.end', {}, h('button.primary', { onclick: save }, 'Guardar ejercicio'))));

  const close = modal(input.crop ? 'Diagrama reconocido' : 'Ejercicio', body, { wide: true, onClose: () => { recorder?.destroy(); api.destroy(); } });
  requestAnimationFrame(() => api.redrawAll());
}
