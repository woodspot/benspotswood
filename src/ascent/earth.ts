// Ascent: a lifelike Earth for the maps. Continents, ice and deserts are painted once onto a flat map,
// then wrapped onto a lit globe pixel by pixel (cached), with drifting clouds and a blue haze of air.

type Poly = [number, number][];
// Rough outlines, as [longitude, latitude] in degrees. Enough to be recognisable from orbit.
const LAND: Poly[] = [
  // North America
  [[-168, 66], [-156, 71], [-140, 70], [-128, 70], [-115, 68], [-95, 72], [-82, 66], [-78, 72], [-65, 60], [-61, 54], [-56, 50], [-66, 45], [-70, 42], [-76, 38], [-76, 35], [-81, 31], [-80, 25], [-83, 29], [-90, 30], [-97, 27], [-97, 21], [-92, 19], [-88, 21], [-87, 16], [-83, 15], [-83, 10], [-78, 8], [-80, 7], [-85, 10], [-92, 14], [-105, 20], [-110, 24], [-113, 31], [-115, 30], [-110, 23], [-117, 32], [-121, 35], [-124, 40], [-124, 47], [-128, 51], [-136, 58], [-146, 61], [-154, 58], [-162, 55], [-158, 59], [-165, 61]],
  // Greenland
  [[-55, 60], [-43, 60], [-32, 66], [-21, 71], [-19, 78], [-28, 83], [-45, 83], [-62, 81], [-70, 77], [-58, 75], [-52, 69]],
  // South America
  [[-78, 9], [-72, 12], [-62, 11], [-52, 5], [-50, 0], [-44, -2], [-35, -6], [-39, -14], [-41, -22], [-48, -26], [-53, -34], [-58, -38], [-62, -40], [-65, -45], [-68, -51], [-70, -55], [-74, -52], [-75, -46], [-73, -38], [-71, -30], [-70, -18], [-76, -14], [-81, -6], [-80, -1], [-78, 4]],
  // Africa
  [[-17, 21], [-16, 14], [-12, 8], [-8, 4], [0, 5], [6, 4], [9, 3], [9, -1], [12, -6], [13, -12], [12, -18], [15, -27], [18, -34], [26, -34], [32, -29], [35, -24], [40, -16], [39, -7], [42, 0], [48, 5], [51, 11], [44, 11], [42, 15], [38, 18], [35, 24], [33, 29], [30, 31], [20, 32], [11, 33], [10, 37], [0, 36], [-6, 35], [-10, 30], [-14, 26]],
  // Madagascar
  [[44, -25], [47, -25], [50, -15], [49, -12], [44, -17]],
  // Eurasia
  [[-10, 36], [-9, 43], [-2, 44], [-1, 46], [-4, 48], [2, 51], [8, 54], [10, 57], [5, 59], [5, 62], [14, 67], [25, 71], [40, 68], [44, 66], [55, 69], [68, 72], [80, 73], [100, 77], [113, 74], [130, 71], [150, 71], [170, 70], [180, 68], [180, 64], [172, 61], [160, 60], [156, 51], [162, 56], [163, 61], [150, 59], [140, 54], [141, 48], [135, 43], [129, 41], [126, 37], [126, 35], [122, 31], [121, 25], [113, 22], [108, 21], [106, 17], [109, 11], [105, 9], [100, 13], [100, 6], [104, 1], [99, 7], [97, 16], [94, 19], [91, 22], [86, 20], [80, 15], [77, 8], [74, 14], [72, 21], [67, 24], [61, 25], [57, 26], [56, 24], [59, 22], [55, 17], [45, 13], [43, 16], [39, 22], [35, 28], [34, 31], [35, 36], [30, 36], [27, 37], [26, 40], [23, 36], [21, 39], [19, 42], [13, 45], [16, 41], [18, 40], [12, 42], [9, 44], [3, 43], [-1, 38], [-5, 36]],
  // Arabian gulf side of Arabia is part of Eurasia above; Britain and Ireland
  [[-5, 50], [1, 51], [2, 53], [0, 55], [-2, 57], [-3, 59], [-6, 58], [-5, 55], [-3, 54], [-4, 52]],
  [[-10, 52], [-6, 52], [-6, 55], [-8, 55], [-10, 54]],
  // Scandinavia fill-in, Iceland
  [[-24, 64], [-14, 64], [-14, 66], [-22, 66]],
  // Japan
  [[130, 31], [134, 34], [140, 35], [142, 40], [141, 45], [145, 44], [140, 41], [138, 37], [133, 35], [130, 33]],
  // Sumatra, Java, Borneo, Sulawesi, New Guinea, Philippines
  [[95, 5], [98, 3], [104, -3], [106, -6], [102, -4], [98, 0]],
  [[106, -6], [114, -8], [115, -9], [106, -8]],
  [[109, 1], [111, 2], [117, 7], [119, 5], [118, 0], [116, -4], [110, -3]],
  [[119, -5], [121, 1], [125, 1], [123, -5]],
  [[131, -1], [138, -2], [146, -6], [150, -10], [143, -9], [138, -8], [132, -4]],
  [[120, 18], [122, 18], [124, 13], [126, 7], [122, 7], [121, 13]],
  // Australia
  [[114, -22], [117, -20], [122, -18], [126, -14], [130, -12], [136, -12], [137, -16], [140, -18], [142, -11], [146, -19], [150, -23], [153, -27], [153, -32], [150, -37], [146, -39], [140, -38], [137, -35], [132, -32], [124, -34], [116, -35], [115, -30]],
  // Tasmania, New Zealand
  [[145, -41], [148, -41], [147, -43.5], [145, -43]],
  [[172, -34], [175, -37], [178, -38], [175, -41], [171, -44], [167, -46], [169, -44], [173, -41]],
  // Antarctica
  [[-180, -72], [-150, -76], [-120, -73], [-90, -72], [-75, -70], [-60, -64], [-58, -70], [-40, -78], [-10, -71], [20, -70], [50, -67], [80, -67], [110, -66], [140, -67], [165, -72], [180, -72], [180, -90], [-180, -90]],
];
// Dry places, painted over the land in sand colours: [lon, lat, rx, ry] in degrees.
const DESERTS: [number, number, number, number][] = [
  [8, 22, 24, 8], [30, 24, 8, 6], [46, 22, 9, 7], [55, 30, 8, 5], [68, 30, 6, 4], [100, 42, 16, 4], [80, 40, 6, 3],
  [134, -25, 13, 6], [20, -23, 6, 5], [-112, 33, 6, 5], [-70, -24, 3, 7], [-66, -42, 4, 5],
];
// Thick forest, darker green: [lon, lat, rx, ry].
const FORESTS: [number, number, number, number][] = [[-62, -6, 12, 7], [22, 0, 10, 6], [112, 0, 10, 5], [90, 60, 40, 6], [-100, 55, 25, 5]];

