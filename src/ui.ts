// Utilidades de interfaz compartidas.

type Attrs = Record<string, any>;
type Child = Node | string | null | undefined | false;

/** Crea un elemento: h('button.primary', { onclick }, 'Texto'). */
export function h<K extends keyof HTMLElementTagNameMap>(sel: K | string, attrs: Attrs = {}, ...children: (Child | Child[])[]): HTMLElement {
  const [tag, ...classes] = sel.split('.');
  const el = document.createElement(tag || 'div');
  if (classes.length) el.className = classes.join(' ');
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'class') el.className += ' ' + v;
    else if (k in el && typeof v !== 'string') (el as any)[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}

let toastTimer = 0;
export function toast(msg: string, kind: 'ok' | 'error' | 'info' = 'info') {
  const t = document.getElementById('toast')!;
  t.textContent = msg;
  t.className = `show ${kind}`;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (t.className = ''), kind === 'error' ? 6000 : 3200);
}

/** Ventana modal; devuelve una función para cerrarla. */
export function modal(title: string, body: HTMLElement, opts: { wide?: boolean; onClose?: () => void } = {}) {
  // Lo que queda detrás de la ventana no se puede pulsar ni enfocar mientras esté abierta.
  const blocked = [...document.body.children].filter((el): el is HTMLElement =>
    el instanceof HTMLElement && el.id !== 'toast' && !el.inert);
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    back.remove();
    for (const el of blocked) el.inert = false;
    document.removeEventListener('keydown', onKey);
    opts.onClose?.();
  };
  // Solo la ventana de encima responde a Escape.
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !back.inert) close(); };
  const back = h('div.modal-back', { onclick: (e: Event) => { if (e.target === back) close(); } },
    h(`div.modal${opts.wide ? '.wide' : ''}`, { role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('header.modal-head', {}, h('h2', {}, title), h('button.icon-btn', { onclick: close, 'aria-label': 'Cerrar' }, '×')),
      body));
  for (const el of blocked) el.inert = true;
  document.body.append(back);
  document.addEventListener('keydown', onKey);
  (back.querySelector('button, input, select, textarea') as HTMLElement | null)?.focus();
  return close;
}

export function confirmBox(question: string, action: string): Promise<boolean> {
  return new Promise((resolve) => {
    let answered = false;
    const close = modal('Confirmar', h('div.stack', {},
      h('p', {}, question),
      h('div.row.end', {},
        h('button', { onclick: () => { answered = true; close(); resolve(false); } }, 'Cancelar'),
        h('button.danger', { onclick: () => { answered = true; close(); resolve(true); } }, action))),
      { onClose: () => { if (!answered) resolve(false); } });
  });
}

export function askText(title: string, initial = '', action = 'Guardar'): Promise<string | null> {
  return new Promise((resolve) => {
    let done = false;
    const input = h('input', { type: 'text', value: initial, style: 'width:100%' }) as HTMLInputElement;
    const ok = () => { const v = input.value.trim(); if (!v) return; done = true; close(); resolve(v); };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') ok(); });
    const close = modal(title, h('div.stack', {}, input,
      h('div.row.end', {}, h('button', { onclick: () => { done = true; close(); resolve(null); } }, 'Cancelar'), h('button.primary', { onclick: ok }, action))),
      { onClose: () => { if (!done) resolve(null); } });
    input.focus(); input.select();
  });
}

export function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    // Android no reconoce extensiones como .pgn o .ajedrez y no dejaría elegirlas.
    const input = h('input', { type: 'file', accept: __MOBILE__ ? '*/*' : accept }) as HTMLInputElement;
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}
