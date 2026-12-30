import { db, uid, type Card } from './db';

const DAY = 86_400_000;

/** Añade una posición al repaso, o la adelanta si ya estaba. */
export async function addCard(fen: string, line: string[], source: string) {
  const cards = await db.cards();
  const key = fen.split(' ').slice(0, 4).join(' ');
  const existing = cards.find((c) => c.fen.split(' ').slice(0, 4).join(' ') === key && c.line[0] === line[0]);
  if (existing) {
    existing.due = Date.now();
    existing.interval = 0;
  } else {
    cards.push({ id: uid(), fen, line, source, ease: 2.5, interval: 0, due: Date.now(), reps: 0, lapses: 0 });
  }
  await db.saveCards(cards);
}

export type Grade = 'again' | 'hard' | 'good' | 'easy';

/** Programa el próximo repaso (variante simple de SM-2). */
export function schedule(card: Card, grade: Grade): Card {
  const c = { ...card };
  if (grade === 'again') {
    c.lapses++;
    c.interval = 0;
    c.ease = Math.max(1.3, c.ease - 0.2);
    c.due = Date.now() + 10 * 60_000; // vuelve en 10 minutos
    return c;
  }
  c.reps++;
  const factor = grade === 'hard' ? 1.2 : grade === 'good' ? c.ease : c.ease * 1.3;
  c.interval = c.interval === 0 ? (grade === 'easy' ? 4 : grade === 'good' ? 1 : 0.5) : Math.max(1, c.interval * factor);
  if (grade === 'hard') c.ease = Math.max(1.3, c.ease - 0.15);
  if (grade === 'easy') c.ease += 0.15;
  c.due = Date.now() + c.interval * DAY;
  return c;
}

export function dueCards(cards: Card[], now = Date.now()) {
  return cards.filter((c) => c.due <= now).sort((a, b) => a.due - b.due);
}

export function intervalText(days: number) {
  if (days < 1 / 24) return 'en minutos';
  if (days < 1) return `en ${Math.round(days * 24)} h`;
  if (days < 30) return `en ${Math.round(days)} d`;
  return `en ${Math.round(days / 30)} meses`;
}
