// Elige los problemas que van dentro de la app móvil.
// Uso: node scripts/build-puzzles-mobile.mjs <lichess_db_puzzle.csv.zst> <salida.json>
// La base de Lichess es de dominio público (CC0). El sorteo es fijo: con la misma base sale la misma selección.
import fs from 'node:fs';
import zlib from 'node:zlib';
import readline from 'node:readline';

const [, , src, out] = process.argv;
const PER_BAND = 500; // problemas por cada 100 puntos de nivel
let s = 20261230;
const rnd = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

const bands = new Map(), seen = new Map();
let header = true;
const rl = readline.createInterface({ input: fs.createReadStream(src).pipe(zlib.createZstdDecompress()), crlfDelay: Infinity });
rl.on('line', (line) => {
  if (header) { header = false; return; }
  const c = line.split(',');
  if (!(Number(c[5]) >= 85 && Number(c[6]) >= 500)) return;
  const band = Math.max(4, Math.min(28, Math.floor(Number(c[3]) / 100)));
  const n = (seen.get(band) ?? 0) + 1; seen.set(band, n);
  if (!bands.has(band)) bands.set(band, []);
  const list = bands.get(band);
  if (list.length < PER_BAND) list.push(c); else { const j = Math.floor(rnd() * n); if (j < PER_BAND) list[j] = c; }
});
rl.on('close', () => {
  // Fila compacta: [id, fen, jugadas, puntuación, temas, enlace sin «https://lichess.org/»]
  const rows = [...bands.entries()].sort((a, b) => a[0] - b[0]).flatMap(([, l]) => l)
    .map((c) => [c[0], c[1], c[2], Number(c[3]), c[7] ?? '', (c[8] ?? '').replace('https://lichess.org/', '')]);
  fs.writeFileSync(out, JSON.stringify(rows));
  console.log(rows.length, 'problemas', fs.statSync(out).size, 'bytes', [...bands].sort((a, b) => a[0] - b[0]).map(([b, l]) => `${b}:${l.length}`).join(' '));
});
