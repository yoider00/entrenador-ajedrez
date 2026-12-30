// Colores: elegir el estilo de la app y del tablero. Se guarda en el perfil y cambia al momento.
import type { Mount } from '../main';
import { h } from '../ui';
import { THEMES, theme, setTheme } from '../theme';

/** Muestra de un estilo: un trozo de tablero con dos piezas y un botón, con sus propios colores. */
const sample = (id: string) => h('span.lk-sample', { 'data-theme': id, 'aria-hidden': 'true' },
  h('span.lk-board', {}, h('span.lk-piece.w', {}, '♞'), h('span.lk-piece.b', {}, '♞')),
  h('span.lk-side', {}, h('i.lk-btn'), h('i.lk-line'), h('i.lk-line.short')));

export const mountLook: Mount = (el) => {
  const cards = THEMES.map((t) => {
    const input = h('input', { type: 'radio', name: 'theme', value: t.id }) as HTMLInputElement;
    input.checked = t.id === theme();
    input.addEventListener('change', () => setTheme(t.id));
    return h('label.lk-card', {}, input, sample(t.id), h('span.lk-name', {}, t.name), h('span.small.muted', {}, t.about));
  });
  el.replaceChildren(h('section.shelf.lk-page', {},
    h('header', {}, h('h1', {}, 'Colores'), h('p.muted', {}, 'Elige los colores de la app y del tablero. Cada perfil guarda los suyos.')),
    h('div.lk-grid', { role: 'radiogroup', 'aria-label': 'Colores' }, ...cards)));
};