const TW = 1024, TH = 512;
let tex: Uint8ClampedArray | null = null;
let clouds: Uint8ClampedArray | null = null;

function rand(seed: number) { let x = seed; return () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 4294967296; }; }

function paintMaps() {
  const cv = document.createElement('canvas');
  cv.width = TW; cv.height = TH;
  const c = cv.getContext('2d')!;
  const X = (lon: number) => ((lon + 180) / 360) * TW, Y = (lat: number) => ((90 - lat) / 180) * TH;
  // Ocean: deeper blue away from the coasts comes later from the shading.
  const og = c.createLinearGradient(0, 0, 0, TH);
  og.addColorStop(0, '#1d4f8a'); og.addColorStop(0.5, '#0f3d7a'); og.addColorStop(1, '#1d4f8a');
  c.fillStyle = og; c.fillRect(0, 0, TW, TH);
  // Shallow seas: a pale ring round the land.
  c.lineJoin = 'round';
  const path = (p: Poly) => { c.beginPath(); p.forEach(([lo, la], i) => (i ? c.lineTo(X(lo), Y(la)) : c.moveTo(X(lo), Y(la)))); c.closePath(); };
  c.strokeStyle = 'rgba(70,150,190,.55)'; c.lineWidth = 7;
  for (const p of LAND) { path(p); c.stroke(); }
  c.fillStyle = '#4f7a3a';
  for (const p of LAND) { path(p); c.fill(); }
  // Everything below paints on land only.
  c.globalCompositeOperation = 'source-atop';
  const blob = (lon: number, lat: number, rx: number, ry: number, col: string) => {
    const g = c.createRadialGradient(X(lon), Y(lat), 0, X(lon), Y(lat), (rx / 360) * TW);
    g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.save(); c.translate(X(lon), Y(lat)); c.scale(1, ry / rx); c.beginPath(); c.arc(0, 0, (rx / 360) * TW, 0, Math.PI * 2); c.restore(); c.fill();
  };
  for (const [lo, la, rx, ry] of FORESTS) blob(lo, la, rx * 1.3, ry * 1.3, 'rgba(30,72,32,.85)');
  for (const [lo, la, rx, ry] of DESERTS) blob(lo, la, rx * 1.4, ry * 1.4, 'rgba(206,176,118,.95)');
  // Tundra and ice towards the poles, mountains as speckle.
  const pg = c.createLinearGradient(0, 0, 0, TH);
  pg.addColorStop(0, 'rgba(245,248,252,1)'); pg.addColorStop(0.1, 'rgba(240,244,250,.95)'); pg.addColorStop(0.16, 'rgba(150,150,120,.5)'); pg.addColorStop(0.22, 'rgba(0,0,0,0)');
  pg.addColorStop(0.8, 'rgba(0,0,0,0)'); pg.addColorStop(0.86, 'rgba(240,244,250,.9)'); pg.addColorStop(1, 'rgba(250,252,255,1)');
  c.fillStyle = pg; c.fillRect(0, 0, TW, TH);
  const r = rand(7);
  for (let i = 0; i < 2600; i++) {
    const x = r() * TW, y = r() * TH, s = 1 + r() * 3;
    c.fillStyle = r() < 0.5 ? 'rgba(0,0,0,.10)' : 'rgba(255,255,240,.08)';
    c.fillRect(x, y, s, s);
  }
  c.globalCompositeOperation = 'source-over';
  // Sea ice round Antarctica and in the Arctic.
  c.fillStyle = 'rgba(235,242,250,.85)'; c.fillRect(0, 0, TW, Y(82)); c.fillRect(0, Y(-74), TW, TH - Y(-74));
  tex = c.getImageData(0, 0, TW, TH).data;

  // Clouds: soft streaks, thicker in the storm belts and along the equator.
  c.clearRect(0, 0, TW, TH);
  const r2 = rand(31);
  for (let i = 0; i < 760; i++) {
    const belt = r2();
    const lat = belt < 0.3 ? (r2() - 0.5) * 20 : belt < 0.75 ? (r2() < 0.5 ? -1 : 1) * (40 + r2() * 25) : (r2() - 0.5) * 150;
    const x = r2() * TW, y = Y(lat);
    const w = 6 + r2() * 36, h = 2 + r2() * 7;
    const g = c.createRadialGradient(x, y, 0, x, y, w);
    g.addColorStop(0, `rgba(255,255,255,${0.18 + r2() * 0.37})`); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.save(); c.translate(x, y); c.rotate((r2() - 0.5) * 0.6); c.scale(1, h / w); c.beginPath(); c.arc(0, 0, w, 0, Math.PI * 2); c.restore(); c.fill();
    // Wrap round the edge of the map.
    if (x < w || x > TW - w) { c.save(); c.translate(x < w ? x + TW : x - TW, y); c.scale(1, h / w); c.beginPath(); c.arc(0, 0, w, 0, Math.PI * 2); c.restore(); c.fill(); }
  }
  clouds = c.getImageData(0, 0, TW, TH).data;
}

