// Almacén de la app (IndexedDB) separado por perfil. La biblioteca y las cachés son comunes a todos.
import * as idb from 'idb-keyval';
import { profileDb } from './profiles';

const SHARED = /^(books|puzzles|eval-cache|file:.*|templates:.*)$/;
export const isShared = (k: IDBValidKey) => SHARED.test(String(k));

const name = profileDb();
const mine = name ? idb.createStore(name, 'keyval') : undefined;
const storeFor = (k: IDBValidKey) => (isShared(k) ? undefined : mine);

export const get = <T = any>(k: IDBValidKey) => idb.get<T>(k, storeFor(k));
export const set = (k: IDBValidKey, v: unknown) => idb.set(k, v, storeFor(k));
export const del = (k: IDBValidKey) => idb.del(k, storeFor(k));
/** Claves que ve este perfil: las suyas y las comunes. */
export async function keys(): Promise<IDBValidKey[]> {
  const shared = await idb.keys();
  if (!mine) return shared;
  return [...shared.filter(isShared), ...(await idb.keys(mine))];
}
/** Borra solo lo del perfil; la biblioteca común se queda. */
export async function clear() {
  if (mine) return idb.clear(mine);
  for (const k of await idb.keys()) if (!isShared(k)) await idb.del(k);
}
