// Motor común de "resuelve la línea": lo usan el repaso y la táctica.
import { Chess } from 'chess.js';
import { Board, uciToMove, moveToUci, type Key, type Color } from '../board';

export interface SolverEvents {
  /** `fen` es la posición antes de la jugada. */
  onCorrect(san: string, fen: string): void;
  onOpponent?(san: string, fen: string): void;
  onWrong(legal: boolean, mistakes: number): void;
  onDone(mistakes: number): void;
}

export class LineSolver {
  board: Board;
  chess = new Chess();
  line: string[] = [];
  index = 0;
  mistakes = 0;
  user: Color = 'white';
  done = false;
  startFen = new Chess().fen();
  /** Jugada que se está mirando hacia atrás; null = la posición en juego. */
  view: number | null = null;
  private timer = 0;
  private boardEl: HTMLElement;

  constructor(boardEl: HTMLElement, private ev: SolverEvents) {
    this.boardEl = boardEl;
    this.board = new Board(boardEl, this.chess, { userColor: 'none', onMove: (o, d) => this.onMove(o, d) });
  }

  /** Empieza: `autoFirst` juega la primera jugada de la línea por el rival (problemas de Lichess). */
  load(fen: string, line: string[], autoFirst = false) {
    clearTimeout(this.timer);
    this.chess = new Chess(fen);
    this.startFen = fen;
    this.view = null;
    this.board.show(this.chess);
    this.line = line;
    this.index = 0;
    this.mistakes = 0;
    this.done = false;
    const firstMover: Color = this.chess.turn() === 'w' ? 'white' : 'black';
    this.user = autoFirst ? (firstMover === 'white' ? 'black' : 'white') : firstMover;
    this.board.setOrientation(this.user);
    this.board.shapes([]);
    this.board.setUserColor('none');
    this.board.sync();
    if (autoFirst) this.timer = window.setTimeout(() => this.opponentMove(), 650);
    else this.board.setUserColor(this.user);
  }

  private opponentMove() {
    this.live(false);
    if (this.index >= this.line.length) return this.finish();
    const fen = this.chess.fen();
    const mv = this.chess.move(uciToMove(this.line[this.index]));
    this.index++;
    this.ev.onOpponent?.(mv.san, fen);
    this.board.sync([mv.from as Key, mv.to as Key]);
    if (this.index >= this.line.length) return this.finish();
    this.board.setUserColor(this.user);
  }

  private async onMove(from: Key, to: Key) {
    if (this.done) return;
    const promo = await this.board.promotion(from, to);
    if (promo === null || this.done) return;
    const expected = this.line[this.index];
    const probe = new Chess(this.chess.fen());
    let uci: string | null = null; let mate = false; let san = '';
    try {
      const mv = probe.move({ from, to, promotion: promo });
      uci = moveToUci(mv); san = mv.san; mate = probe.isCheckmate();
    } catch { uci = null; }

    // Se acepta la jugada esperada o cualquier mate (como en Lichess).
    if (uci && (uci === expected || mate)) {
      const fen = this.chess.fen();
      const mv = this.chess.move(uci.length > 4 ? { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] } : { from: uci.slice(0, 2), to: uci.slice(2, 4) });
      this.index++;
      this.board.shapes([]);
      this.board.sync([mv.from as Key, mv.to as Key]);
      this.ev.onCorrect(san, fen);
      if (mate || this.index >= this.line.length) return this.finish();
      this.board.setUserColor('none');
      this.timer = window.setTimeout(() => this.opponentMove(), 450);
      return;
    }
    this.board.sync();
    this.boardEl.classList.remove('shake'); void this.boardEl.offsetWidth; this.boardEl.classList.add('shake');
    this.mistakes++;
    this.ev.onWrong(Boolean(uci), this.mistakes);
  }

  /** Jugadas hechas hasta ahora, en SAN. */
  played(): string[] { return this.chess.history(); }

  /** Muestra la posición tras `n` jugadas sin tocar la partida. */
  peek(n: number) {
    const c = new Chess(this.startFen);
    for (const san of this.played().slice(0, n)) c.move(san);
    this.view = n;
    this.board.show(c);
    this.board.shapes([]);
    this.board.setUserColor('none');
  }

  /** Vuelve a la posición en juego. */
  live(sync = true) {
    if (this.view === null) return;
    this.view = null;
    this.board.show(this.chess);
    const myTurn = !this.done && (this.chess.turn() === 'w') === (this.user === 'white');
    if (sync) this.board.setUserColor(myTurn ? this.user : 'none');
  }

  /** Posición actual, antes de la jugada que toca. */
  fen() { return this.chess.fen(); }

  expectedSan(): string | null {
    if (this.index >= this.line.length) return null;
    try { return new Chess(this.chess.fen()).move(uciToMove(this.line[this.index])).san; } catch { return null; }
  }

  hint(full: boolean) {
    this.live();
    const u = this.line[this.index];
    if (!u || this.done) return;
    const m = uciToMove(u);
    this.board.shapes([full ? { orig: m.from as Key, dest: m.to as Key, brush: 'blue' } : { orig: m.from as Key, brush: 'blue' }]);
  }

  private finish() {
    this.done = true;
    this.board.setUserColor('none');
    this.ev.onDone(this.mistakes);
  }

  destroy() { clearTimeout(this.timer); this.board.destroy(); }
}
