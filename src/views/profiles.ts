// Perfiles: elegir quién entrena, crear, renombrar y borrar.
import type { Mount } from '../main';
import { h, toast, confirmBox } from '../ui';
import { profiles, current, switchTo, createProfile, renameProfile, deleteProfile, markChosen, initial, colorOf, MAIN, type Profile } from '../profiles';

const avatar = (p: Profile, big = false) => h(big ? 'span.pf-avatar.big' : 'span.pf-avatar', { style: `--pf:${colorOf(p)}`, 'aria-hidden': 'true' }, initial(p));
const cleanName = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, 30);

const EQUIPO = __MOBILE__ ? 'este teléfono' : 'este ordenador';

/** Cuadrícula «¿Quién va a entrenar?». onPick recibe el perfil elegido. */
function picker(onPick: (p: Profile) => void, onAdd?: () => void) {
  const cur = current().id;
  return h('div.pf-grid', {},
    ...profiles().map((p) => h('button.pf-card', { onclick: () => onPick(p), 'aria-current': String(p.id === cur) }, avatar(p, true), h('span.pf-name', {}, p.name))),
    onAdd ? h('button.pf-card.pf-add', { onclick: onAdd }, h('span.pf-avatar.big.add', { 'aria-hidden': 'true' }, '+'), h('span.pf-name', {}, 'Añadir perfil')) : '');
}

function nameForm(label: string, value: string, onSave: (name: string) => void, onCancel: () => void) {
  const input = h('input.pf-input', { value, maxlength: '30', placeholder: 'Nombre', 'aria-label': 'Nombre del perfil', autocomplete: 'off' }) as HTMLInputElement;
  const save = () => { const n = cleanName(input.value); if (!n) { input.focus(); return; } if (profiles().some((p) => p.name.toLowerCase() === n.toLowerCase() && p.name !== value)) { toast('Ya hay un perfil con ese nombre.', 'error'); return; } onSave(n); };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') onCancel(); });
  setTimeout(() => { input.focus(); input.select(); });
  return h('div.pf-form', {}, h('label.small', {}, label), h('div.pf-row', {}, input, h('button.primary', { onclick: save }, 'Guardar'), h('button.ghost', { onclick: onCancel }, 'Cancelar')));
}

/** Pantalla de inicio cuando hay varios perfiles. Resuelve cuando se elige el actual. */
export function showChooser(): Promise<void> {
  return new Promise((done) => {
    const box = h('div.pf-overlay', { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'pf-q' });
    const draw = () => box.replaceChildren(h('div.pf-wrap', {},
      h('h1#pf-q', {}, '¿Quién va a entrenar?'),
      picker((p) => { if (p.id === current().id) { markChosen(); box.remove(); done(); } else switchTo(p.id); }),
      h('p.small.muted', {}, 'Cada perfil tiene su propio progreso, repaso, repertorio y partidas. Los libros son comunes.')));
    draw();
    document.body.append(box);
    (box.querySelector('[aria-current="true"]') as HTMLElement | null)?.focus();
  });
}

export const mountProfiles: Mount = (el, nav) => {
  const render = (form?: HTMLElement) => {
    const me = current();
    el.replaceChildren(h('section.shelf.pf-page', {},
      h('header', {}, h('h1', {}, 'Perfiles'),
        h('p.muted', {}, `Si varias personas entrenan en ${EQUIPO}, cada una puede tener su perfil: su progreso, repaso, repertorio, partidas, finales y diagnóstico van aparte. Los libros de la biblioteca son comunes a todos.`)),
      h('div.pf-now', {}, avatar(me, true), h('div', {}, h('p.small.muted', {}, 'Estás entrenando como'), h('h3', {}, me.name)),
        h('button', { onclick: () => render(nameForm('Nuevo nombre para este perfil', me.name, (n) => { renameProfile(me.id, n); updateRail(); render(); toast('Nombre cambiado.'); }, () => render())) }, 'Cambiar el nombre')),
      form ?? '',
      h('h3', {}, 'Cambiar de perfil'),
      picker((p) => { if (p.id !== me.id) switchTo(p.id); },
        () => render(nameForm('Nombre del perfil nuevo', '', (n) => { const p = createProfile(n); toast(`Perfil «${p.name}» creado.`); render(); }, () => render()))),
      profiles().length > 1 ? h('details.pf-danger', {}, h('summary', {}, 'Borrar un perfil'),
        h('p.small.muted', {}, `Se borra todo el progreso de ese perfil en ${EQUIPO}. Si quieres conservarlo, haz antes una copia de seguridad desde ese perfil. El perfil principal no se puede borrar porque guarda la biblioteca.`),
        h('div.pf-del', {}, ...profiles().filter((p) => p.id !== MAIN && p.id !== me.id).map((p) => h('button.ghost', { onclick: async () => {
          if (!(await confirmBox(`¿Borrar el perfil «${p.name}» y todo su progreso? No se puede deshacer.`, 'Borrar el perfil'))) return;
          await deleteProfile(p.id); toast(`Perfil «${p.name}» borrado.`); render();
        } }, avatar(p), `Borrar «${p.name}»`))),
        me.id !== MAIN ? h('p.small.muted', {}, 'Para borrar el perfil en el que estás, cambia antes a otro.') : '') : ''));
  };
  render();
  void nav;
};

/** Pone el perfil actual en la barra lateral. */
export function updateRail() {
  const btn = document.getElementById('rail-profile');
  const slot = document.getElementById('rail-profile-slot');
  if (!btn || !slot) return;
  const p = current();
  slot.replaceChildren(avatar(p), h('span.rail-label', {}, p.name));
  btn.setAttribute('aria-label', `Perfil: ${p.name}. Abre el menú de perfil y copia de seguridad`);
  btn.title = `Perfil: ${p.name}`;
}
