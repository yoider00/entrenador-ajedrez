import { get, set, del } from './store';

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export interface BookMove {
  san: string;
  comment?: string;
  variations?: string[];
  /** Signo del libro: «!», «?!», «??»… */
  glyph?: string;
  /** Valoración de la posición tras la jugada: «±», «=», «−+»… */
  assess?: string;
}

/** Una partida o un ejercicio del libro: posición inicial + línea principal. */
export interface Study {
  id: string;
  title: string;
  fen: string;
  moves: BookMove[];
  intro?: string;
  page?: number;
  /** Fragmento de jugadas que aún no tiene posición (falta el diagrama). */
  pendingText?: string;
}

export interface Chapter {
  id: string;
  title: string;
  studies: Study[];
  /** Página del libro donde empieza (si se conoce). */
  page?: number;
}

export type BookKind = 'pgn' | 'pdf-text' | 'pdf-scan' | 'pdf-vector' | 'epub';

export interface Book {
  id: string;
  title: string;
  kind: BookKind;
  chapters: Chapter[];
  created: number;
  pages?: number;
  /** Portada en miniatura (imagen JPEG en data URL). */
  cover?: string;
  /** Versión del lector con que se leyó (los libros antiguos pueden volver a leerse). */
  reader?: number;
  /** Diagramas escaneados encontrados que aún no se han reconocido. */
  boardsPending?: number;
}

export interface Card {
  id: string;
  fen: string;
  /** Jugadas en UCI desde fen; el usuario juega las de su bando. */
  line: string[];
  source: string;
  ease: number;
  interval: number;
  due: number;
  reps: number;
  lapses: number;
  /** El rival juega la primera jugada de la línea (repertorio: su jugada y luego la tuya). */
  auto?: boolean;
  /** Jugadas desde el inicio de la partida hasta `fen`, en SAN. */
  path?: string[];
  /** Repertorio: la jugada que hacías antes y era un error. */
  fix?: string;
}

export interface Puzzle {
  id: string;
  fen: string;
  moves: string[];
  rating: number;
  themes: string[];
  url: string;
}

export interface PuzzleState {
  rating: number;
  solved: number;
  failed: number;
  recent: string[];
}

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export const db = {
  async books(): Promise<Book[]> { return (await get('books')) ?? []; },
  async saveBooks(books: Book[]) { await set('books', books); },
  async book(id: string) { return (await this.books()).find((b) => b.id === id); },
  async saveBook(book: Book) {
    const books = await this.books();
    const i = books.findIndex((b) => b.id === book.id);
    if (i >= 0) books[i] = book; else books.unshift(book);
    await this.saveBooks(books);
  },
  async deleteBook(id: string) {
    await this.saveBooks((await this.books()).filter((b) => b.id !== id));
    await del(`file:${id}`);
    await del(`templates:${id}`);
  },
  async saveFile(id: string, data: Blob) { await set(`file:${id}`, data); },
  async file(id: string): Promise<Blob | undefined> { return get(`file:${id}`); },
  async templates(id: string): Promise<Template[]> { return (await get(`templates:${id}`)) ?? []; },
  async saveTemplates(id: string, t: Template[]) { await set(`templates:${id}`, t); },
  async cards(): Promise<Card[]> { return (await get('cards')) ?? []; },
  async saveCards(cards: Card[]) { await set('cards', cards); },
  async puzzles(): Promise<Puzzle[]> { return (await get('puzzles')) ?? []; },
  async savePuzzles(p: Puzzle[]) { await set('puzzles', p); },
  async puzzleState(): Promise<PuzzleState> {
    return (await get('puzzle-state')) ?? { rating: 1200, solved: 0, failed: 0, recent: [] };
  },
  async savePuzzleState(s: PuzzleState) { await set('puzzle-state', s); },
};

export interface Template {
  label: string; // 'e' vacío, o 'wK', 'bP', ...
  vec: number[];
}
