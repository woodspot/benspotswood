// Runways drawn on the free map (its satellite pictures are too blurry to land by): asphalt with
// threshold bars, numbers, centre line, aiming points and edge lines, all draped on the terrain.
// Every runway end gets PAPI approach lights (two white and two red means on the glide path),
// and at night the edges and thresholds light up.
import {
  Cartesian3, ClassificationType, Color, ColorGeometryInstanceAttribute, GeometryInstance, GroundPrimitive, NearFarScalar,
  PerInstanceColorAppearance, PointPrimitive, PointPrimitiveCollection, PolygonGeometry, PolygonHierarchy, Scene,
} from 'cesium';
import { Runway, distance, runwayPoint, runwayPos, runwaysNearNow } from './places';
import { rawAt, surface } from './terrain';

const ASPHALT = Color.fromBytes(52, 54, 58);
const PAINT = Color.fromBytes(236, 236, 230);
const DRAW_R = 22000, DROP_R = 32000;
/** PAPI light settings, from the light nearest the runway outwards (degrees). */
const PAPI_ANGLES = [2.5, 2.83, 3.17, 3.5];
export const GLIDE = 3;

type Quad = [number, number][];
const rect = (s0: number, s1: number, t0: number, t1: number): Quad => [[s0, t0], [s1, t0], [s1, t1], [s0, t1]];

// Seven-segment digits for runway numbers: cell u (across, 0..1) and v (along, 0..1), stroke k.
const SEGS: Record<string, string> = {
  '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg',
  L: 'def', C: 'adef', R: 'abefgr',
};
function glyph(ch: string, s0: number, t0: number, w: number, h: number): Quad[] {
  const k = h / 9;
  const seg: Record<string, Quad> = {
    a: rect(s0 + h - k, s0 + h, t0, t0 + w), d: rect(s0, s0 + k, t0, t0 + w), g: rect(s0 + h / 2 - k / 2, s0 + h / 2 + k / 2, t0, t0 + w),
    f: rect(s0 + h / 2, s0 + h, t0, t0 + k), e: rect(s0, s0 + h / 2, t0, t0 + k),
    b: rect(s0 + h / 2, s0 + h, t0 + w - k, t0 + w), c: rect(s0, s0 + h / 2, t0 + w - k, t0 + w),
    // The leg of an R.
    r: [[s0 + h / 2, t0 + w * 0.35], [s0 + h / 2, t0 + w * 0.35 + k * 1.3], [s0, t0 + w], [s0, t0 + w - k * 1.3]],
  };
  return [...(SEGS[ch] ?? '')].map((c) => seg[c]);
}

/** Paint for one end of a runway, in that end's runway coordinates. */
function endMarkings(rw: Runway): Quad[] {
  const W = rw.width, L = rw.length, q: Quad[] = [];
  // Threshold bars.
  const n = Math.max(2, Math.round(W / 7.5));
  for (let i = 0; i < n && 2.7 + i * 3.6 + 0.9 < W / 2 - 1.5; i++)
    for (const sgn of [-1, 1]) q.push(rect(6, 36, sgn * (2.7 + i * 3.6) - 0.9, sgn * (2.7 + i * 3.6) + 0.9));
  // Number, and the L / C / R letter beyond it, readable from the approach.
  const m = /^(\d+)([LCR]?)$/.exec(rw.ident.replace(/^0(?=\d)/, '').toUpperCase());
  if (m) {
    const h = Math.min(18, W * 0.55), w = h * 0.5, gap = w * 0.35;
    const digits = [...m[1]];
    const total = digits.length * w + (digits.length - 1) * gap;
    digits.forEach((d, i) => q.push(...glyph(d, 46, -total / 2 + i * (w + gap), w, h)));
    if (m[2]) q.push(...glyph(m[2], 46 + h + 6, -w / 2, w, h));
  }
  // Aiming point blocks.
  if (L > 1200) for (const sgn of [-1, 1]) q.push(rect(300, 345, sgn * W * 0.15, sgn * (W * 0.15 + Math.min(9, W * 0.15))));
  return q;
}

interface Drawn { prims: GroundPrimitive[]; points: PointPrimitive[]; papi: { rw: Runway; lights: PointPrimitive[]; alt: number; s: number; t: number }[]; edge: PointPrimitive[] }

export class RunwayLayer {
  private drawn = new Map<string, Drawn>();
  private pending = new Set<string>();
  private points: PointPrimitiveCollection;
  private lastAt = { lat: 999, lon: 999 };
  /** Bumped by clear(), so drawings still loading from before are thrown away. */
  private gen = 0;
  enabled = true;

  constructor(private scene: Scene) {
    this.points = scene.primitives.add(new PointPrimitiveCollection());
  }

  /** Draws runways near the plane and drops far ones. lat, lon in degrees. */
  update(lat: number, lon: number) {
    if (!this.enabled) return;
    if (distance(lat, lon, this.lastAt.lat, this.lastAt.lon) < 1500) return;
    const near = runwaysNearNow(lat, lon, DRAW_R);
    if (!near.length && !this.drawn.size) return;
    this.lastAt = { lat, lon };
    const byKey = new Map<string, Runway[]>();
    for (const r of near) byKey.set(r.key, [...(byKey.get(r.key) ?? []), r]);
    for (const [key, ends] of byKey) if (!this.drawn.has(key) && !this.pending.has(key)) void this.draw(key, ends);
    for (const [key, d] of this.drawn) {
      const r = d.papi[0]?.rw;
      if (r && distance(lat, lon, r.thrLat, r.thrLon) > DROP_R) this.remove(key);
    }
  }

