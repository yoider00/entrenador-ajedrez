// Primero: decide el perfil y aísla sus datos antes de que ningún otro módulo los lea.
import './profiles';
import './theme';
import '@fontsource/literata/400.css';
import '@fontsource/literata/400-italic.css';
import '@fontsource/literata/600.css';
import '@fontsource/figtree/400.css';
import '@fontsource/figtree/500.css';
import '@fontsource/figtree/600.css';
import '@fontsource/figtree/800.css';
import 'chessground/assets/chessground.base.css';
import 'chessground/assets/chessground.cburnett.css';
import './styles.css';

import { db } from './db';
import { dueCards } from './srs';
import { mountHome } from './views/home';
import { mountBackup, backupOverdue } from './views/backup';
import { mountEndgames } from './views/endgames';
import { mountGuided } from './views/guided';
import { mountAbout } from './views/about';
import { mountLook } from './views/look';
import { mountProfiles, showChooser, updateRail } from './views/profiles';
import { needsChoice, current } from './profiles';
import { autoBackupIfDue } from './backup';
import { mountLibrary } from './views/library';
import { mountPractice } from './views/practice';
import { mountAnalysis } from './views/analysis';
import { mountReview } from './views/review';
import { mountTactics } from './views/tactics';
import { mountOpenings } from './views/openings';
import { mountProgress } from './views/progress';
import { mountRepertoire } from './views/repertoire';
import { mountRivals } from './views/rivals';
import { mountVisual } from './views/visual';
import { mountPlay } from './views/play';
import { mountDiagnosis } from './views/diagnosis';

export type ViewName = 'home' | 'library' | 'practice' | 'openings' | 'review' | 'tactics' | 'analysis' | 'progress' | 'repertoire' | 'rivals' | 'visual' | 'play' | 'diagnosis' | 'backup' | 'endgames' | 'guided' | 'profiles' | 'look' | 'about';
export interface Nav {
  go(view: ViewName, params?: Record<string, any>): void;
  refreshBadge(): void;
}
export type Mount = (el: HTMLElement, nav: Nav, params: Record<string, any>) => (() => void) | void;

const views: Record<ViewName, Mount> = {
  home: mountHome,
  library: mountLibrary,
  practice: mountPractice,
  openings: mountOpenings,
  review: mountReview,
  tactics: mountTactics,
  analysis: mountAnalysis,
  progress: mountProgress,
  repertoire: mountRepertoire,
  rivals: mountRivals,
  visual: mountVisual,
  play: mountPlay,
  diagnosis: mountDiagnosis,
  backup: mountBackup,
  endgames: mountEndgames,
  guided: mountGuided,
  profiles: mountProfiles,
  look: mountLook,
  about: mountAbout,
};

// Grupos de la barra lateral: cada uno reúne varias pantallas, que se eligen con pestañas arriba.
type GroupId = 'home' | 'study' | 'train' | 'play' | 'analysis' | 'progress';
const GROUPS: { id: GroupId; tabs: [ViewName, string][] }[] = [
  { id: 'home', tabs: [['home', 'Inicio']] },
  { id: 'study', tabs: [['library', 'Libros'], ['openings', 'Aperturas'], ['repertoire', 'Mi repertorio'], ['endgames', 'Finales']] },
  { id: 'train', tabs: [['review', 'Repaso'], ['tactics', 'Táctica'], ['practice', 'Practicar'], ['visual', 'Visualizar']] },
  { id: 'play', tabs: [['play', 'Jugar'], ['rivals', 'Preparar rival']] },
  { id: 'analysis', tabs: [['analysis', 'Analizar']] },
  { id: 'progress', tabs: [['progress', 'Resumen'], ['diagnosis', 'Diagnóstico']] },
];
const groupOfView = (v: string) => GROUPS.find((g) => g.tabs.some(([t]) => t === v));
const LAST_TAB = 'nav.lastTab';
const lastTab: Record<string, ViewName> = (() => { try { return JSON.parse(localStorage.getItem(LAST_TAB) || '{}'); } catch { return {}; } })();

const view = document.getElementById('view')!;
const tabsBar = document.getElementById('tabs-bar')!;
const root = document.getElementById('page')!;
let cleanup: (() => void) | void;
const calm = matchMedia('(prefers-reduced-motion: reduce)');

function drawTabs(group: (typeof GROUPS)[number] | undefined, active: string) {
  const show = !!group && group.tabs.length > 1;
  tabsBar.hidden = !show;
  view.style.setProperty('--top', show ? '52px' : '0px');
  if (!show) { tabsBar.replaceChildren(); return; }
  tabsBar.replaceChildren(...group!.tabs.map(([v, label]) => {
    const b = document.createElement('button');
    b.className = 'tab-btn';
    b.dataset.view = v;
    b.setAttribute('aria-current', v === active ? 'page' : 'false');
    b.append(label);
    if (v === 'review') { const d = document.createElement('b'); d.className = 'badge'; d.id = 'tab-due'; d.hidden = true; b.append(d); }
    b.addEventListener('click', () => nav.go(v));
    return b;
  }));
}

