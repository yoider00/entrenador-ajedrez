// Fase de la partida (apertura, medio juego, final) de una posición o de un problema.
import { h } from './ui';

export type Phase = 'opening' | 'middlegame' | 'endgame';
export type PhaseFilter = Phase | '';

export const PHASES: { id: PhaseFilter; label: string }[] = [
  { id: '', label: 'Todas las fases' },
  { id: 'opening', label: 'Apertura' },
  { id: 'middlegame', label: 'Medio juego' },
  { id: 'endgame', label: 'Final' },
];

export const phaseLabel = (p: PhaseFilter) => PHASES.find((x) => x.id === p)!.label;

/**
 * Fase a partir del FEN. Final: quedan seis piezas o menos (sin contar reyes ni peones).
 * Apertura: primeras diez jugadas con casi todas las piezas en el tablero. El resto, medio juego.
 */
export function phaseOfFen(fen: string): Phase {
  const [board, , , , , full] = fen.split(' ');
  const pieces = (board.match(/[nbrqNBRQ]/g) ?? []).length;
  if (pieces <= 6) return 'endgame';
  if (Number(full || 1) <= 10 && pieces >= 12) return 'opening';
  return 'middlegame';
}

/** Fase de un problema de Lichess: la que dan sus temas o, si no la dan, la de su posición. */
export function puzzlePhase(p: { fen: string; themes: string[] }): Phase {
  for (const t of ['opening', 'middlegame', 'endgame'] as Phase[]) if (p.themes.includes(t)) return t;
  return phaseOfFen(p.fen);
}

/** Fila de botones para elegir fase; cada uno lleva cuántas posiciones hay. */
export function phaseChips(current: PhaseFilter, counts: Record<PhaseFilter, number>, pick: (p: PhaseFilter) => void, label = 'Filtrar por fase') {
  return h('div.chips.phase-chips', { role: 'group', 'aria-label': label },
    ...PHASES.map((p) => h('button.chip', {
      'aria-pressed': String(current === p.id), disabled: p.id !== '' && !counts[p.id],
      onclick: () => pick(p.id),
    }, p.label, h('span.chip-n', {}, counts[p.id].toLocaleString('es')))));
}

export function countPhases<T>(items: T[], phaseOf: (x: T) => Phase): Record<PhaseFilter, number> {
  const c: Record<PhaseFilter, number> = { '': items.length, opening: 0, middlegame: 0, endgame: 0 };
  for (const x of items) c[phaseOf(x)]++;
  return c;
}
