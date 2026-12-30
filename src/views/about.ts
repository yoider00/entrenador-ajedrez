// Acerca de: versión, autor, licencia y créditos de lo que incluye la app.
import type { Mount } from '../main';
import { h } from '../ui';

/** Dirección pública del código fuente. */
const SOURCE_URL = 'https://github.com/yoider00/entrenador-ajedrez';

const CREDITS: [string, string, string][] = [
  ['Stockfish 19', 'Motor de análisis. Los autores de Stockfish; versión para navegador de Nathan Rugg.', 'GPL-3.0'],
  ['chessground', 'Tablero interactivo, de Lichess.', 'GPL-3.0 o posterior'],
  ['Piezas «cburnett»', 'Diseño de Colin M. L. Burnett.', 'GPL-2.0 o posterior'],
  ['chess.js', 'Reglas y notación, de Jeff Hlywa.', 'BSD-2-Clause'],
  ['PDF.js', 'Lector de libros en PDF, de Mozilla.', 'Apache-2.0'],
  ['idb-keyval', 'Almacenamiento local, de Jake Archibald.', 'Apache-2.0'],
  ['JSZip', 'Lectura de libros EPUB.', 'MIT'],
  ['Figtree, Literata y Public Sans', 'Tipografías.', 'SIL OFL-1.1'],
  ['Base de aperturas', 'Nombres y jugadas de lichess-org/chess-openings.', 'Dominio público (CC0)'],
  ['Problemas de táctica', 'Base de datos abierta de Lichess.', 'Dominio público (CC0)'],
  __MOBILE__ ? ['Capacitor', 'Aplicación para móvil, de Ionic.', 'MIT'] : ['Electron', 'Aplicación de escritorio, con Chromium.', 'MIT y licencias de Chromium'],
];

export const mountAbout: Mount = (el) => {
  const viewer = h('pre.about-text', { hidden: true, tabindex: '0' });
  const privacy = h('pre.about-text.about-privacy', { hidden: true, tabindex: '0' });
  const all = [viewer, privacy];
  let shown = '';
  const showFile = async (file: string, btn: HTMLButtonElement, viewer: HTMLElement) => {
    if (shown === file) { viewer.hidden = true; shown = ''; btn.setAttribute('aria-expanded', 'false'); return; }
    el.querySelectorAll('.about-files button').forEach((b) => b.setAttribute('aria-expanded', 'false'));
    all.forEach((v) => { v.hidden = v !== viewer; });
    viewer.textContent = 'Cargando…';
    viewer.hidden = false; shown = file; btn.setAttribute('aria-expanded', 'true');
    try { viewer.textContent = await (await fetch(`./${file}`)).text(); } catch { viewer.textContent = `No se pudo abrir ${file}.`; }
  };
  const fileBtn = (label: string, file: string, into = viewer) => {
    const b = h('button', { 'aria-expanded': 'false' }, label) as HTMLButtonElement;
    b.onclick = () => showFile(file, b, into);
    return b;
  };

  el.replaceChildren(h('section.shelf.about', {},
    h('header.shelf-head', {}, h('div', {},
      h('h1', {}, 'Entrenador de Ajedrez'),
      h('p', {}, `Versión ${__APP_VERSION__} · © 2026 yoider00`))),
    h('section.about-card', {},
      h('h2', {}, 'Licencia'),
      h('p', {}, 'Este programa es software libre: puedes usarlo, copiarlo, modificarlo y redistribuirlo según los términos de la Licencia Pública General de GNU, versión 3 o posterior. Se distribuye sin ninguna garantía.'),
      h('p', {}, SOURCE_URL
        ? h('a', { href: SOURCE_URL, target: '_blank', rel: 'noopener' }, `Código fuente: ${SOURCE_URL}`)
        : 'El enlace al código fuente se añadirá cuando se publique.'),
      h('div.about-files', {}, fileBtn('Ver la licencia completa', 'LICENSE.txt'), fileBtn('Ver los avisos de terceros', 'AVISOS-DE-TERCEROS.txt'))),
    viewer,
    __MOBILE__ ? h('section.about-card', {},
      h('h2', {}, 'Privacidad'),
      h('p', {}, 'Tus datos se guardan en este teléfono. La app no tiene cuentas, anuncios ni estadísticas de uso.'),
      h('div.about-files', {}, fileBtn('Leer la política de privacidad', 'PRIVACIDAD.txt', privacy)),
      privacy) : '',
    h('section.about-card', {},
      h('h2', {}, 'Créditos'),
      h('p.muted', {}, 'Entrenador de Ajedrez se apoya en este software y estos datos. Gracias a sus autores.'),
      h('dl.about-credits', {}, ...CREDITS.flatMap(([name, what, lic]) => [
        h('dt', {}, name),
        h('dd', {}, h('span', {}, what), h('span.small.muted', {}, lic)),
      ]))),
    h('p.small.muted.about-note', {}, 'Entrenador de Ajedrez no está afiliado a Lichess ni a Chess.com. Las consultas a sus servicios públicos (explorador de aperturas, tablas de finales y partidas) solo envían posiciones y nombres de usuario.')));
};
