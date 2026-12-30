// Tablas de finales de Lichess (Syzygy, hasta 7 piezas): para cada posición dicen si es ganada,
// tablas o perdida, y qué jugadas lo mantienen. Solo se envía la posición (FEN), nada más.
export type TbCategory = 'win' | 'maybe-win' | 'cursed-win' | 'draw' | 'blessed-loss' | 'maybe-loss' | 'loss' | 'unknown';
export interface TbMove { uci: string; san: string; category: TbCategory; dtz: number | null; dtm: number | null; checkmate?: boolean; stalemate?: boolean }
export interface TbResult { category: TbCategory; dtz: number | null; dtm: number | null; checkmate: boolean; stalemate: boolean; moves: TbMove[] }

const URL_BASE = 'https://tablebase.lichess.ovh/standard?fen=';
const cache = new Map<string, TbResult>();

/** Resultado para el bando que mueve. */
export async function probe(fen: string): Promise<TbResult> {
  const hit = cache.get(fen);
  if (hit) return hit;
  const url = URL_BASE + encodeURIComponent(fen);
  const desk = (window as any).desktop;
  let text: string;
  if (desk?.netGet) {
    const r = await desk.netGet(url, 'application/json');
    if (!r.ok) throw tbError(r.status);
    text = r.text;
  } else {
    let r: Response;
    try { r = await fetch(url); } catch { throw tbError(0); }
    if (!r.ok) throw tbError(r.status);
    text = await r.text();
  }
  const d = JSON.parse(text);
  const res: TbResult = { category: d.category, dtz: d.dtz ?? null, dtm: d.dtm ?? null, checkmate: !!d.checkmate, stalemate: !!d.stalemate, moves: d.moves ?? [] };
  cache.set(fen, res);
  return res;
}

const tbError = (status: number) => new Error(
  status === 0 ? 'No hay conexión a internet: las tablas de finales se consultan en línea.' :
  status === 429 ? 'Las tablas de finales piden esperar un momento. Vuelve a intentarlo en unos segundos.' :
  `Las tablas de finales respondieron con un error (${status}).`);

export type Outcome = 'win' | 'draw' | 'loss' | 'unknown';
/** Resultado para quien acaba de mover, a partir de la categoría del bando que mueve ahora. */
export function forMover(catOfSideToMove: TbCategory): Outcome {
  switch (catOfSideToMove) {
    case 'loss': case 'maybe-loss': return 'win';
    case 'win': case 'maybe-win': return 'loss';
    case 'draw': case 'cursed-win': case 'blessed-loss': return 'draw';
    default: return 'unknown';
  }
}
/** Resultado para el bando que mueve. */
export const forSide = (c: TbCategory): Outcome => (c === 'win' || c === 'maybe-win' ? 'win' : c === 'loss' || c === 'maybe-loss' ? 'loss' : c === 'unknown' ? 'unknown' : 'draw');
