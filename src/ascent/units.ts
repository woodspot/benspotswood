// Ascent: metric or US units. The game works in metric; text is converted on its way to the screen.

export type Units = 'metric' | 'us';
const KEY = 'ascent-units';
let units: Units = 'metric';
try { if (typeof localStorage !== 'undefined' && localStorage.getItem(KEY) === 'us') units = 'us'; } catch { /* private mode */ }

export const getUnits = (): Units => units;
export function setUnits(u: Units) {
  units = u;
  try { localStorage.setItem(KEY, u); } catch { /* private mode */ }
}

/** A number written like the source: commas for thousands, decimals kept to a sensible precision. */
function num(v: number, decimals: number): string {
  const a = Math.abs(v);
  let d: number;
  if (a >= 1000) {
    // Three significant figures is honest for converted numbers.
    const p = 10 ** (Math.floor(Math.log10(a)) - 2);
    return (Math.round(v / p) * p).toLocaleString('en-US');
  }
  if (a >= 100) d = 0;
  else if (a >= 10) d = Math.min(decimals, 1);
  else d = Math.max(1, Math.min(decimals, 2));
  return v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
}

interface Conv { f: (v: number) => number; unit: string }
/** How each metric unit becomes a US one. `big` is the largest number in the group (in the metric unit). */
function convFor(unit: string, big: number): Conv | null {
  switch (unit) {
    case 'km/s': return { f: (v) => v * 2236.94, unit: 'mph' };
    case 'm/s': return big < 50 ? { f: (v) => v * 3.28084, unit: 'ft/s' } : { f: (v) => v * 2.23694, unit: 'mph' };
    case 'm/s²': return { f: (v) => v * 3.28084, unit: 'ft/s²' };
    case 'km': return big < 10 ? { f: (v) => v * 3280.84, unit: 'ft' } : { f: (v) => v * 0.621371, unit: 'mi' };
    case 'm': return big < 1609 ? { f: (v) => v * 3.28084, unit: 'ft' } : { f: (v) => v * 0.000621371, unit: 'mi' };
    case 't': return { f: (v) => v * 1.10231, unit: 'tons' };
    case 'kg': return { f: (v) => v * 2.20462, unit: 'lb' };
    case 'kN': return { f: (v) => v * 224.809, unit: 'lbf' };
    case 'kPa': return { f: (v) => v * 0.145038, unit: 'psi' };
    default: return null;
  }
}

const N = String.raw`\d[\d,]*(?:\.\d+)?k?`;
// A number, then optionally more numbers joined by ×, →, / or a dash, then a space and a metric unit.
const RE = new RegExp(String.raw`(?<![\w.#])(${N})((?:\s?(?:×|→|\/|–)\s?${N})*)\s(km\/s|m\/s²|m\/s|km|kPa|kN|kg|t|m)(?![\w/²])`, 'g');

function parse(s: string): { v: number; dec: number } {
  const k = s.endsWith('k');
  const t = (k ? s.slice(0, -1) : s).replace(/,/g, '');
  const dot = t.indexOf('.');
  return { v: Number(t) * (k ? 1000 : 1), dec: dot < 0 ? 0 : t.length - dot - 1 };
}

/** Convert metric amounts in a piece of text (or HTML) to US units, if the player chose them. */
export function loc(text: string): string {
  if (units === 'metric' || !text) return text;
  return text.replace(RE, (all, first: string, rest: string, unit: string) => {
    const nums: string[] = [first];
    const seps: string[] = [];
    const rx = new RegExp(String.raw`(\s?(?:×|→|\/|–)\s?)(${N})`, 'g');
    let m: RegExpExecArray | null;
    while ((m = rx.exec(rest))) { seps.push(m[1]); nums.push(m[2]); }
    const parsed = nums.map(parse);
    if (parsed.some((p) => !Number.isFinite(p.v))) return all;
    const c = convFor(unit, Math.max(...parsed.map((p) => Math.abs(p.v))));
    if (!c) return all;
    let out = num(c.f(parsed[0].v), parsed[0].dec);
    for (let i = 1; i < parsed.length; i++) out += seps[i - 1] + num(c.f(parsed[i].v), parsed[i].dec);
    return `${out} ${c.unit}`;
  });
}

/** A round length for a map scale bar, in metres, and its label. */
export function scaleBar(maxM: number): { m: number; label: string } {
  const nice = (x: number) => { const p = 10 ** Math.floor(Math.log10(x)); const f = x / p; return (f >= 5 ? 5 : f >= 2 ? 2 : 1) * p; };
  if (units === 'us') {
    const mi = maxM / 1609.344;
    if (mi >= 1) { const n = nice(mi); return { m: n * 1609.344, label: `${n.toLocaleString('en-US')} mi` }; }
    const n = nice(maxM * 3.28084);
    return { m: n / 3.28084, label: `${n.toLocaleString('en-US')} ft` };
  }
  if (maxM >= 1000) { const n = nice(maxM / 1000); return { m: n * 1000, label: `${n.toLocaleString('en-US')} km` }; }
  const n = nice(maxM);
  return { m: n, label: `${n} m` };
}
