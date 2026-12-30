// Consultas a Lichess y Chess.com. Los dos piden lo mismo: una consulta a la vez y, si responden
// «demasiadas consultas» (429), esperar un minuto antes de volver a preguntar.
export interface NetReply { ok: boolean; status: number; text: string }

const WAIT = 60_000;
const queue = new Map<string, Promise<unknown>>();
const blocked = new Map<string, number>();
const service = (url: string) => (new URL(url).hostname.endsWith('chess.com') ? 'chesscom' : 'lichess');

async function request(url: string, accept: string, token?: string): Promise<NetReply> {
  const desk = (window as any).desktop;
  if (desk?.netGet) return desk.netGet(url, accept, token);
  try {
    const r = await fetch(url, { headers: { Accept: accept, ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
    return { ok: r.ok, status: r.status, text: r.ok ? await r.text() : '' };
  } catch { return { ok: false, status: 0, text: '' }; }
}

export function netGet(url: string, accept = 'application/json', token?: string): Promise<NetReply> {
  const s = service(url);
  const run = async (): Promise<NetReply> => {
    if (Date.now() < (blocked.get(s) ?? 0)) return { ok: false, status: 429, text: '' };
    const r = await request(url, accept, token);
    if (r.status === 429) blocked.set(s, Date.now() + WAIT);
    return r;
  };
  const next = (queue.get(s) ?? Promise.resolve()).then(run, run);
  queue.set(s, next);
  return next;
}