interface Globe { size: number; cv: HTMLCanvasElement; ctx: CanvasRenderingContext2D; img: ImageData; u: Int32Array; v: Int32Array; shade: Float32Array; rot: number; cloudRot: number }
const globes = new Map<number, Globe>();

function globeFor(size: number): Globe {
  let G = globes.get(size);
  if (G) return G;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d')!;
  const n = size * size;
  const u = new Int32Array(n).fill(-1), v = new Int32Array(n), shade = new Float32Array(n);
  // Light from the upper left, a little in front: the same as the other worlds on the maps.
  const L = [-0.55, -0.45, 0.7], ll = Math.hypot(...L);
  const tilt = (23.4 * Math.PI) / 180;
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = ((i + 0.5) / size) * 2 - 1, y = ((j + 0.5) / size) * 2 - 1;
      const d2 = x * x + y * y;
      if (d2 > 1) continue;
      const z = Math.sqrt(1 - d2);
      // Tilt the axis a little, so the poles show.
      const yy = y * Math.cos(tilt) - z * Math.sin(tilt) * 0.35, zz = z * Math.cos(tilt) + y * Math.sin(tilt) * 0.35;
      const lat = Math.asin(Math.max(-1, Math.min(1, -yy)));
      const lon = Math.atan2(x, zz);
      const k = j * size + i;
      u[k] = Math.floor(((lon / (2 * Math.PI)) + 0.5) * TW) % TW;
      v[k] = Math.min(TH - 1, Math.floor((0.5 - lat / Math.PI) * TH));
      const lam = Math.max(0, (x * L[0] + y * L[1] + z * L[2]) / ll);
      // Soft day side, a dim night side, and the air thickening towards the rim.
      shade[k] = 0.16 + 0.95 * Math.pow(lam, 0.8) - 0.18 * Math.pow(1 - z, 3);
    }
  }
  G = { size, cv, ctx, img: ctx.createImageData(size, size), u, v, shade, rot: NaN, cloudRot: NaN };
  globes.set(size, G);
  return G;
}

