// Teoría comentada: líneas explicadas jugada a jugada, agrupadas por apertura.
import { familyKey } from './names';
import { OPEN } from './theory-open';
import { SEMI } from './theory-semi';
import { CLOSED } from './theory-closed';

export interface Lesson {
  /** Nombre en inglés de la base (familia o variante) al que pertenece la lección. */
  key: string;
  /** Bando desde el que se explica. */
  side: 'white' | 'black';
  /** Línea principal, variante poco conocida o trampa. */
  kind: 'main' | 'side' | 'trap' | 'model';
  title: string;
  /** Jugadas SAN; un {comentario} explica la jugada anterior. */
  text: string;
}

export interface ParsedLesson extends Lesson {
  id: string;
  family: string;
  sans: string[];
  /** Comentario de cada jugada (índice = jugada); vacío si no tiene. */
  notes: string[];
  /** Partidas modelo: jugadores, y jugadas de plan. */
  who?: string;
  keys?: number[];
}

export const KIND_LABEL: Record<Lesson['kind'], string> = { main: 'Línea principal', side: 'Poco conocida', trap: 'Trampa', model: 'Partida modelo' };

function parse(l: Lesson, i: number): ParsedLesson {
  const sans: string[] = [];
  const notes: string[] = [];
  for (const t of l.text.match(/\{[^}]*\}|[^\s{}]+/g) ?? []) {
    if (t.startsWith('{')) { if (sans.length) notes[sans.length - 1] = t.slice(1, -1).replace(/\s+/g, ' ').trim(); }
    else sans.push(t);
  }
  for (let k = 0; k < sans.length; k++) notes[k] ??= '';
  return { ...l, id: `t${i}`, family: familyKey(l.key), sans, notes };
}

export const LESSONS: ParsedLesson[] = [...OPEN, ...SEMI, ...CLOSED].map(parse);

/** Lecciones de una familia: primero las líneas principales, luego las poco conocidas y las trampas. */
export function lessonsFor(family: string): ParsedLesson[] {
  const order = { main: 0, side: 1, trap: 2, model: 3 };
  return LESSONS.filter((l) => l.family === family).sort((a, b) => order[a.kind] - order[b.kind]);
}

/** Lección cuyas jugadas empiezan igual que estas (para mostrar su comentario al explorar). */
export function lessonAt(sans: string[], prefer?: ParsedLesson): ParsedLesson | undefined {
  const fits = (l: ParsedLesson) => sans.length > 0 && sans.length <= l.sans.length && sans.every((m, i) => l.sans[i] === m);
  if (prefer && fits(prefer)) return prefer;
  return LESSONS.find((l) => fits(l) && l.notes[sans.length - 1]);
}
