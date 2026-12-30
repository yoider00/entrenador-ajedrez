// Historial de lo que se entrena: alimenta el panel de progreso y el plan del día.
import { get, set } from './store';
import type { Phase } from './phase';

export type ActivityKind = 'puzzle' | 'practice' | 'review' | 'endgame';

export interface Activity {
  /** Momento (ms). */
  t: number;
  kind: ActivityKind;
  /** Resuelto sin fallos. */
  ok: boolean;
  phase?: Phase;
  themes?: string[];
  /** Puntuación de táctica después del problema. */
  rating?: number;
  /** Puntuación del problema. */
  difficulty?: number;
  /** Apertura practicada (familia del catálogo). */
  opening?: string;
  /** Lección del entrenador de finales (solo en 'endgame'). */
  lesson?: string;
}

export interface LevelTest {
  t: number;
  rating: number;
  solved: number;
  total: number;
  byPhase: Record<Phase, [number, number]>;
}

const MAX = 20000;
let queue: Promise<unknown> = Promise.resolve();

/** Añade una entrada. Las escrituras van en fila para no pisarse. */
export function logActivity(a: Omit<Activity, 't'>) {
  queue = queue.then(async () => {
    const list: Activity[] = (await get('history')) ?? [];
    list.push({ t: Date.now(), ...a });
    await set('history', list.length > MAX ? list.slice(-MAX) : list);
  }).catch(() => undefined);
  return queue;
}

export async function activity(): Promise<Activity[]> {
  await queue;
  return (await get('history')) ?? [];
}

export async function levelTests(): Promise<LevelTest[]> { return (await get('level-tests')) ?? []; }
export async function saveLevelTest(t: LevelTest) { await set('level-tests', [...await levelTests(), t]); }

/** Inicio del día local de un momento. */
export const dayStart = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