function renderGlobe(G: Globe, rot: number, cloudRot: number) {
  if (!tex || !clouds) return;
  const off = Math.round((rot / 360) * TW), coff = Math.round((cloudRot / 360) * TW);
  if (off === G.rot && coff === G.cloudRot) return;
  G.rot = off; G.cloudRot = coff;
  const out = G.img.data, n = G.size * G.size;
  for (let k = 0; k < n; k++) {
    const p = k * 4;
    const uu = G.u[k];
    if (uu < 0) { out[p + 3] = 0; continue; }
    const row = G.v[k] * TW;
    const t = (row + ((uu + off) % TW + TW) % TW) * 4;
    const cl = (row + ((uu + coff) % TW + TW) % TW) * 4;
    const a = clouds[cl + 3] / 255;
    const s = G.shade[k];
    // Haze: a blue tint that grows towards the edge of the disc.
    const rim = 1 - s;
    let r = tex[t] * (1 - a) + 255 * a, g = tex[t + 1] * (1 - a) + 255 * a, b = tex[t + 2] * (1 - a) + 255 * a;
    r = r * s + 40 * rim * 0.25; g = g * s + 90 * rim * 0.25; b = b * s + 170 * rim * 0.3;
    out[p] = r; out[p + 1] = g; out[p + 2] = b; out[p + 3] = 255;
  }
  G.ctx.putImageData(G.img, 0, 0);
}

