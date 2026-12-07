// Where to fly: famous places, a place search (OpenStreetMap's Nominatim) and runways near any place
// (from OurAirports' public-domain data, in public/flyover/runways.json). All free and keyless.

export interface Place { name: string; lat: number; lon: number; heading: number; agl: number; note?: string }

export const FEATURED: Place[] = [
  { name: 'Golden Gate, San Francisco', lat: 37.795, lon: -122.56, heading: 70, agl: 400, note: 'Fly under the bridge if you dare' },
  { name: 'Manhattan, New York', lat: 40.655, lon: -74.035, heading: 20, agl: 500, note: 'Up the Hudson past the skyline' },
  { name: 'Grand Canyon, Arizona', lat: 36.02, lon: -112.2, heading: 45, agl: 500, note: 'Drop below the rim' },
  { name: 'The Matterhorn, Switzerland', lat: 46.05, lon: 7.78, heading: 230, agl: 700, note: 'Thin air at 4,000 m' },
  { name: 'Mount Fuji, Japan', lat: 35.27, lon: 138.6, heading: 45, agl: 900, note: 'Climb to clear the summit' },
  { name: 'Sydney Harbour, Australia', lat: -33.875, lon: 151.29, heading: 290, agl: 350, note: 'Opera House and Harbour Bridge' },
  { name: 'Rio de Janeiro, Brazil', lat: -22.975, lon: -43.12, heading: 285, agl: 450, note: 'Sugarloaf, then the Christ statue' },
  { name: 'Honolulu, Hawaii', lat: 21.235, lon: -157.77, heading: 290, agl: 350, note: 'Diamond Head and Waikiki' },
];

export interface Found { name: string; lat: number; lon: number }

export async function search(q: string): Promise<Found[]> {
  const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&q=${encodeURIComponent(q)}`);
  if (!r.ok) throw new Error('Place search is not answering');
  const j: { display_name: string; lat: string; lon: string }[] = await r.json();
  return j.map((f) => ({ name: f.display_name, lat: +f.lat, lon: +f.lon }));
}

export interface Runway {
  airport: string;
  /** Runway number at the end you start from, e.g. "28L". */
  ident: string;
  /** The same physical runway in both directions shares a key. */
  key: string;
  /** Start point (a little in from the end), the threshold, and the far end, degrees. */
  lat: number; lon: number; thrLat: number; thrLon: number; endLat: number; endLon: number;
  heading: number; length: number; width: number;
}

const R = 6371000;
export function distance(lat1: number, lon1: number, lat2: number, lon2: number) {
  const r = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lon2 - lon1) * r) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
export function bearing(lat1: number, lon1: number, lat2: number, lon2: number) {
  const r = Math.PI / 180;
  const y = Math.sin((lon2 - lon1) * r) * Math.cos(lat2 * r);
  const x = Math.cos(lat1 * r) * Math.sin(lat2 * r) - Math.sin(lat1 * r) * Math.cos(lat2 * r) * Math.cos((lon2 - lon1) * r);
  return ((Math.atan2(y, x) / r) + 360) % 360;
}
/** The point `dist` metres from a start along a bearing (degrees). */
export function offset(lat: number, lon: number, brg: number, dist: number) {
  const r = Math.PI / 180;
  return { lat: lat + (dist * Math.cos(brg * r)) / R / r, lon: lon + (dist * Math.sin(brg * r)) / (R * Math.cos(lat * r)) / r };
}

type Row = [string, string, number, number, string, number, number, number, number];
let table: Promise<Row[]> | null = null;
let loaded: Row[] | null = null;

export function loadRunways(): Promise<Row[]> {
  table ??= fetch('/flyover/runways.json').then((r) => {
    if (!r.ok) throw new Error('The runway list did not load. Try again in a moment.');
    return r.json();
  }).then((rows: Row[]) => (loaded = rows));
  return table.catch((e) => { table = null; throw e; });
}

/** Paved runways within `radius` metres of a point, both directions of each, nearest first. From OurAirports (public domain). */
export async function runwaysNear(lat: number, lon: number, radius = 40000): Promise<Runway[]> {
  await loadRunways();
  return runwaysNearNow(lat, lon, radius);
}

/** The same, from the list if it has loaded already (empty if not). */
export function runwaysNearNow(lat: number, lon: number, radius = 40000): Runway[] {
  if (!loaded) { void loadRunways().catch(() => {}); return []; }
  const out: Runway[] = [];
  const dLat = radius / 111000, dLon = dLat / Math.max(Math.cos((lat * Math.PI) / 180), 0.05);
  for (const [airport, leId, leLat, leLon, heId, heLat, heLon, length, width] of loaded) {
    if (Math.abs(leLat - lat) > dLat || Math.abs(leLon - lon) > dLon) continue;
    if (distance(lat, lon, leLat, leLon) > radius) continue;
    const key = `${airport}|${leId}|${leLat}|${leLon}`;
    for (const [id, aLat, aLon, bLat, bLon] of [[leId, leLat, leLon, heLat, heLon], [heId, heLat, heLon, leLat, leLon]] as const) {
      const hdg = bearing(aLat, aLon, bLat, bLon);
      // Start a little in from the end, on the centre line.
      const s = offset(aLat, aLon, hdg, Math.min(15, length * 0.02));
      out.push({
        airport, key, ident: id || String(Math.round(hdg / 10) || 36).padStart(2, '0'),
        lat: s.lat, lon: s.lon, thrLat: aLat, thrLon: aLon, endLat: bLat, endLon: bLon, heading: hdg, length, width: width || 30,
      });
    }
  }
  out.sort((x, y) => distance(lat, lon, x.lat, x.lon) - distance(lat, lon, y.lat, y.lon));
  return out;
}

/** Where a point is relative to a runway end: s metres along it past the threshold, t metres right of the centre line. */
export function runwayPos(rw: Runway, lat: number, lon: number) {
  const r = Math.PI / 180;
  const n = (lat - rw.thrLat) * r * R, e = (lon - rw.thrLon) * r * R * Math.cos(rw.thrLat * r);
  const h = rw.heading * r;
  return { s: n * Math.cos(h) + e * Math.sin(h), t: -n * Math.sin(h) + e * Math.cos(h) };
}

/** A point given in runway coordinates (s along from the threshold, t right of the centre line). */
export function runwayPoint(rw: Runway, s: number, t: number) {
  const a = offset(rw.thrLat, rw.thrLon, rw.heading, s);
  return offset(a.lat, a.lon, rw.heading + 90, t);
}
