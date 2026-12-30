import type { Mount } from '../main';
import { h, toast, confirmBox, pickFile } from '../ui';
import {
  desktopBackup, writeBackup, restoreBackup, readHeader, fileSource, diskSource, backupName, autoCfg, AUTO_KEY,
  lastBackupKey, fmtBytes, autoBackupIfDue, type Source, type AutoCfg, type Summary,
} from '../backup';

const fmtDate = (t: number) => new Date(t).toLocaleString('es', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const ago = (t: number) => { const d = Math.floor((Date.now() - t) / 86_400_000); return d === 0 ? 'hoy' : d === 1 ? 'ayer' : `hace ${d} días`; };
const describe = (s: Summary) => [`${s.books} ${s.books === 1 ? 'libro' : 'libros'}`, `${s.cards} ${s.cards === 1 ? 'posición' : 'posiciones'} de repaso`, `${s.games} ${s.games === 1 ? 'partida' : 'partidas'}`, `${s.activity} ${s.activity === 1 ? 'ejercicio hecho' : 'ejercicios hechos'}`].join(', ');

/** Recordatorio en la barra lateral si nunca has hecho copia o la última tiene más de 14 días. */
export function backupOverdue(): boolean {
  const last = Number(localStorage.getItem(lastBackupKey) ?? 0);
  return !autoCfg() && Date.now() - last > 14 * 86_400_000;
}

export const mountBackup: Mount = (el, nav) => {
  const api = desktopBackup();
  const status = h('p.small.muted', { role: 'status', 'aria-live': 'polite' });
  let busy = false;
  const run = async (label: string, job: () => Promise<void>) => {
    if (busy) return;
    busy = true; el.querySelectorAll('button').forEach((b) => ((b as HTMLButtonElement).disabled = true));
    status.textContent = label;
    try { await job(); } catch (e) { toast((e as Error).message || 'No se pudo completar.', 'error'); status.textContent = ''; }
    finally { busy = false; el.querySelectorAll('button').forEach((b) => ((b as HTMLButtonElement).disabled = false)); }
  };

  const exportNow = () => run('Preparando la copia…', async () => {
    const file = api ? await api.saveDialog(backupName()) : null;
    if (api && !file) { status.textContent = ''; return; }
    const r = await writeBackup(file, (m) => (status.textContent = m));
    status.textContent = '';
    toast(`Copia guardada (${fmtBytes(r.size)})`, 'ok');
    draw();
    nav.refreshBadge();
    if (r.file) status.replaceChildren(`Guardada en ${r.file}. `, h('button.link', { onclick: () => api!.reveal(r.file!) }, 'Mostrar en la carpeta'));
  });

  const restore = () => run('Abriendo la copia…', async () => {
    let src: Source | null = null;
    if (api) { const f = await api.openDialog(); if (f) src = diskSource(f.path, f.size); }
    else { const f = await pickFile('.ajedrez'); if (f) src = fileSource(f); }
    if (!src) { status.textContent = ''; return; }
    const { header } = await readHeader(src);
    status.textContent = '';
    const ok = await confirmBox(
      `Esta copia es del ${fmtDate(header.created)} y tiene ${describe(header.summary)}. Al restaurarla se sustituyen TODOS tus datos actuales por los de la copia. Te recomiendo guardar antes una copia de lo que tienes ahora.`,
      'Sustituir mis datos');
    if (!ok) return;
    await restoreBackup(src, (m) => (status.textContent = m));
    status.textContent = 'Restaurado. Recargando…';
    setTimeout(() => location.reload(), 700);
  });

  const setAuto = (cfg: AutoCfg | null) => { if (cfg) localStorage.setItem(AUTO_KEY, JSON.stringify(cfg)); else localStorage.removeItem(AUTO_KEY); draw(); };
  const chooseFolder = () => run('Eligiendo carpeta…', async () => {
    const dir = await api!.pickFolder();
    status.textContent = '';
    if (!dir) return;
    setAuto({ dir, every: autoCfg()?.every ?? 7, keep: autoCfg()?.keep ?? 5 });
    nav.refreshBadge();
    const file = await autoBackupIfDue();
    if (file) toast('Primera copia automática hecha', 'ok');
    draw();
  });

  const draw = () => {
    const last = Number(localStorage.getItem(lastBackupKey) ?? 0);
    const cfg = autoCfg();
    const lastLine = last ? `Última copia: ${fmtDate(last)} (${ago(last)}).` : 'Todavía no has hecho ninguna copia.';
    const sel = (value: number, opts: [number, string][], on: (n: number) => void) =>
      h('select', { onchange: (e: Event) => on(Number((e.target as HTMLSelectElement).value)) }, ...opts.map(([v, t]) => h('option', { value: v, selected: v === value }, t)));
    el.replaceChildren(h('section.bk', {},
      h('header', {}, h('h1', {}, 'Copia de seguridad'),
        h('p.muted', {}, 'Tus libros (con sus PDF), el repaso, tus partidas, tu progreso y tus ajustes se guardan solo dentro de la app. Una copia los guarda todos en un único archivo .ajedrez que puedes llevar a otro ordenador o guardar en OneDrive.')),
      h(`div.bk-state${last && Date.now() - last < 14 * 86_400_000 ? '.ok' : ''}`, {}, lastLine),
      h('div.bk-grid', {},
        h('article.bk-card', {},
          h('h2', {}, 'Guardar una copia ahora'),
          h('p.small.muted', {}, api ? 'Eliges dónde guardar el archivo. No se borra nada de la app.' : __MOBILE__ ? 'Se abre «Compartir»: guárdala en Drive, en Archivos o envíatela al ordenador.' : 'Se descarga el archivo .ajedrez.'),
          h('button.primary', { onclick: exportNow }, 'Guardar copia')),
        h('article.bk-card', {},
          h('h2', {}, 'Restaurar una copia'),
          h('p.small.muted', {}, 'Sustituye tus datos actuales por los de un archivo .ajedrez. Antes de cambiar nada te enseña qué contiene y comprueba que esté completo.'),
          h('button', { onclick: restore }, 'Restaurar desde archivo…'))),
      api ? h('article.bk-card.bk-auto', {},
        h('h2', {}, 'Copia automática'),
        cfg
          ? h('div.stack', {},
              h('p', {}, 'Carpeta: ', h('strong', {}, cfg.dir)),
              h('div.bk-row', {},
                h('label', {}, 'Cada ', sel(cfg.every, [[1, 'día'], [3, '3 días'], [7, 'semana'], [14, '2 semanas']], (n) => setAuto({ ...cfg, every: n }))),
                h('label', {}, 'Guardar las últimas ', sel(cfg.keep, [[3, '3'], [5, '5'], [10, '10']], (n) => setAuto({ ...cfg, keep: n })), ' copias')),
              h('p.small.muted', {}, cfg.last ? `La última automática fue el ${fmtDate(cfg.last)}. La siguiente se hará al abrir la app cuando toque.` : 'La primera se hará la próxima vez que abras la app.'),
              h('div.bk-row', {},
                h('button', { onclick: chooseFolder }, 'Cambiar carpeta'),
                h('button', { onclick: () => api.reveal(cfg.dir) }, 'Abrir la carpeta'),
                h('button.danger', { onclick: () => setAuto(null) }, 'Desactivar')))
          : h('div.stack', {},
              h('p.small.muted', {}, 'Elige una carpeta (mejor una de OneDrive, así la copia sale también de este ordenador). La app guardará ahí una copia cada semana al abrirse y borrará las antiguas, dejando las 5 últimas.'),
              h('button.primary', { onclick: chooseFolder }, 'Elegir carpeta y activar')))
        : '',
      status));
  };
  draw();
};
