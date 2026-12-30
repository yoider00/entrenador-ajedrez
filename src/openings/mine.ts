// Lo que el usuario guarda de las aperturas: sus propias variantes (ideas fuera de la teoría)
// y las variantes de la base que ya ha recorrido en el entrenamiento.
import { get, set } from '../store';
import { uid } from '../db';

export interface MyLine {
  id: string;
  /** Familia de la apertura (nombre en inglés de la base). */
  family: string;
  name: string;
  sans: string[];
  /** Primera jugada (índice) que se sale de la teoría. */
  dev: number;
  /** La jugada de la teoría que había en ese punto, si la había. */
  book?: string;
  t: number;
}

export async function myLines(family?: string): Promise<MyLine[]> {
  const all: MyLine[] = (await get('my-lines')) ?? [];
  return family ? all.filter((l) => l.family === family) : all;
}

export async function saveMyLine(l: Omit<MyLine, 'id' | 't'>): Promise<MyLine> {
  const all: MyLine[] = (await get('my-lines')) ?? [];
  const same = all.find((x) => x.family === l.family && x.sans.join(' ') === l.sans.join(' '));
  if (same) { same.name = l.name; await set('my-lines', all); return same; }
  const line: MyLine = { ...l, id: uid(), t: Date.now() };
  await set('my-lines', [...all, line]);
  return line;
}

export async function deleteMyLine(id: string) {
  const all: MyLine[] = (await get('my-lines')) ?? [];
  await set('my-lines', all.filter((l) => l.id !== id));
}

/** Variantes de la base (por nombre) que ya se han recorrido entrenando, por familia. */
export async function seenLines(family: string): Promise<Set<string>> {
  const all: Record<string, string[]> = (await get('op-seen')) ?? {};
  return new Set(all[family] ?? []);
}

export async function markSeen(family: string, name: string) {
  const all: Record<string, string[]> = (await get('op-seen')) ?? {};
  const s = new Set(all[family] ?? []);
  if (s.has(name)) return false;
  s.add(name);
  all[family] = [...s];
  await set('op-seen', all);
  return true;
}
