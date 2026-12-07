// Clouds from the weather: puffy cumulus scattered on a fixed grid around the plane, as many as the
// cloud cover asks for, at a cloud base worked out from the temperature and dew point. Each cloud
// is a cluster of soft, flat-bottomed sprites drawn in code.
import { Billboard, BillboardCollection, BlendOption, Cartesian3, Color, Matrix4, Scene, Transforms } from 'cesium';
import { Weather } from './weather';

const CELL = 2600;
const REACH = 7;

/** Repeatable random numbers for a grid cell. */
function rand(i: number, j: number, k: number) {
  const x = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453;
  return x - Math.floor(x);
}

/** Cloud base above sea level (m): about 125 m for each degree between temperature and dew point. */
export function cloudBase(w: Weather) {
  const spread = w.dew === undefined ? 8 : Math.max(0, w.temp - w.dew);
  return w.elev + Math.min(Math.max(spread * 125, 350), 3000);
}

/** A soft white puff, grey underneath, on a canvas. */
function puffImage(seed: number): HTMLCanvasElement {
  const S = 256, c = document.createElement('canvas');
  c.width = S; c.height = S;
  const g = c.getContext('2d')!;
  for (let k = 0; k < 14; k++) {
    const x = S * (0.25 + 0.5 * rand(seed, k, 1)), y = S * (0.35 + 0.3 * rand(seed, k, 2)), r = S * (0.12 + 0.14 * rand(seed, k, 3));
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(255,255,255,0.55)');
    gr.addColorStop(0.6, 'rgba(255,255,255,0.3)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  // Shade the underside.
  g.globalCompositeOperation = 'source-atop';
  const sh = g.createLinearGradient(0, S * 0.4, 0, S * 0.8);
  sh.addColorStop(0, 'rgba(150,160,178,0)');
  sh.addColorStop(1, 'rgba(120,130,150,0.85)');
  g.fillStyle = sh;
  g.fillRect(0, 0, S, S);
  return c;
}

export class CloudLayer {
  private sprites: BillboardCollection;
  private cells = new Map<string, Billboard[]>();
  private key = '';
  private images = [1, 2, 3, 4].map(puffImage);
  /** Daylight on the clouds, 0.15 (night) to 1 (day). */
  private light = 1;

  constructor(scene: Scene) {
    this.sprites = scene.primitives.add(new BillboardCollection({ scene, blendOption: BlendOption.TRANSLUCENT }));
  }

  /** Dims the clouds as the sun goes down (light 0.15 to 1). */
  setLight(light: number) {
    if (Math.abs(light - this.light) < 0.03) return;
    this.light = light;
    for (const list of this.cells.values()) for (const b of list) {
      const t = (b.id as number) * light;
      b.color = new Color(t, t, t * 1.02, 0.92);
    }
  }

  /** Lays out clouds around a point (degrees) for the weather; cheap to call every frame. */
  update(lat: number, lon: number, w: Weather) {
    const cover = Math.min(Math.max(w.cloud / 100, 0), 1);
    const base = cloudBase(w);
    const stamp = `${Math.round(cover * 20)}|${Math.round(base / 50)}`;
    if (stamp !== this.key) { this.clear(); this.key = stamp; }
    if (cover < 0.05) return;
    const dLat = CELL / 111000;
    const ci = Math.floor(lat / dLat);
    const want = new Set<string>();
    for (let i = ci - REACH; i <= ci + REACH; i++) {
      // Columns are sized for each row's latitude, so the grid stays square-ish.
      const rowLat = (i + 0.5) * dLat;
      const dLon = dLat / Math.max(Math.cos((rowLat * Math.PI) / 180), 0.1);
      const cj = Math.floor(lon / dLon);
      for (let j = cj - REACH; j <= cj + REACH; j++) {
        const k = `${i},${j}`;
        want.add(k);
        if (!this.cells.has(k)) this.cells.set(k, this.fill(i, j, dLat, dLon, cover, base));
      }
    }
    for (const [k, list] of this.cells) if (!want.has(k)) { for (const b of list) this.sprites.remove(b); this.cells.delete(k); }
  }

  private fill(i: number, j: number, dLat: number, dLon: number, cover: number, base: number): Billboard[] {
    const out: Billboard[] = [];
    if (rand(i, j, 0) > cover * 1.1) return out;
    const clouds = 1 + Math.floor(rand(i, j, 1) * (1 + cover * 2.5));
    const tint = cover > 0.85 ? 0.78 : 1;
    for (let c = 0; c < clouds; c++) {
      const W = 450 + rand(i, j, 10 + c) * 800 * (0.6 + cover);
      const lat = (i + 0.15 + 0.7 * rand(i, j, 20 + c)) * dLat;
      const lon = (j + 0.15 + 0.7 * rand(i, j, 30 + c)) * dLon;
      const centre = Cartesian3.fromDegrees(lon, lat, base + W * 0.18);
      const frame = Transforms.eastNorthUpToFixedFrame(centre);
      const puffs = 5 + Math.floor(rand(i, j, 40 + c) * 5);
      for (let p = 0; p < puffs; p++) {
        const r = (k: number) => rand(i * 7 + c, j * 13 + p, k);
        // Wide and flat at the base, smaller puffs piled on top towards the middle.
        const up = r(1) * W * 0.22;
        const spread = W * 0.4 * (1 - up / (W * 0.3));
        const local = new Cartesian3((r(2) - 0.5) * 2 * spread, (r(3) - 0.5) * 2 * spread * 0.7, up);
        const size = W * (0.45 + r(4) * 0.35) * (1 - up / W);
        out.push(this.sprites.add({
          position: Matrix4.multiplyByPoint(frame, local, new Cartesian3()),
          image: this.images[Math.floor(r(5) * this.images.length)],
          width: size, height: size * 0.62, sizeInMeters: true,
          color: new Color(tint * this.light, tint * this.light, tint * this.light * 1.02, 0.92),
          // Remembers its own shade, so the daylight can be changed later.
          id: tint,
        }));
      }
    }
    return out;
  }

  clear() {
    this.sprites.removeAll();
    this.cells.clear();
  }
}
