// Convierte la base de aperturas de Lichess (CC0, github.com/lichess-org/chess-openings)
// en public/openings.json: [eco, nombre, "jugadas SAN separadas por espacios"].
// Uso: node scripts/build-openings.mjs <carpeta con a.tsv … e.tsv>
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const dir = process.argv[2];
const lines = [];
for (const f of ['a', 'b', 'c', 'd', 'e']) {
  for (const row of readFileSync(join(dir, `${f}.tsv`), 'utf8').split(/\r?\n/).slice(1)) {
    if (!row.trim()) continue;
    const [eco, name, pgn] = row.split('\t');
    const sans = pgn.split(/\s+/).filter((t) => t && !/^\d+\.+$/.test(t));
    lines.push([eco, name, sans.join(' ')]);
  }
}
writeFileSync('public/openings.json', JSON.stringify({ source: 'lichess-org/chess-openings', license: 'CC0-1.0', lines }));
console.log(lines.length, 'líneas');