  clear() {
    for (const key of [...this.drawn.keys()]) this.remove(key);
    this.gen++;
    this.lastAt = { lat: 999, lon: 999 };
  }

  private remove(key: string) {
    const d = this.drawn.get(key)!;
    for (const p of d.prims) this.scene.groundPrimitives.remove(p);
    for (const p of [...d.points, ...d.edge, ...d.papi.flatMap((x) => x.lights)]) this.points.remove(p);
    this.drawn.delete(key);
  }

  private async draw(key: string, ends: Runway[]) {
    this.pending.add(key);
    const gen = this.gen;
    try {
      const a = ends[0];
      const poly = (rw: Runway, quads: Quad[], color: Color) => quads.map((qd) => new GeometryInstance({
        geometry: new PolygonGeometry({ polygonHierarchy: new PolygonHierarchy(qd.map(([s, t]) => { const p = runwayPoint(rw, s, t); return Cartesian3.fromDegrees(p.lon, p.lat); })) }),
        attributes: { color: ColorGeometryInstanceAttribute.fromColor(color) },
      }));
      const W = a.width, L = a.length;
      const paint: GeometryInstance[] = [];
      // Edge lines and the dashed centre line belong to the whole runway.
      for (const sgn of [-1, 1]) paint.push(...poly(a, [rect(0, L, sgn * (W / 2 - 1.8), sgn * (W / 2 - 0.9))], PAINT));
      const dashes: Quad[] = [];
      for (let s = 100; s + 36 < L - 100; s += 60) dashes.push(rect(s, s + 36, -0.45, 0.45));
      paint.push(...poly(a, dashes, PAINT));
      for (const rw of ends) paint.push(...poly(rw, endMarkings(rw), PAINT));
      const mk = (instances: GeometryInstance[]) => this.scene.groundPrimitives.add(new GroundPrimitive({
        geometryInstances: instances, classificationType: ClassificationType.TERRAIN,
        appearance: new PerInstanceColorAppearance({ flat: true, translucent: false }),
      }));
      const prims = [mk(poly(a, [rect(-3, L + 3, -W / 2, W / 2)], ASPHALT)), mk(paint)];

      // Lights stand on the ground, so find its height at each end.
      const d: Drawn = { prims, points: [], papi: [], edge: [] };
      for (const rw of ends) {
        const alt = surface(await rawAt(rw.thrLat, rw.thrLon)) + 1.5;
        const add = (s: number, t: number, color: Color, size: number, h = alt) => {
          const p = runwayPoint(rw, s, t);
          return this.points.add({
            position: Cartesian3.fromDegrees(p.lon, p.lat, h), color, pixelSize: size, show: false,
            scaleByDistance: new NearFarScalar(200, 1.6, 9000, 0.5), disableDepthTestDistance: Number.POSITIVE_INFINITY,
          });
        };
        const s = Math.min(300, rw.length * 0.2), t0 = -(rw.width / 2 + 15);
        d.papi.push({ rw, alt, s, t: t0, lights: PAPI_ANGLES.map((_, i) => add(s, t0 - i * 9, Color.WHITE, 6)) });
        // Green threshold lights across this end; edge lights along the first half from it.
        for (let t = -rw.width / 2; t <= rw.width / 2 + 0.1; t += 4) d.edge.push(add(-2, t, Color.fromBytes(60, 255, 110), 4));
        for (let x = 0; x <= rw.length / 2; x += 60) for (const sgn of [-1, 1]) d.edge.push(add(x, sgn * (rw.width / 2 + 1.5), Color.fromBytes(255, 240, 200), 3.5));
      }
      this.drawn.set(key, d);
      if (gen !== this.gen) this.remove(key);
    } catch {
      // A runway that fails to draw is simply left out.
    } finally {
      this.pending.delete(key);
    }
  }

  /**
   * Sets the PAPI lights for where the plane is (degrees, metres) and turns runway lights on at night.
   * Each light shows white when the plane is above its angle, red when below.
   */
  updateLights(lat: number, lon: number, alt: number, night: boolean) {
    for (const d of this.drawn.values()) {
      for (const e of d.edge) e.show = night;
      for (const p of d.papi) {
        const at = runwayPos(p.rw, lat, lon);
        const dist = Math.hypot(at.s - p.s, at.t - p.t);
        // Only seen from in front of the lights, and within about 10 km.
        // Like real PAPIs, they only shine back along the approach (about 15° either side).
        const show = at.s < p.s - 50 && dist < 10000 && Math.abs(at.t - p.t) < (p.s - at.s) * 0.27 + 150;
        const angle = (Math.atan2(alt - p.alt, Math.max(dist, 1)) * 180) / Math.PI;
        p.lights.forEach((l, i) => { l.show = show; l.color = angle > PAPI_ANGLES[i] ? Color.WHITE : Color.RED; });
      }
    }
  }
}
