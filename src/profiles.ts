// Perfiles locales: cada persona que usa la app en este ordenador tiene su progreso aparte.
// El primer perfil («principal») usa los datos de siempre; los demás guardan los suyos con un prefijo
// en localStorage y en su propia base de IndexedDB. La biblioteca (libros, PDF, puzles) es común.
// Este módulo se carga antes que cualquier otro: sustituye window.localStorage por una vista del perfil.

export interface Profile { id: string; name: string; color: number; created: number }

const raw = window.localStorage;
const LIST = 'profiles.list';
const LAST = 'profiles.last';
const CHOSEN = 'profiles.chosen'; // en sessionStorage: ya se eligió en esta apertura
export const MAIN = 'main';
export const COLORS = ['#7fa650', '#d9a441', '#5b9bd5', '#c8677a', '#8c7bd1', '#4fb3a5'];

const isGlobal = (k: string) => k.startsWith('profiles.') || k.startsWith('p:');

export function profiles(): Profile[] {
  try { const l = JSON.parse(raw.getItem(LIST) || '[]'); if (Array.isArray(l) && l.length) return l; } catch { /* lista dañada */ }
  return [{ id: MAIN, name: 'Perfil principal', color: 0, created: 0 }];
}
const saveList = (l: Profile[]) => raw.setItem(LIST, JSON.stringify(l));

function pickInitial(): string {
  const l = profiles();
  const last = raw.getItem(LAST);
  return l.some((p) => p.id === last) ? last! : l[0].id;
}
const currentId = pickInitial();
export const current = (): Profile => profiles().find((p) => p.id === currentId) ?? profiles()[0];
/** Con más de un perfil, al abrir la app se pregunta quién va a entrenar. */
export const needsChoice = () => profiles().length > 1 && !sessionStorage.getItem(CHOSEN);
export const markChosen = () => sessionStorage.setItem(CHOSEN, '1');

const prefix = (id: string) => (id === MAIN ? '' : `p:${id}:`);

/** localStorage visto desde un perfil: mismas funciones, solo sus claves. */
class ScopedStorage {
  constructor(private pre: string) {}
  private own(): string[] {
    const out: string[] = [];
    for (let i = 0; i < raw.length; i++) {
      const k = raw.key(i)!;
      if (this.pre ? k.startsWith(this.pre) : !isGlobal(k)) out.push(this.pre ? k.slice(this.pre.length) : k);
    }
    return out;
  }
  get length() { return this.own().length; }
  key(i: number) { return this.own()[i] ?? null; }
  getItem(k: string) { return raw.getItem(this.pre + k); }
  setItem(k: string, v: string) { raw.setItem(this.pre + k, String(v)); }
  removeItem(k: string) { raw.removeItem(this.pre + k); }
  clear() { for (const k of this.own()) raw.removeItem(this.pre + k); }
}
Object.defineProperty(window, 'localStorage', { value: new ScopedStorage(prefix(currentId)), configurable: true });

/** Base de IndexedDB del perfil (el principal usa la de siempre). */
export const profileDb = () => (currentId === MAIN ? null : `eaj-perfil-${currentId}`);

export function switchTo(id: string) {
  raw.setItem(LAST, id);
  markChosen();
  location.reload();
}

export function createProfile(name: string): Profile {
  const l = profiles();
  if (!raw.getItem(LIST)) saveList(l); // guarda el principal la primera vez
  const used = new Set(l.map((p) => p.color));
  const p: Profile = { id: Math.random().toString(36).slice(2, 8), name, color: [0, 1, 2, 3, 4, 5].find((c) => !used.has(c)) ?? l.length % COLORS.length, created: Date.now() };
  saveList([...l, p]);
  return p;
}

export function renameProfile(id: string, name: string) {
  saveList(profiles().map((p) => (p.id === id ? { ...p, name } : p)));
}

/** Borra un perfil y todo su progreso (no el principal, que guarda la biblioteca). */
export async function deleteProfile(id: string) {
  if (id === MAIN) throw new Error('El perfil principal no se puede borrar.');
  const pre = prefix(id);
  const ks: string[] = [];
  for (let i = 0; i < raw.length; i++) { const k = raw.key(i)!; if (k.startsWith(pre)) ks.push(k); }
  ks.forEach((k) => raw.removeItem(k));
  await new Promise<void>((res) => { const r = indexedDB.deleteDatabase(`eaj-perfil-${id}`); r.onsuccess = r.onerror = r.onblocked = () => res(); });
  saveList(profiles().filter((p) => p.id !== id));
  if (raw.getItem(LAST) === id) raw.setItem(LAST, MAIN);
}

export const initial = (p: Profile) => (p.name.trim()[0] ?? '?').toUpperCase();
export const colorOf = (p: Profile) => COLORS[p.color % COLORS.length];
