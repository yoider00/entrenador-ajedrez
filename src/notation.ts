// Notación: convierte jugadas escritas en español, inglés o con figuras a SAN estándar
// y muestra SAN con figuras, como en un libro impreso.

export type Lang = 'auto' | 'es' | 'en';

const FIGURINES: Record<string, string> = {
  '♔': 'K', '♕': 'Q', '♖': 'R', '♗': 'B', '♘': 'N',
  '♚': 'K', '♛': 'Q', '♜': 'R', '♝': 'B', '♞': 'N',
};
const ES: Record<string, string> = { R: 'K', D: 'Q', T: 'R', A: 'B', C: 'N' };

const SHOW: Record<string, string> = { K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘' };

/** Expresión de un token de jugada en cualquiera de las notaciones admitidas. */
export const MOVE_TOKEN =
  /^(?:O-O(?:-O)?|0-0(?:-0)?|[KQRBNDTAC♔♕♖♗♘♚♛♜♝♞]?[a-h]?[1-8]?[x:×]?[a-h][1-8](?:=?[QRBNDTAC♕♖♗♘♛♜♝♞])?)[+#‡†]*[!?]*$/;

export function guessLang(text: string): 'es' | 'en' {
  const es = (text.match(/\b[DTAC][a-h]?[1-8]?x?[a-h][1-8]/g) ?? []).length;
  const en = (text.match(/\b[QBN][a-h]?[1-8]?x?[a-h][1-8]/g) ?? []).length;
  return es > en ? 'es' : 'en';
}

/** Normaliza un token a SAN (sin anotaciones !?). Devuelve null si no parece una jugada. */
export function toSan(token: string, lang: 'es' | 'en'): string | null {
  let t = token.trim().replace(/[!?]+$/, '').replace(/[‡†]/g, '+').replace(/[:×]/g, 'x').replace(/0/g, 'O');
  if (!MOVE_TOKEN.test(t)) return null;
  t = t.replace(/[♔♕♖♗♘♚♛♜♝♞]/g, (c) => FIGURINES[c]);
  if (/^O-O/.test(t)) return t;
  if (lang === 'es') {
    t = t.replace(/^[RDTAC]/, (c) => ES[c]).replace(/=?([DTAC])/, (_m, c) => '=' + ES[c]);
  } else {
    t = t.replace(/([a-h][18])([QRBN])$/, '$1=$2');
  }
  return t;
}

/** Texto HTML con figuras para mostrar una jugada SAN. */
export function figurine(san: string): string {
  // Solo letras de pieza que empiezan una jugada (Nf3, Qxe7) o una coronación (e8=Q).
  return san.replace(/(?<![A-Za-z])[KQRBN](?=[a-h]?[1-8]?x?[a-h][1-8])|(?<==)[QRBN]/g, (c) => `<span class="fig">${SHOW[c]}</span>`);
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
