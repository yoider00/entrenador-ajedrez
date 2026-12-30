// Colores de la app: cada perfil elige uno de estos cuatro estilos. Los valores están en styles.css ([data-theme]).
export type ThemeId = 'tinta' | 'nogal' | 'ciruela' | 'blanco';
export const THEMES: { id: ThemeId; name: string; about: string }[] = [
  { id: 'tinta', name: 'Tinta y latón', about: 'Tablero azul grisáceo y botones dorados' },
  { id: 'nogal', name: 'Nogal y marfil', about: 'Tablero de madera y botones claros' },
  { id: 'ciruela', name: 'Ciruela y coral', about: 'Tablero violeta y botones coral' },
  { id: 'blanco', name: 'Blanco y negro', about: 'Tablero gris y botones blancos, sin color' },
];
export const THEME_KEY = 'theme';

export function theme(): ThemeId {
  const t = localStorage.getItem(THEME_KEY);
  return THEMES.find((x) => x.id === t)?.id ?? 'tinta';
}
export const themeChosen = () => localStorage.getItem(THEME_KEY) !== null;
export function setTheme(id: ThemeId) {
  localStorage.setItem(THEME_KEY, id);
  document.documentElement.dataset.theme = id;
}

document.documentElement.dataset.theme = theme();
