import { Chessground } from 'chessground';
import type { Api } from 'chessground/api';
import type { Key, Color } from 'chessground/types';
import type { DrawShape } from 'chessground/draw';
import { Chess, type Move } from 'chess.js';

export type { Api, Key, Color, DrawShape };

export function dests(chess: Chess): Map<Key, Key[]> {
  const m = new Map<Key, Key[]>();
  for (const mv of chess.moves({ verbose: true })) {
    const list = m.get(mv.from as Key) ?? [];
    list.push(mv.to as Key);
    m.set(mv.from as Key, list);
  }
  return m;
}

export type PromoPiece = 'q' | 'n' | 'r' | 'b';
const PROMO_ORDER: PromoPiece[] = ['q', 'n', 'r', 'b'];
const PROMO_ROLE: Record<PromoPiece, string> = { q: 'queen', n: 'knight', r: 'rook', b: 'bishop' };
const PROMO_NAME: Record<PromoPiece, string> = { q: 'Dama', n: 'Caballo', r: 'Torre', b: 'Alfil' };

/**
 * Muestra sobre el tablero las cuatro piezas a las que puede coronar un peón
 * que llega a `to`. Devuelve la elegida, o null si se anula (clic fuera o Esc).
 */
export function pickPromotion(wrap: HTMLElement, to: Key, color: Color, orientation: Color): Promise<PromoPiece | null> {
  wrap.querySelector('.promo-pick')?.dispatchEvent(new Event('cancel'));
  return new Promise((resolve) => {
    const file = to.charCodeAt(0) - 97, rank = Number(to[1]);
    const col = orientation === 'white' ? file : 7 - file;
    const row = orientation === 'white' ? 8 - rank : rank - 1;
    const down = row === 0;
    const layer = document.createElement('div');
    layer.className = 'promo-pick';
    layer.setAttribute('role', 'dialog');
    layer.setAttribute('aria-label', 'Elige la pieza para coronar');
    const prevFocus = document.activeElement as HTMLElement | null;
    const done = (v: PromoPiece | null) => {
      layer.remove();
      document.removeEventListener('keydown', onKey, true);
      prevFocus?.focus?.({ preventScroll: true });
      resolve(v);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(null); }
      const k = e.key.toLowerCase() as PromoPiece;
      if (PROMO_ORDER.includes(k) || k === ('d' as string) || k === ('c' as string) || k === ('t' as string) || k === ('a' as string)) {
        e.preventDefault(); e.stopPropagation();
        done(({ d: 'q', c: 'n', t: 'r', a: 'b' } as Record<string, PromoPiece>)[k] ?? k);
      }
    };
    PROMO_ORDER.forEach((p, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'promo-opt';
      b.title = b.ariaLabel = PROMO_NAME[p];
      b.style.left = `${col * 12.5}%`;
      b.style.top = `${(down ? row + i : row - i) * 12.5}%`;
      const pc = document.createElement('piece');
      pc.className = `${PROMO_ROLE[p]} ${color}`;
      b.append(pc);
      b.addEventListener('click', (e) => { e.stopPropagation(); done(p); });
      layer.append(b);
    });
    layer.addEventListener('pointerdown', (e) => { if (e.target === layer) { e.preventDefault(); done(null); } });
    layer.addEventListener('cancel', () => done(null));
    document.addEventListener('keydown', onKey, true);
    wrap.append(layer);
    (layer.firstElementChild as HTMLElement).focus({ preventScroll: true });
  });
}

export const turnColor = (chess: Chess): Color => (chess.turn() === 'w' ? 'white' : 'black');

export interface BoardOptions {
  orientation?: Color;
  /** Bando que el usuario puede mover; 'both' para análisis libre. */
  userColor?: Color | 'both' | 'none';
  onMove?: (from: Key, to: Key) => void;
}

/** Tablero ligado a una partida de chess.js. */
export class Board {
  api: Api;
  chess: Chess;
  private opts: BoardOptions;
  private el: HTMLElement;

  constructor(el: HTMLElement, chess: Chess, opts: BoardOptions = {}) {
    this.chess = chess;
    this.el = el;
    this.opts = opts;
    this.api = Chessground(el, {
      fen: chess.fen(),
      orientation: opts.orientation ?? 'white',
      coordinates: true,
      animation: { enabled: true, duration: 180 },
      highlight: { lastMove: true, check: true },
      premovable: { enabled: false },
      drawable: { enabled: true, visible: true },
      movable: { free: false, showDests: true, events: { after: (o, d) => this.opts.onMove?.(o, d) } },
    });
    this.sync();
  }

  setUserColor(c: BoardOptions['userColor']) { this.opts.userColor = c; this.sync(); }
  setOrientation(c: Color) { this.api.set({ orientation: c }); }
  setOnMove(fn: BoardOptions['onMove']) { this.opts.onMove = fn; }

  /** Redibuja el tablero según la partida. */
  sync(lastMove?: [Key, Key]) {
    // Si la vista cambia de posición con el selector de coronación abierto, se anula.
    this.el.querySelector('.promo-pick')?.dispatchEvent(new Event('cancel'));
    const color = turnColor(this.chess);
    const user = this.opts.userColor ?? 'both';
    const canMove = user !== 'none' && (user === 'both' || user === color);
    const hist = this.chess.history({ verbose: true });
    const last = lastMove ?? (hist.length ? [hist[hist.length - 1].from as Key, hist[hist.length - 1].to as Key] as [Key, Key] : undefined);
    this.api.set({
      fen: this.chess.fen(),
      turnColor: color,
      check: this.chess.isCheck(),
      lastMove: last,
      movable: { color: canMove ? color : undefined, dests: canMove ? dests(this.chess) : new Map() },
    });
  }

  /**
   * Si la jugada recién hecha en el tablero lleva un peón a la última fila,
   * pregunta a qué pieza corona. undefined: no es coronación; null: anulada
   * (el tablero vuelve a la posición anterior).
   */
  async promotion(_from: Key, to: Key): Promise<PromoPiece | null | undefined> {
    const pc = this.api.state.pieces.get(to);
    if (pc?.role !== 'pawn' || (to[1] !== '8' && to[1] !== '1')) return undefined;
    const choice = await pickPromotion(this.el, to, pc.color, this.api.state.orientation);
    if (choice === null) this.sync();
    return choice;
  }

  /** Aplica en chess.js una jugada hecha en el tablero, preguntando la pieza si corona. null si es ilegal o se anula. */
  async tryUserMove(from: Key, to: Key): Promise<Move | null> {
    const promotion = await this.promotion(from, to);
    if (promotion === null) return null;
    try {
      return this.chess.move({ from, to, promotion });
    } catch {
      return null;
    }
  }

  shapes(s: DrawShape[]) { this.api.setAutoShapes(s); }
  /** Cambia la partida que muestra el tablero y quita cualquier pieza seleccionada. */
  show(chess: Chess) { this.chess = chess; this.api.selectSquare(null); }
  destroy() { this.el.querySelector('.promo-pick')?.dispatchEvent(new Event('cancel')); this.api.destroy(); }
}

export function uciToMove(uci: string) {
  return { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] };
}

export const moveToUci = (m: Move) => m.from + m.to + (m.promotion ?? '');
