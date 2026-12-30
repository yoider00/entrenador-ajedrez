// Stockfish 19 (versión ligera de un hilo) en un Web Worker, hablando UCI.

export interface PvLine {
  multipv: number;
  depth: number;
  /** Evaluación en centipeones desde el punto de vista de las blancas. */
  cp?: number;
  /** Mate en N desde el punto de vista de las blancas (negativo: mate de las negras). */
  mate?: number;
  pv: string[];
}

export interface SearchResult { lines: PvLine[]; bestmove: string }

type Waiter = { resolve: (r: SearchResult) => void; onInfo?: (lines: PvLine[]) => void; whiteToMove: boolean };

export class Engine {
  private worker: Worker;
  private ready: Promise<void>;
  private current: Waiter | null = null;
  private lines: PvLine[] = [];
  private queue: (() => void) | null = null;
  private stopping = false;
  private cancelQueued: (() => void) | null = null;

  constructor() {
    this.worker = new Worker('./engine/stockfish-19-lite-single.js');
    this.ready = new Promise((resolve) => {
      const onReady = (e: MessageEvent) => {
        if (String(e.data) === 'readyok') { this.worker.removeEventListener('message', onReady); resolve(); }
      };
      this.worker.addEventListener('message', onReady);
    });
    this.worker.addEventListener('message', (e) => this.onLine(String(e.data)));
    this.send('uci');
    this.send('isready');
  }

  private send(cmd: string) { this.worker.postMessage(cmd); }

  private onLine(line: string) {
    const w = this.current;
    if (line.startsWith('info') && line.includes(' pv ') && w && !this.stopping) {
      const get = (k: string) => { const m = line.match(new RegExp(` ${k} (-?\\d+)`)); return m ? Number(m[1]) : undefined; };
      const sign = w.whiteToMove ? 1 : -1;
      const cp = get('cp'); const mate = get('mate');
      const pv: PvLine = {
        multipv: get('multipv') ?? 1,
        depth: get('depth') ?? 0,
        cp: cp !== undefined ? cp * sign : undefined,
        mate: mate !== undefined ? mate * sign : undefined,
        pv: line.split(' pv ')[1].trim().split(' '),
      };
      this.lines[pv.multipv - 1] = pv;
      w.onInfo?.(this.lines.filter(Boolean));
    } else if (line.startsWith('bestmove')) {
      const best = line.split(' ')[1];
      const done = this.current;
      this.current = null;
      const wasStopping = this.stopping;
      this.stopping = false;
      if (done) done.resolve({ lines: this.lines.filter(Boolean), bestmove: wasStopping ? '' : best });
      const next = this.queue; this.queue = null;
      next?.();
    }
  }

  /** Analiza una posición; cancela la búsqueda anterior si la hay. */
  async analyse(fen: string, opts: { depth?: number; movetime?: number; multipv?: number; skill?: number } = {}, onInfo?: (l: PvLine[]) => void): Promise<SearchResult> {
    await this.ready;
    return new Promise((resolve) => {
      const start = () => {
        this.lines = [];
        this.current = { resolve, onInfo, whiteToMove: fen.split(' ')[1] !== 'b' };
        this.send(`setoption name MultiPV value ${opts.multipv ?? 1}`);
        this.send(`setoption name Skill Level value ${opts.skill ?? 20}`);
        this.send(`position fen ${fen}`);
        this.send(opts.movetime ? `go movetime ${opts.movetime}` : `go depth ${opts.depth ?? 18}`);
      };
      if (this.current) {
        // Solo cuenta la última petición: la que esperaba se da por cancelada.
        this.cancelQueued?.();
        this.cancelQueued = () => resolve({ lines: [], bestmove: '' });
        const hadQueue = Boolean(this.queue);
        this.queue = () => { this.cancelQueued = null; start(); };
        if (!hadQueue) { this.stopping = true; this.send('stop'); }
      } else start();
    });
  }

  stop() { if (this.current) { this.stopping = true; this.send('stop'); } }
  destroy() { this.worker.terminate(); }
}

/** Texto corto de una evaluación (+1.3, -0.4, M3). */
export function evalText(l?: PvLine): string {
  if (!l) return '…';
  if (l.mate !== undefined) return `${l.mate > 0 ? '' : '-'}M${Math.abs(l.mate)}`;
  const v = (l.cp ?? 0) / 100;
  return `${v > 0 ? '+' : ''}${v.toFixed(1)}`;
}

/** Ventaja de las blancas entre 0 y 1 para la barra de evaluación. */
export function evalShare(l?: PvLine): number {
  if (!l) return 0.5;
  if (l.mate !== undefined) return l.mate > 0 ? 1 : 0;
  return 1 / (1 + Math.exp(-(l.cp ?? 0) / 400));
}

/** Probabilidad de ganar (0–100) del bando, como en Lichess, para clasificar jugadas. */
export function winChance(l: PvLine, white: boolean): number {
  const cp = l.mate !== undefined ? (l.mate > 0 ? 1000 : -1000) : (l.cp ?? 0);
  const w = 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
  return white ? w : 100 - w;
}
