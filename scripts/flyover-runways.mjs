// Builds public/flyover/runways.json, Flyover's list of paved runways around the world, from
// OurAirports' public-domain data (https://ourairports.com/data/).
// Run: node scripts/flyover-runways.mjs   (or pass the two CSV files: runways.csv airports.csv)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const BASE = 'https://davidmegginson.github.io/ourairports-data/';
const load = async (file, i) => (process.argv[2 + i] ? readFileSync(process.argv[2 + i], 'utf8') : (await fetch(BASE + file)).text());

function parseCsv(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field.replace(/\r$/, '')); rows.push(row); row = []; field = ''; }
    else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

const runways = parseCsv(await load('runways.csv', 0));
const airports = new Map(parseCsv(await load('airports.csv', 1)).map((a) => [a.ident, a]));
const PAVED = /^(ASP|ASPH|CON|CONC|PEM|BIT|TAR|PAVED|PAV|ASF|ASFALT|MAC|ASPHALT|CONCRETE|BITUMEN|TARMAC)/i;
const r5 = (x) => Math.round(+x * 1e5) / 1e5;

const out = [];
for (const r of runways) {
  if (r.closed === '1' || !PAVED.test(r.surface.trim())) continue;
  if (+r.length_ft < 1800 || !r.le_latitude_deg || !r.he_latitude_deg) continue;
  const a = airports.get(r.airport_ident);
  if (!a || a.type === 'closed' || a.type === 'heliport') continue;
  // [airport name, le ident, le lat, le lon, he ident, he lat, he lon, length m, width m]
  out.push([a.name, r.le_ident, r5(r.le_latitude_deg), r5(r.le_longitude_deg), r.he_ident, r5(r.he_latitude_deg), r5(r.he_longitude_deg), Math.round(+r.length_ft * 0.3048), Math.round((+r.width_ft || 100) * 0.3048)]);
}
mkdirSync('public/flyover', { recursive: true });
writeFileSync('public/flyover/runways.json', JSON.stringify(out));
console.log(`${out.length} runways written to public/flyover/runways.json`);