// ---------- close up: a huge disc, seen from a rocket ----------
function hash2(x: number, y: number) { const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return h - Math.floor(h); }
function vnoise(x: number, y: number) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy), b = hash2(ix + 1, iy), c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
let bigCv: HTMLCanvasElement | null = null;
let bigCtx: CanvasRenderingContext2D | null = null;
/** Paint the part of a big disc that is on screen, pixel by pixel, with fine detail added to the map. */
function drawBig(c: CanvasRenderingContext2D, x: number, y: number, r: number, rotDeg: number, cloudDeg: number, latDeg: number, light: number) {
  if (!tex || !clouds) return;
  const tr = c.getTransform();
  const vw = c.canvas.width / (tr.a || 1), vh = c.canvas.height / (tr.d || 1);
  const x0 = Math.max(0, Math.floor(x - r)), x1 = Math.min(vw, Math.ceil(x + r));
  const y0 = Math.max(0, Math.floor(y - r)), y1 = Math.min(vh, Math.ceil(y + r));
  if (x1 <= x0 || y1 <= y0) return;
  const S = Math.max(2, Math.round(vw / 520));
  const W = Math.ceil((x1 - x0) / S), H = Math.ceil((y1 - y0) / S);
  if (!bigCv) { bigCv = document.createElement('canvas'); bigCtx = bigCv.getContext('2d')!; }
  if (bigCv.width !== W || bigCv.height !== H) { bigCv.width = W; bigCv.height = H; }
  const img = bigCtx!.createImageData(W, H), out = img.data;
  // Frame: screen right is east, the top of the disc (under the rocket) is at the launch latitude.
  const ph = (latDeg * Math.PI) / 180, sn = Math.sin(ph), cs = Math.cos(ph);
  const rot = (rotDeg * Math.PI) / 180, crot = (cloudDeg * Math.PI) / 180;
  const L = [-0.35, 0.6, 0.72], ll = Math.hypot(...L);
  for (let j = 0; j < H; j++) {
    const Y = -((y0 + (j + 0.5) * S) - y) / r;
    for (let i = 0; i < W; i++) {
      const X = ((x0 + (i + 0.5) * S) - x) / r;
      const d2 = X * X + Y * Y;
      const p = (j * W + i) * 4;
      if (d2 >= 1) { out[p + 3] = 0; continue; }
      const Z = Math.sqrt(1 - d2);
      const lat = Math.asin(Math.max(-1, Math.min(1, sn * Y + cs * Z)));
      const lonR = Math.atan2(X, cs * Y - sn * Z);
      const sample = (lon: number) => {
        let u = (lon / (2 * Math.PI) + 0.5) % 1; if (u < 0) u += 1;
        return (Math.min(TH - 1, Math.floor((0.5 - lat / Math.PI) * TH)) * TW + Math.floor(u * TW)) * 4;
      };
      const t = sample(lonR + rot), cl = sample(lonR + crot);
      // Fine detail: fields, hills and wisps that the flat map is too coarse to hold.
      const n1 = vnoise((lonR + rot) * 900, lat * 900), n2 = vnoise((lonR + rot) * 4000, lat * 4000);
      const det = 0.82 + 0.22 * n1 + 0.12 * n2;
      const cn = vnoise((lonR + crot) * 700, lat * 1400);
      const a = Math.min(1, (clouds[cl + 3] / 255) * (0.55 + cn * 0.9));
      const lam = Math.max(0, (X * L[0] + Y * L[1] + Z * L[2]) / ll);
      const sh = (0.3 + 0.8 * lam) * light;
      // Air along the line of sight: only a thin band at the horizon is washed out, however big the disc.
      const haze = Math.min(1, Math.pow(0.025 / Math.max(Z, 0.005), 1.2));
      const mix = (v: number, hz: number) => (v * det * (1 - a) + 250 * a) * sh * (1 - haze * 0.6) + hz * haze;
      out[p] = mix(tex[t], 120 * light); out[p + 1] = mix(tex[t + 1], 175 * light); out[p + 2] = mix(tex[t + 2], 240 * light); out[p + 3] = 255;
    }
  }
  bigCtx!.putImageData(img, 0, 0);
  c.save();
  c.imageSmoothingEnabled = true;
  c.drawImage(bigCv, x0, y0, W * S, H * S);
  c.restore();
}

/** How to draw the Earth: as a globe on a map, or close up under a rocket (east to the right, the launch site on top). */
export interface EarthOpts { big?: boolean; lat?: number; rotDeg?: number; light?: number }
/**
 * Draw the Earth at (x, y) with radius r (pixels). `hours` is game time: it turns once a day, and the clouds drift.
 * Very large discs (looking at the horizon) are painted close up, with fine detail added.
 */
export function drawEarth(c: CanvasRenderingContext2D, x: number, y: number, r: number, hours = 0, o: EarthOpts = {}) {
  if (r < 0.5) return;
  if (!tex) { try { paintMaps(); } catch { /* no canvas (tests) */ } }
  // The air: a thin blue glow outside the edge.
  const glowR = r * (r > 400 ? 1.012 : 1.08) + 1.5;
  const ag = c.createRadialGradient(x, y, r * 0.97, x, y, glowR);
  ag.addColorStop(0, 'rgba(120,190,255,.55)'); ag.addColorStop(0.5, 'rgba(90,160,255,.18)'); ag.addColorStop(1, 'rgba(80,140,255,0)');
  c.fillStyle = ag; c.beginPath(); c.arc(x, y, glowR, 0, Math.PI * 2); c.fill();
  const spin = -(hours / 23.934) * 360;
  if (tex && (o.big || r > 2500)) { drawBig(c, x, y, r, spin + (o.rotDeg ?? 0), spin * 0.97 + 40 + (o.rotDeg ?? 0), o.lat ?? 30, o.light ?? 1); return; }
  if (!tex) {
    c.fillStyle = '#16457e'; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
    return;
  }
  const size = r < 24 ? 48 : r < 60 ? 128 : r < 140 ? 256 : 512;
  const G = globeFor(size);
  renderGlobe(G, -(hours / 23.934) * 360, -(hours / 23.934) * 360 * 0.97 + 40);
  c.save();
  c.imageSmoothingEnabled = true;
  c.drawImage(G.cv, x - r, y - r, r * 2, r * 2);
  c.restore();
}