const nav: Nav = {
  go(v, params = {}) {
    cleanup?.();
    closeProfileMenu();
    root.replaceChildren();
    root.scrollTop = 0;
    root.dataset.view = v;
    // La pantalla pertenece a su grupo; las que no tienen uno propio (revisión guiada…) usan el de params.rail.
    const group = groupOfView(v) ?? groupOfView(params.rail ?? '');
    const tab = groupOfView(v) ? v : params.rail ?? '';
    if (groupOfView(v)) { lastTab[group!.id] = v; localStorage.setItem(LAST_TAB, JSON.stringify(lastTab)); }
    document.querySelectorAll<HTMLButtonElement>('.rail-btn[data-group]').forEach((b) => b.setAttribute('aria-current', b.dataset.group === group?.id ? 'page' : 'false'));
    document.getElementById('rail-profile')!.setAttribute('aria-current', !group && (v === 'profiles' || v === 'look' || v === 'backup' || v === 'about') ? 'page' : 'false');
    drawTabs(group, tab);
    cleanup = views[v](root, nav, params);
    // Cada pantalla entra con un leve fundido hacia arriba.
    if (!calm.matches) root.animate(
      [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }],
      { duration: 240, easing: 'cubic-bezier(.2,.7,.2,1)' });
    nav.refreshBadge();
  },
  async refreshBadge() {
    const n = dueCards(await db.cards()).length;
    const txt = n > 99 ? '99+' : String(n);
    for (const id of ['due-badge', 'tab-due']) { const b = document.getElementById(id); if (b) { b.hidden = n === 0; b.textContent = txt; } }
    // Recordatorio de copia: solo si ya hay algo que perder.
    const late = backupOverdue() && ((await db.books()).length > 0 || (await db.cards()).length > 0);
    document.getElementById('backup-badge')!.hidden = !late;
    const mi = document.getElementById('menu-backup-dot'); if (mi) mi.hidden = !late;
  },
};

document.querySelectorAll<HTMLButtonElement>('.rail-btn[data-group]').forEach((b) => {
  b.addEventListener('click', () => {
    const g = GROUPS.find((x) => x.id === b.dataset.group)!;
    const last = lastTab[g.id];
    nav.go(last && g.tabs.some(([t]) => t === last) ? last : g.tabs[0][0]);
  });
});

// Menú del perfil: cambiar de perfil y copia de seguridad.
const profileBtn = document.getElementById('rail-profile')!;
let menu: HTMLElement | null = null;
function closeProfileMenu() { menu?.remove(); menu = null; profileBtn.setAttribute('aria-expanded', 'false'); }
function openProfileMenu() {
  const p = current();
  const item = (label: string, ico: string, go: ViewName, dot = false) => {
    const b = document.createElement('button');
    b.className = 'pm-item'; b.setAttribute('role', 'menuitem');
    b.innerHTML = `<svg class="rail-ico" aria-hidden="true"><use href="#${ico}" /></svg><span></span>${dot ? '<b class="badge dot" id="menu-backup-dot" hidden>!</b>' : ''}`;
    b.querySelector('span')!.textContent = label;
    b.addEventListener('click', () => { closeProfileMenu(); nav.go(go); });
    return b;
  };
  menu = document.createElement('div');
  menu.className = 'pm'; menu.setAttribute('role', 'menu'); menu.setAttribute('aria-label', 'Perfil');
  const head = document.createElement('div'); head.className = 'pm-head';
  head.innerHTML = '<span class="small muted">Entrenando como</span><strong></strong>';
  head.querySelector('strong')!.textContent = p.name;
  menu.append(head, item('Perfiles', 'i-profile', 'profiles'), item('Colores', 'i-look', 'look'), item('Copia de seguridad', 'i-backup', 'backup', true), item('Acerca de', 'i-info', 'about'));
  const r = profileBtn.getBoundingClientRect();
  menu.style.left = `${r.right + 8}px`;
  menu.style.bottom = `${window.innerHeight - r.bottom}px`;
  document.body.append(menu);
  profileBtn.setAttribute('aria-expanded', 'true');
  (menu.querySelector('.pm-item') as HTMLElement).focus();
  nav.refreshBadge();
}
profileBtn.addEventListener('click', (e) => { e.stopPropagation(); menu ? closeProfileMenu() : openProfileMenu(); });
document.addEventListener('click', (e) => { if (menu && !menu.contains(e.target as Node)) closeProfileMenu(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && menu) { closeProfileMenu(); profileBtn.focus(); } });

// Barra lateral: ancha con nombres o estrecha solo con iconos; se recuerda la elección.
const app = document.getElementById('app')!;
const toggle = document.getElementById('rail-toggle')!;
const setCompact = (compact: boolean) => {
  app.classList.toggle('compact', compact);
  toggle.setAttribute('aria-expanded', String(!compact));
  toggle.setAttribute('aria-label', compact ? 'Expandir la barra lateral' : 'Contraer la barra lateral');
  toggle.querySelector('.rail-label')!.textContent = compact ? 'Expandir' : 'Contraer';
  localStorage.setItem('rail:compact', compact ? '1' : '0');
};
setCompact(localStorage.getItem('rail:compact') === '1');
toggle.addEventListener('click', () => setCompact(!app.classList.contains('compact')));

if (__MOBILE__) (await import('./mobile')).setupBack(() => nav.go('home'));
updateRail();
nav.go('home');
if (needsChoice()) showChooser();
setInterval(() => nav.refreshBadge(), 60_000);
// Copia automática: unos segundos después de abrir, para no frenar el arranque.
setTimeout(() => autoBackupIfDue().then((f) => { if (f) nav.refreshBadge(); }).catch(() => { /* se reintenta al abrir otra vez */ }), 8000);
