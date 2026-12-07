// Flyover: the Cesium globe, the start menu, the flight loop, the cameras and the instruments.
import 'cesium/Build/Cesium/Widgets/widgets.css';
import './style.css';
import {
  Axis, Cartesian3, Cartographic, Cesium3DTileset, CesiumWidget, Credit, CustomHeightmapTerrainProvider, EllipsoidTerrainProvider,
  GeographicTilingScheme, ImageryLayer, JulianDate, Matrix3, Matrix4, Model, Ray, Transforms, UrlTemplateImageryProvider,
  createGooglePhotorealistic3DTileset,
} from 'cesium';
import { Env, Plane, R_EARTH, TRAINER, attitude, makePlane, parkOn, step } from './aircraft';
import { DEG, V3, add, clamp, cross, len, norm, qrot, scale, sub } from './math';
import { FLAP_DEG, initInput, makePilot, padPresses, setNotch, takePressed, updatePilot } from './input';
import { heightGrid, isWater, rawAt, rawNow, surface } from './terrain';
import { WEATHER_NAMES, Weather, WeatherMode, deltaT, fetchLive, preset, windAt } from './weather';
import { FEATURED, Found, Runway, bearing, distance, offset, runwayPos, runwaysNear, runwaysNearNow, search } from './places';
import { GLIDE, RunwayLayer } from './runways';
import { CloudLayer } from './clouds';
import { HINGES, hingeMatrix, planeModelUrl } from './model';
import { initTouch, updateTouch } from './touch';
import { crashSound, isMuted, setMuted, unlock, updateSound } from './sound';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const spec = TRAINER;
const DT = 1 / 240;
const KT = 1.943844, FT = 3.28084;

// ---------- Map ----------
const ENV_KEY = (import.meta.env.VITE_GOOGLE_MAPS_KEY as string | undefined) ?? '';
const mapKey = () => localStorage.getItem('flyover.googleKey') || ENV_KEY;
let google = !!mapKey() && localStorage.getItem('flyover.map') !== 'free';

const tiling = new GeographicTilingScheme();
const freeImagery = () => new ImageryLayer(new UrlTemplateImageryProvider({
  url: 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2020_3857/default/GoogleMapsCompatible/{z}/{y}/{x}.jpg',
  maximumLevel: 15,
  credit: new Credit('Sentinel-2 cloudless by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2020)'),
}));
const freeTerrain = () => new CustomHeightmapTerrainProvider({
  width: 65, height: 65, tilingScheme: tiling,
  credit: new Credit('Elevation: Terrarium tiles, AWS Open Data'),
  callback: (x, y, level) => {
    const r = tiling.tileXYToRectangle(x, y, level);
    return heightGrid(r.west / DEG, r.south / DEG, r.east / DEG, r.north / DEG, 65, level);
  },
});

const widget = new CesiumWidget('globe', {
  baseLayer: google ? false : freeImagery(),
  terrainProvider: google ? new EllipsoidTerrainProvider() : freeTerrain(),
  shouldAnimate: false,
});
const scene = widget.scene;
scene.screenSpaceCameraController.enableInputs = false;
scene.globe.depthTestAgainstTerrain = true;
scene.globe.enableLighting = true;
// Phones and tablets: a little less terrain detail, for a steadier frame rate.
const COARSE = matchMedia('(pointer: coarse)').matches;
scene.globe.maximumScreenSpaceError = COARSE ? 2.5 : 1.6;
scene.fog.density = 1.2e-4;
let tileset: Cesium3DTileset | null = null;

function useFreeMap() {
  google = false;
  if (tileset) { scene.primitives.remove(tileset); tileset = null; }
  scene.globe.show = true;
  scene.imageryLayers.removeAll();
  scene.imageryLayers.add(freeImagery());
  scene.terrainProvider = freeTerrain();
}

async function setupMap() {
  const status = $('map-status');
  if (!google) {
    status.textContent = 'Free map: Sentinel-2 satellite pictures over real terrain. Add a Google key below for photorealistic 3D cities.';
    return;
  }
  status.textContent = 'Google photorealistic 3D world.';
  try {
    tileset = await createGooglePhotorealistic3DTileset({ key: mapKey() });
    tileset.maximumScreenSpaceError = COARSE ? 28 : 20;
    scene.primitives.add(tileset);
    scene.globe.show = false;
  } catch (e) {
    useFreeMap();
    status.textContent = `Google did not accept the key (${(e as Error).message ?? e}), so this is the free map. Check that the Map Tiles API is turned on for it.`;
  }
}

// ---------- Plane model ----------
let model: Model | null = null;
void Model.fromGltfAsync({ url: planeModelUrl(), upAxis: Axis.Z, forwardAxis: Axis.X }).then((m) => { model = m; scene.primitives.add(m); m.show = false; });

// ---------- State ----------
type Kind = 'air' | 'approach' | 'runway';
interface Start { kind: Kind; name: string; lat: number; lon: number; heading: number; agl: number; rw?: Runway }
let mode: Kind = 'air';
let start: Start | null = null;
let plane: Plane | null = null;
const pilot = makePilot();
let paused = true;
let flying = false;
let acc = 0;
let tSim = 0;
let last = performance.now();
let weather: Weather = preset('calm');
let wxMode = (localStorage.getItem('flyover.weather') as WeatherMode) || 'live';
let wxAt = { lat: 999, lon: 999, t: 0 };
let timeSetting = localStorage.getItem('flyover.time') || 'live';
let clockBase: JulianDate | null = null;
/** Google mode: the difference between Google's ground and the elevation tiles (sea-level datum, buildings). */
let groundOffset = 0;
let geoid = 0;
let sampleT = 0;
let lastGround = 0;
let wasGround = false;
const runwayLayer = new RunwayLayer(scene);
const cloudLayer = new CloudLayer(scene);
/** The runway the instruments point to, its threshold height, and how a landing on it went. */
let target: Runway | null = null;
let targetAlt = 0;
let navT = 0;
let landedOn: Runway | null = null;
let stoppedShown = true;
let airT = 0;

// ---------- Ground ----------
function groundAtRad(lat: number, lon: number): number {
  const raw = rawNow(lat / DEG, lon / DEG);
  if (raw !== undefined) lastGround = surface(raw);
  return lastGround + groundOffset;
}
function waterAtRad(lat: number, lon: number) {
  const raw = rawNow(lat / DEG, lon / DEG);
  return raw !== undefined && isWater(raw);
}
const env: Env = {
  ground: (n, e) => plane ? groundAtRad(plane.lat + n / R_EARTH, plane.lon + e / (R_EARTH * Math.cos(plane.lat))) : 0,
  water: (n, e) => !!plane && waterAtRad(plane.lat + n / R_EARTH, plane.lon + e / (R_EARTH * Math.cos(plane.lat))),
  wind: [0, 0, 0],
  dT: 0,
};

// ---------- Frames: NED offsets around a point to Earth-fixed coordinates ----------
const tmpM = new Matrix4();
function frameAt(lat: number, lon: number, alt: number) {
  const pos = Cartesian3.fromRadians(lon, lat, alt);
  const m = Transforms.eastNorthUpToFixedFrame(pos, undefined, tmpM);
  const E = new Cartesian3(m[0], m[1], m[2]), N = new Cartesian3(m[4], m[5], m[6]), U = new Cartesian3(m[8], m[9], m[10]);
  const vec = (v: V3) => new Cartesian3(N.x * v[0] + E.x * v[1] - U.x * v[2], N.y * v[0] + E.y * v[1] - U.y * v[2], N.z * v[0] + E.z * v[1] - U.z * v[2]);
  return { pos, vec, at: (v: V3) => Cartesian3.add(pos, vec(v), new Cartesian3()) };
}

// ---------- Cameras ----------
const VIEWS = ['Chase', 'Cockpit', 'Flyby'] as const;
let view = 0;
let look = { yaw: 0, pitch: 0 };
let chaseDist = 20;
let camFwd: V3 = [1, 0, 0];
let flyby: { lat: number; lon: number; alt: number } | null = null;

function lookDir(yaw: number, pitch: number): V3 {
  return [Math.cos(pitch) * Math.cos(yaw), Math.cos(pitch) * Math.sin(yaw), -Math.sin(pitch)];
}
function rotYaw(v: V3, a: number): V3 { const c = Math.cos(a), s = Math.sin(a); return [v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2]]; }

function placeCamera(dt: number) {
  if (!plane) return;
  const f = frameAt(plane.lat, plane.lon, plane.alt);
  if (model) {
    const ax = [qrot(plane.q, [1, 0, 0]), qrot(plane.q, [0, 1, 0]), qrot(plane.q, [0, 0, 1])].map(f.vec);
    const rot = new Matrix3(ax[0].x, ax[1].x, ax[2].x, ax[0].y, ax[1].y, ax[2].y, ax[0].z, ax[1].z, ax[2].z);
    model.modelMatrix = Matrix4.fromRotationTranslation(rot, f.pos, model.modelMatrix);
    model.show = view !== 1;
    poseModel(dt);
  }
  let camOff: V3, dir: V3, up: V3 = [0, 0, -1];
  if (view === 1) {
    camOff = qrot(plane.q, spec.eye);
    dir = qrot(plane.q, lookDir(look.yaw, look.pitch - 6 * DEG));
    up = qrot(plane.q, [0, 0, -1]);
  } else if (view === 2) {
    if (!flyby || distance(flyby.lat / DEG, flyby.lon / DEG, plane.lat / DEG, plane.lon / DEG) > 450) {
      // Stand ahead of the plane, a little to the side, and watch it go by.
      const ahead = add(scale(norm([plane.vel[0], plane.vel[1], 0]), 300), rotYaw([0, 40, 0], Math.atan2(plane.vel[1], plane.vel[0])));
      const lat = plane.lat + ahead[0] / R_EARTH, lon = plane.lon + ahead[1] / (R_EARTH * Math.cos(plane.lat));
      flyby = { lat, lon, alt: Math.max(plane.alt - 10, groundAtRad(lat, lon) + 3) };
    }
    const fb = frameAt(flyby.lat, flyby.lon, flyby.alt);
    const to = Cartesian3.subtract(f.pos, fb.pos, new Cartesian3());
    Cartesian3.normalize(to, to);
    const upE = Cartesian3.normalize(fb.pos, new Cartesian3());
    const right = Cartesian3.normalize(Cartesian3.cross(to, upE, new Cartesian3()), new Cartesian3());
    scene.camera.setView({ destination: fb.pos, orientation: { direction: to, up: Cartesian3.cross(right, to, new Cartesian3()) } });
    return;
  } else {
    const target = qrot(plane.q, [1, 0, 0]);
    const speedDir = len(plane.vel) > 8 ? norm(plane.vel) : target;
    const want = norm(add(scale(target, 0.5), scale(speedDir, 0.5)));
    const k = 1 - Math.exp(-dt * 2.5);
    camFwd = norm(add(scale(camFwd, 1 - k), scale(want, k)));
    const base = norm([camFwd[0], camFwd[1], 0]);
    const tilt = Math.asin(clamp(-camFwd[2], -1, 1)) * 0.7;
    const d = lookDir(Math.atan2(base[1], base[0]) + look.yaw, tilt - look.pitch - 10 * DEG);
    camOff = scale(d, -chaseDist);
    camOff = add(camOff, [0, 0, -1.2]);
    // Never under the ground.
    const gLat = plane.lat + camOff[0] / R_EARTH, gLon = plane.lon + camOff[1] / (R_EARTH * Math.cos(plane.lat));
    const minAlt = groundAtRad(gLat, gLon) + 1.5;
    if (plane.alt - camOff[2] < minAlt) camOff[2] = plane.alt - minAlt;
    dir = norm(sub(add(scale(d, 3), [0, 0, -1.2]), camOff));
  }
  const right = norm(cross(dir, up));
  const upO = cross(right, dir);
  scene.camera.setView({ destination: f.at(camOff), orientation: { direction: Cartesian3.normalize(f.vec(dir), new Cartesian3()), up: Cartesian3.normalize(f.vec(upO), new Cartesian3()) } });
}

// Moving parts: the propeller turns, and the flaps and control surfaces follow the controls.
let propAngle = 0, discAngle = 0;
function poseModel(dt: number) {
  if (!model?.ready || !plane) return;
  const c = pilot.ctl;
  const running = flying && !plane.crashed;
  const rpm = running ? 700 + c.throttle * 1800 + plane.tas * 6 : 0;
  const set = (name: keyof typeof HINGES | 'disc', m: number[] | null, show = true) => {
    const n = model!.getNode(name);
    if (!n) return;
    n.show = show;
    if (m) n.matrix = Matrix4.fromColumnMajorArray(m);
  };
  if (!paused) {
    propAngle += (rpm / 60) * Math.PI * 2 * dt;
    // The blur seen by eye drifts slowly round, so the disc looks alive.
    discAngle += dt * (0.5 + c.throttle * 0.8);
  }
  set('blades', hingeMatrix(HINGES.blades, propAngle), rpm < 300);
  set('disc', hingeMatrix(HINGES.blades, discAngle), rpm >= 300);
  const de = clamp(c.elevator + c.trim, -1, 1) * spec.elevMax;
  const da = clamp(c.aileron, -1, 1) * spec.ailMax;
  set('elevator', hingeMatrix(HINGES.elevator, -de));
  set('rudder', hingeMatrix(HINGES.rudder, -clamp(c.rudder, -1, 1) * spec.rudMax));
  set('ailR', hingeMatrix(HINGES.ailR, -da));
  set('ailL', hingeMatrix(HINGES.ailL, da));
  const fl = plane.flaps * 30 * DEG;
  set('flapR', hingeMatrix(HINGES.flapR, fl));
  set('flapL', hingeMatrix(HINGES.flapL, fl));
}

// Drag to look around; pinch (or scroll) to move the chase camera in and out.
const pointers = new Map<number, { x: number; y: number }>();
let pinch = 0;
const spread = () => { const [a, b] = [...pointers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
widget.canvas.addEventListener('pointerdown', (e) => {
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  widget.canvas.setPointerCapture(e.pointerId);
  if (pointers.size === 2) pinch = spread();
  unlock();
});
widget.canvas.addEventListener('pointermove', (e) => {
  const prev = pointers.get(e.pointerId);
  if (!prev) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 2) {
    const d = spread();
    if (pinch > 0 && d > 0) chaseDist = clamp(chaseDist * (pinch / d), 9, 250);
    pinch = d;
    return;
  }
  look.yaw += (e.clientX - prev.x) * 0.006;
  look.pitch = clamp(look.pitch + (e.clientY - prev.y) * 0.005, -1.2, 1.2);
});
const lift = (e: PointerEvent) => { pointers.delete(e.pointerId); pinch = 0; };
widget.canvas.addEventListener('pointerup', lift);
widget.canvas.addEventListener('pointercancel', lift);
widget.canvas.addEventListener('dblclick', () => { look = { yaw: 0, pitch: 0 }; });
widget.canvas.addEventListener('wheel', (e) => { chaseDist = clamp(chaseDist * Math.exp(e.deltaY * 0.001), 9, 250); e.preventDefault(); }, { passive: false });

// ---------- Instruments ----------
const adi = $<HTMLCanvasElement>('adi');
const ac = adi.getContext('2d')!;
function drawAdi(pitch: number, roll: number, hdg: number, slip: number, nav: { loc: number; gs: number } | null) {
  const W = adi.width, H = adi.height, cx = W / 2, cy = H / 2, ppd = 4; // pixels per degree of pitch
  ac.save();
  ac.clearRect(0, 0, W, H);
  ac.beginPath(); ac.arc(cx, cy, W / 2, 0, Math.PI * 2); ac.clip();
  ac.translate(cx, cy);
  ac.rotate(-roll);
  const py = (pitch / DEG) * ppd;
  ac.fillStyle = '#3d8fd9'; ac.fillRect(-W, -H * 2 + py, W * 2, H * 2);
  ac.fillStyle = '#8a5a2b'; ac.fillRect(-W, py, W * 2, H * 2);
  ac.strokeStyle = '#fff'; ac.lineWidth = 2;
  ac.beginPath(); ac.moveTo(-W, py); ac.lineTo(W, py); ac.stroke();
  ac.fillStyle = '#fff'; ac.font = '12px system-ui'; ac.textAlign = 'right'; ac.textBaseline = 'middle';
  for (let d = -30; d <= 30; d += 5) {
    if (!d) continue;
    const y = py - d * ppd, w = d % 10 ? 12 : 26;
    ac.lineWidth = 1.5;
    ac.beginPath(); ac.moveTo(-w, y); ac.lineTo(w, y); ac.stroke();
    if (!(d % 10)) ac.fillText(String(Math.abs(d)), -w - 4, y);
  }
  ac.restore();
  // Bank scale and pointer.
  ac.save(); ac.translate(cx, cy);
  ac.strokeStyle = '#fff'; ac.lineWidth = 2;
  for (const b of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) {
    const a = (b - 90) * DEG, r1 = W / 2 - 4, r2 = r1 - (b % 30 ? 7 : 13);
    ac.beginPath(); ac.moveTo(Math.cos(a) * r1, Math.sin(a) * r1); ac.lineTo(Math.cos(a) * r2, Math.sin(a) * r2); ac.stroke();
  }
  ac.rotate(-roll);
  ac.fillStyle = '#f0b54a';
  ac.beginPath(); ac.moveTo(0, -W / 2 + 20); ac.lineTo(-7, -W / 2 + 32); ac.lineTo(7, -W / 2 + 32); ac.fill();
  ac.restore();
  // The little plane, fixed in the middle.
  ac.strokeStyle = '#f0b54a'; ac.lineWidth = 4; ac.lineCap = 'round';
  ac.beginPath(); ac.moveTo(cx - 52, cy); ac.lineTo(cx - 18, cy); ac.lineTo(cx - 9, cy + 9); ac.moveTo(cx + 52, cy); ac.lineTo(cx + 18, cy); ac.lineTo(cx + 9, cy + 9); ac.stroke();
  ac.fillStyle = '#f0b54a'; ac.beginPath(); ac.arc(cx, cy, 3.5, 0, Math.PI * 2); ac.fill();
  // Approach needles: the magenta diamonds show where the glide path (right) and the centre line (bottom) are.
  if (nav) {
    ac.fillStyle = 'rgba(0,0,0,0.45)';
    ac.fillRect(W - 30, cy - 46, 16, 92);
    ac.fillRect(cx - 46, H - 56, 92, 16);
    ac.fillStyle = '#fff';
    for (const k of [-2, -1, 1, 2]) {
      ac.beginPath(); ac.arc(W - 22, cy + k * 18, 2.5, 0, Math.PI * 2); ac.fill();
      ac.beginPath(); ac.arc(cx + k * 18, H - 48, 2.5, 0, Math.PI * 2); ac.fill();
    }
    const diamond = (x: number, y: number) => { ac.beginPath(); ac.moveTo(x, y - 7); ac.lineTo(x + 6, y); ac.lineTo(x, y + 7); ac.lineTo(x - 6, y); ac.closePath(); ac.fill(); };
    ac.fillStyle = '#ff4fd8';
    // Half a degree per dot on the glide path, 1.25° per dot on the centre line.
    diamond(W - 22, cy + clamp(nav.gs / 0.5, -2.3, 2.3) * 18);
    diamond(cx + clamp(-nav.loc / 1.25, -2.3, 2.3) * 18, H - 48);
  }
  // Slip ball and heading.
  ac.fillStyle = 'rgba(0,0,0,0.55)'; ac.fillRect(cx - 34, H - 34, 68, 13);
  ac.fillStyle = '#fff'; ac.beginPath(); ac.arc(cx + clamp(slip * 160, -28, 28), H - 27.5, 5.5, 0, Math.PI * 2); ac.fill();
  ac.fillStyle = 'rgba(0,0,0,0.55)'; ac.fillRect(cx - 26, 6, 52, 22);
  ac.fillStyle = '#fff'; ac.font = 'bold 15px system-ui'; ac.textAlign = 'center';
  ac.fillText(String(Math.round(((hdg / DEG) % 360 + 360) % 360) || 360).padStart(3, '0') + '°', cx, 18);
}

let toastT = 0;
function toast(msg: string, seconds = 2.5) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  toastT = seconds;
}

function compass(deg: number) { return ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round((((deg % 360) + 360) % 360) / 45) % 8]; }
function wxText() {
  const w = weather;
  const wind = w.speed < 0.5 ? 'calm' : `${compass(w.from)} ${Math.round(w.speed * KT)} kt${w.gust > w.speed + 2 ? `, gusts ${Math.round(w.gust * KT)}` : ''}`;
  return `${w.live ? 'Live: ' : ''}${w.text} · ${Math.round(w.temp)}°C · wind ${wind}`;
}

function updateHud() {
  if (!plane) return;
  const [hdg, pitch, roll] = attitude(plane);
  drawAdi(pitch, roll, hdg, -plane.beta, approachNeedles(hdg));
  const groundHere = groundAtRad(plane.lat, plane.lon);
  const agl = plane.alt - groundHere - spec.gear[1].at[2];
  $('h-ias').textContent = String(Math.round(plane.ias * KT));
  $('h-gs').textContent = `GS ${Math.round(Math.hypot(plane.vel[0], plane.vel[1]) * KT)}`;
  $('h-alt').textContent = String(Math.round(((plane.alt - geoid) * FT) / 10) * 10);
  const vs = -plane.vel[2] * FT * 60;
  $('h-vs').textContent = `${vs >= 0 ? '▲' : '▼'} ${Math.abs(Math.round(vs / 10) * 10)} fpm`;
  $('h-agl').textContent = agl < 760 ? `${Math.max(0, Math.round(agl * FT))} ft above ground` : '';
  $('h-thr').style.width = `${pilot.ctl.throttle * 100}%`;
  $('h-trim').style.left = `calc(${50 + pilot.ctl.trim * 80}% - 4px)`;
  $('h-flaps').textContent = `FLAPS ${FLAP_DEG[pilot.notch]}`;
  $('h-flaps').classList.toggle('on', pilot.notch > 0);
  $('h-brake').classList.toggle('on', pilot.ctl.brake > 0);
  let warn = '';
  if (plane.crashed) warn = '';
  else if (plane.tailStrike) warn = 'TAIL STRIKE';
  else if (plane.stall) warn = 'STALL';
  else if (plane.ias > spec.vne) warn = 'OVERSPEED';
  else if (!plane.onGround && agl < 150 && -plane.vel[2] > 2 && agl / -plane.vel[2] < 6 && pilot.notch < 2) warn = 'PULL UP';
  $('warn').textContent = warn;
  $('h-wx').textContent = wxText() + (pilot.pad ? ` · 🎮 ${pilot.pad}` : '');
  const navEl = $('h-nav');
  if (target && !plane.onGround) {
    const lat = plane.lat / DEG, lon = plane.lon / DEG;
    const d = distance(lat, lon, target.thrLat, target.thrLon);
    const brg = bearing(lat, lon, target.thrLat, target.thrLon);
    navEl.hidden = false;
    // The arrow glyph points right, so turn it back a quarter.
    $('h-nav-arrow').style.transform = `rotate(${brg - hdg / DEG - 90}deg)`;
    $('h-nav-text').textContent = `${shortName(target.airport)} ${target.ident} · ${(d / 1852).toFixed(d < 18520 ? 1 : 0)} nm`;
  } else navEl.hidden = true;
}

const shortName = (n: string) => n.replace(/International/g, 'Intl').replace(/ Airport$| Airfield$| Aerodrome$/, '');
const angleDiff = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

/** Picks the runway to guide to: close, and lined up with where the plane is heading. Sticks with it unless another is much better. */
function updateTarget(dt: number) {
  if (!plane || (navT -= dt) > 0) return;
  navT = 1;
  const lat = plane.lat / DEG, lon = plane.lon / DEG, hdg = attitude(plane)[0] / DEG;
  const score = (r: Runway) => {
    const d = distance(lat, lon, r.thrLat, r.thrLon);
    return d * (1 + 1.5 * (1 - Math.cos(angleDiff(hdg, r.heading) * DEG))) * (1 + 0.5 * (1 - Math.cos(angleDiff(hdg, bearing(lat, lon, r.thrLat, r.thrLon)) * DEG)));
  };
  const near = runwaysNearNow(lat, lon, 45000);
  let best: Runway | null = null;
  for (const r of near) if (!best || score(r) < score(best)) best = r;
  const keep = target && near.some((r) => r.key === target!.key && r.ident === target!.ident);
  if (!best) { target = null; return; }
  if (!keep || score(best) < 0.6 * score(target!)) setTarget(best);
}

function setTarget(r: Runway) {
  if (target && target.key === r.key && target.ident === r.ident) return;
  target = r;
  const raw = rawNow(r.thrLat, r.thrLon);
  targetAlt = (raw === undefined ? lastGround : surface(raw)) + groundOffset;
  void rawAt(r.thrLat, r.thrLon).then((h) => { if (target === r) targetAlt = surface(h) + groundOffset; });
}

/** Glide path and centre-line errors in degrees, when lined up on final for the target runway. */
function approachNeedles(hdg: number): { loc: number; gs: number } | null {
  if (!plane || !target || plane.onGround) return null;
  const at = runwayPos(target, plane.lat / DEG, plane.lon / DEG);
  const dist = -at.s;
  if (dist < 0 || dist > 18000 || angleDiff(hdg / DEG, target.heading) > 70) return null;
  const loc = Math.atan2(at.t, dist) / DEG;
  if (Math.abs(loc) > 12) return null;
  // The glide path aims at the touchdown zone, 300 m past the threshold.
  const gs = Math.atan2(plane.alt - targetAlt, dist + Math.min(300, target.length * 0.2)) / DEG - GLIDE;
  return { loc, gs };
}

/** How good was that landing? Judged on the sink rate, the centre line, and where on the runway. */
function judgeTouchdown(fpm: number) {
  if (!plane) return;
  const lat = plane.lat / DEG, lon = plane.lon / DEG;
  const trk = Math.atan2(plane.vel[1], plane.vel[0]) / DEG;
  let on: Runway | null = null, at = { s: 0, t: 0 };
  for (const r of runwaysNearNow(lat, lon, 6000)) {
    const p = runwayPos(r, lat, lon);
    if (p.s >= -5 && p.s <= r.length && Math.abs(p.t) <= r.width / 2 + 3 && angleDiff(trk, r.heading) < 60) { on = r; at = p; break; }
  }
  landedOn = on;
  stoppedShown = false;
  if (!on) { toast(`Touchdown at ${fpm} ft/min, but not on a runway!`, 4); return; }
  const pts = (fpm < 120 ? 40 : fpm < 250 ? 32 : fpm < 450 ? 20 : 8)
    + (Math.abs(at.t) < 2 ? 30 : Math.abs(at.t) < 5 ? 22 : Math.abs(at.t) < 10 ? 12 : 4)
    + (at.s > 120 && at.s < 500 ? 30 : at.s < 800 ? 18 : 8);
  const stars = '★'.repeat(pts >= 90 ? 3 : pts >= 65 ? 2 : 1).padEnd(3, '☆');
  const side = Math.abs(at.t) < 1 ? 'on the centre line' : `${Math.abs(at.t).toFixed(0)} m ${at.t > 0 ? 'right' : 'left'} of centre`;
  toast(`${stars}  Runway ${on.ident}: ${fpm} ft/min, ${side}, ${Math.round(at.s)} m in. Score ${pts}/100`, 6);
}

// ---------- Weather and time ----------
async function refreshWeather(force = false) {
  if (!plane) return;
  const lat = plane.lat / DEG, lon = plane.lon / DEG;
  if (wxMode !== 'live') { weather = preset(wxMode, lastGround); return; }
  if (!force && distance(lat, lon, wxAt.lat, wxAt.lon) < 40000 && performance.now() - wxAt.t < 600000) return;
  wxAt = { lat, lon, t: performance.now() };
  const w = await fetchLive(lat, lon);
  if (w) weather = w;
  else if (!weather.live) weather = { ...preset('calm'), text: 'Weather not available' };
}

function setClock(lonDeg: number) {
  if (timeSetting === 'live') { clockBase = null; return; }
  const now = new Date();
  const utcH = parseFloat(timeSetting) - lonDeg / 15;
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) + utcH * 3600000);
  clockBase = JulianDate.fromDate(d);
}

// ---------- Starting a flight ----------
function loading(text: string | null) {
  $('loading').hidden = text === null;
  if (text) $('loading-text').textContent = text;
}

async function sceneryLoaded(maxMs: number) {
  const t0 = performance.now();
  await new Promise((r) => setTimeout(r, 300));
  while (performance.now() - t0 < maxMs) {
    if (scene.globe.tilesLoaded && (!tileset || tileset.tilesLoaded)) return;
    await new Promise((r) => setTimeout(r, 200));
  }
}

async function begin(s: Start) {
  unlock();
  start = s;
  flying = false;
  paused = true;
  $('menu').hidden = true;
  $('crash').hidden = true;
  loading(`Flying to ${s.name.split(',')[0]}…`);
  const lat = s.lat * DEG, lon = s.lon * DEG;
  const raw = await rawAt(s.lat, s.lon);
  lastGround = surface(raw);
  groundOffset = 0; geoid = 0;
  if (google && tileset) {
    try {
      const [c] = await scene.sampleHeightMostDetailed([Cartographic.fromDegrees(s.lon, s.lat)], model ? [model] : []);
      if (c && c.height !== undefined && Math.abs(c.height - lastGround) < 150) { groundOffset = c.height - lastGround; geoid = groundOffset; }
    } catch { /* keep the elevation tiles alone */ }
  }
  const g = lastGround + groundOffset;
  pilot.ctl.trim = 0; pilot.ctl.brake = 0; pilot.ctl.elevator = 0; pilot.ctl.aileron = 0; pilot.ctl.rudder = 0;
  if (s.kind === 'runway') {
    plane = makePlane(lat, lon, g, s.heading * DEG, 0);
    parkOn(plane, spec, g);
    pilot.ctl.throttle = 0; setNotch(pilot, 1);
  } else if (s.kind === 'approach') {
    const dist = 4000;
    const b = offset(s.lat, s.lon, s.heading + 180, dist);
    plane = makePlane(b.lat * DEG, b.lon * DEG, g + dist * Math.tan(3 * DEG) + 15, s.heading * DEG, 34, -1 * DEG);
    plane.vel[2] = 34 * Math.tan(3 * DEG);
    pilot.ctl.throttle = 0.32; pilot.ctl.trim = 0.12; setNotch(pilot, 2);
    plane.flaps = pilot.ctl.flaps = 2 / 3;
  } else {
    plane = makePlane(lat, lon, g + s.agl, s.heading * DEG, 52);
    pilot.ctl.throttle = 0.7; pilot.ctl.trim = 0.05; setNotch(pilot, 0);
  }
  camFwd = qrot(plane.q, [1, 0, 0]);
  look = { yaw: 0, pitch: 0 };
  flyby = null;
  acc = 0; airT = 0;
  wasGround = plane.onGround;
  landedOn = null; stoppedShown = true;
  target = null; navT = 0;
  if (s.rw) setTarget(s.rw);
  runwayLayer.clear();
  runwayLayer.enabled = !google;
  cloudLayer.clear();
  setClock(s.lon);
  $('h-place').textContent = s.name;
  await Promise.race([refreshWeather(true), new Promise((r) => setTimeout(r, 4000))]);
  placeCamera(1);
  loading('Loading scenery…');
  await sceneryLoaded(google ? 12000 : 7000);
  loading(null);
  $('hud').hidden = false;
  $('m-resume').hidden = false;
  flying = true;
  paused = false;
  last = performance.now();
  toast(s.kind === 'runway' ? 'Full throttle (R or 0), lift the nose at 55 kt' : s.kind === 'approach' ? 'Aim for the start of the runway; flare just above it' : 'You have control');
}

function crashed(why: string) {
  crashSound();
  $('crash-why').textContent = why;
  $('crash').hidden = false;
}

// ---------- Menu ----------
function pause(on: boolean) {
  if (!flying) return;
  paused = on;
  $('menu').hidden = !on;
  last = performance.now();
}

const modeBtns = [...document.querySelectorAll<HTMLButtonElement>('#mode button')];
modeBtns.forEach((b) => b.addEventListener('click', () => {
  mode = b.dataset.mode as Kind;
  modeBtns.forEach((x) => x.classList.toggle('on', x === b));
  $('results').innerHTML = '';
}));

function listMsg(text: string) {
  $('results').innerHTML = '';
  const d = document.createElement('div');
  d.className = 'msg';
  d.textContent = text;
  $('results').append(d);
}
function listButton(title: string, sub: string, go: () => void) {
  const b = document.createElement('button');
  b.innerHTML = '<span></span><small></small>';
  b.querySelector('span')!.textContent = title;
  b.querySelector('small')!.textContent = sub;
  b.addEventListener('click', go);
  return b;
}

async function choose(name: string, lat: number, lon: number, heading = 0, agl = 450) {
  if (mode === 'air') { void begin({ kind: 'air', name, lat, lon, heading, agl }); return; }
  listMsg(`Looking for runways near ${name.split(',')[0]}…`);
  let rws: Runway[];
  try { rws = await runwaysNear(lat, lon); } catch (e) { listMsg((e as Error).message); return; }
  if (!rws.length) { listMsg('No paved runways within 40 km of there. Try another place, or start in the air.'); return; }
  $('results').innerHTML = '';
  for (const r of rws.slice(0, 10)) {
    $('results').append(listButton(`${r.airport} · Runway ${r.ident}`, `${Math.round(r.length)} m long, heading ${Math.round(r.heading)}°, ${(distance(lat, lon, r.lat, r.lon) / 1000).toFixed(0)} km away`,
      () => void begin({ kind: mode, name: `${r.airport}, runway ${r.ident}`, lat: r.lat, lon: r.lon, heading: r.heading, agl: 0, rw: r })));
  }
}

for (const p of FEATURED) $('featured').append(listButton(p.name, p.note ?? '', () => void choose(p.name, p.lat, p.lon, p.heading, p.agl)));

async function doSearch() {
  const q = $<HTMLInputElement>('q').value.trim();
  if (!q) return;
  listMsg('Searching…');
  let found: Found[];
  try { found = await search(q); } catch (e) { listMsg((e as Error).message); return; }
  if (!found.length) { listMsg('Nothing found by that name.'); return; }
  $('results').innerHTML = '';
  for (const f of found) $('results').append(listButton(f.name.split(',').slice(0, 2).join(','), f.name, () => void choose(f.name.split(',')[0], f.lat, f.lon)));
}
$('b-search').addEventListener('click', () => void doSearch());
$('q').addEventListener('keydown', (e) => { if (e.key === 'Enter') void doSearch(); });
$('b-here').addEventListener('click', () => {
  listMsg('Finding where you are…');
  navigator.geolocation.getCurrentPosition(
    (p) => { $('results').innerHTML = ''; void choose('Near you', p.coords.latitude, p.coords.longitude); },
    () => listMsg('Your browser did not share your location. Search for your town instead.'),
  );
});

const wxSel = $<HTMLSelectElement>('s-weather');
for (const [k, v] of Object.entries(WEATHER_NAMES)) wxSel.add(new Option(v, k));
wxSel.value = wxMode;
wxSel.addEventListener('change', () => { wxMode = wxSel.value as WeatherMode; localStorage.setItem('flyover.weather', wxMode); void refreshWeather(true); });
const timeSel = $<HTMLSelectElement>('s-time');
timeSel.value = timeSetting;
timeSel.addEventListener('change', () => { timeSetting = timeSel.value; localStorage.setItem('flyover.time', timeSetting); if (plane) setClock(plane.lon / DEG); });
const trimBox = $<HTMLInputElement>('s-trim'), invBox = $<HTMLInputElement>('s-invert');
trimBox.checked = pilot.autoTrim = localStorage.getItem('flyover.autotrim') !== '0';
invBox.checked = pilot.invert = localStorage.getItem('flyover.invert') === '1';
trimBox.addEventListener('change', () => { pilot.autoTrim = trimBox.checked; localStorage.setItem('flyover.autotrim', trimBox.checked ? '1' : '0'); });
invBox.addEventListener('change', () => { pilot.invert = invBox.checked; localStorage.setItem('flyover.invert', invBox.checked ? '1' : '0'); });

$('b-key').addEventListener('click', () => {
  const k = $<HTMLInputElement>('s-key').value.trim();
  if (!k) return;
  localStorage.setItem('flyover.googleKey', k);
  localStorage.removeItem('flyover.map');
  location.reload();
});
$('b-nokey').addEventListener('click', () => { localStorage.setItem('flyover.map', 'free'); location.reload(); });

$('b-resume').addEventListener('click', () => pause(false));
$('b-restart').addEventListener('click', () => { if (start) void begin(start); });
$('b-again').addEventListener('click', () => { if (start) void begin(start); });
$('b-elsewhere').addEventListener('click', () => { $('crash').hidden = true; flying = false; $('hud').hidden = true; $('m-resume').hidden = true; $('menu').hidden = false; });
$('b-pause').addEventListener('click', () => pause(true));
$('b-cam').addEventListener('click', () => cycleView());
const soundBtn = $('b-sound');
const showSound = () => { soundBtn.textContent = isMuted() ? '🔇' : '🔊'; };
soundBtn.addEventListener('click', () => { setMuted(!isMuted()); showSound(); });
showSound();

function cycleView() {
  view = (view + 1) % VIEWS.length;
  look = { yaw: 0, pitch: 0 };
  flyby = null;
  toast(`${VIEWS[view]} view`);
}

// ---------- The loop ----------
function handleKeys() {
  for (const k of [...takePressed(), ...padPresses()]) {
    unlock();
    if (k === 'Escape' || k === 'KeyP' || k === 'Pad9') { if (flying && plane && !plane.crashed) pause(!paused); continue; }
    if (paused || !plane) continue;
    if (k === 'KeyC' || k === 'Pad3') cycleView();
    else if (k === 'KeyX' || k === 'Pad0') { setNotch(pilot, pilot.notch + 1); toast(`Flaps ${FLAP_DEG[pilot.notch]}`); }
    else if (k === 'KeyZ' || k === 'Pad1') { setNotch(pilot, pilot.notch - 1); toast(`Flaps ${FLAP_DEG[pilot.notch]}`); }
    else if (/^Digit\d$/.test(k)) pilot.ctl.throttle = k === 'Digit0' ? 1 : +k[5] / 10;
    else if (k === 'Backquote') pilot.ctl.throttle = 0;
  }
}

scene.preUpdate.addEventListener(() => {
  const now = performance.now();
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  handleKeys();
  if (toastT > 0 && (toastT -= dt) <= 0) $('toast').classList.remove('show');
  widget.clock.currentTime = clockBase ? JulianDate.addSeconds(clockBase, tSim, new JulianDate()) : JulianDate.now();
  if (!plane) return;

  if (flying && !paused && !plane.crashed) {
    updatePilot(pilot, dt, plane.w[1], plane.onGround);
    const agl = plane.alt - groundAtRad(plane.lat, plane.lon);
    env.wind = windAt(weather, agl, tSim);
    env.dT = deltaT(weather);
    acc += dt;
    while (acc >= DT && !plane.crashed) { step(plane, spec, pilot.ctl, env, DT); acc -= DT; tSim += DT; }
    if (plane.crashed) crashed(plane.crashed);
    else {
      // Touchdowns: how firm was it?
      if (plane.onGround && !wasGround && airT > 3) judgeTouchdown(Math.round(Math.max(0, plane.vel[2] * FT * 60) / 10) * 10);
      if (!stoppedShown && plane.onGround && len(plane.vel) < 0.5) {
        stoppedShown = true;
        if (landedOn) toast(`Stopped on runway ${landedOn.ident}. Welcome to ${shortName(landedOn.airport)}!`, 4);
      }
      airT = plane.onGround ? 0 : airT + dt;
      wasGround = plane.onGround;
      if (google) googleGround(dt);
      void refreshWeather();
      updateTarget(dt);
    }
  }
  {
    const lat = plane.lat / DEG, lon = plane.lon / DEG;
    runwayLayer.update(lat, lon);
    const sun = sunElevation(lat, lon, widget.clock.currentTime);
    runwayLayer.updateLights(lat, lon, plane.alt, sun < 4);
    cloudLayer.setLight(clamp((sun + 6) / 14, 0.15, 1));
    cloudLayer.update(lat, lon, weather);
  }
  if (plane.crashed) look.yaw += dt * 0.15;
  placeCamera(dt);
  updateHud();
  updateSound(flying && !paused && !plane.crashed, pilot.ctl.throttle, plane.tas, plane.stall);
  updateTouch(pilot);
});

/** The sun's height above the horizon, in degrees (a simple formula; good to a degree or two). */
function sunElevation(lat: number, lon: number, t: JulianDate) {
  const d = JulianDate.toDate(t);
  const day = (d.getTime() - Date.UTC(d.getUTCFullYear(), 0, 0)) / 86400000;
  const decl = -23.44 * Math.cos((2 * Math.PI * (day + 10)) / 365);
  const hour = d.getUTCHours() + d.getUTCMinutes() / 60 + lon / 15;
  const ha = (hour - 12) * 15;
  const s = Math.sin(lat * DEG) * Math.sin(decl * DEG) + Math.cos(lat * DEG) * Math.cos(decl * DEG) * Math.cos(ha * DEG);
  return Math.asin(clamp(s, -1, 1)) / DEG;
}

/** Google mode: find the real ground (and buildings) under and ahead of the plane by casting rays into the 3D world. */
// Ray picking is in Cesium but not in its published types.
type RayHit = { position?: Cartesian3 } | undefined;
const pickRay = (ray: Ray, exclude: object[]) => (scene as unknown as { pickFromRay(r: Ray, x: object[]): RayHit }).pickFromRay(ray, exclude);

function googleGround(dt: number) {
  if (!plane || (sampleT -= dt) > 0) return;
  sampleT = 0.1;
  const f = frameAt(plane.lat, plane.lon, plane.alt);
  const exclude = model ? [model] : [];
  const downHit = pickRay(new Ray(f.pos, Cartesian3.normalize(f.vec([0, 0, 1]), new Cartesian3())), exclude);
  if (downHit?.position) {
    const h = Cartographic.fromCartesian(downHit.position).height;
    const raw = rawNow(plane.lat / DEG, plane.lon / DEG);
    if (raw !== undefined && h < plane.alt) groundOffset = h - surface(raw);
  }
  const v = len(plane.vel);
  if (v > 15 && !plane.onGround) {
    const hit = pickRay(new Ray(f.pos, Cartesian3.normalize(f.vec(plane.vel), new Cartesian3())), exclude);
    if (hit?.position && Cartesian3.distance(hit.position, f.pos) < v * 0.12 + 4) {
      plane.crashed = 'Flew into something solid';
      plane.vel = [0, 0, 0];
      crashed(plane.crashed);
    }
  }
}

// ---------- Go ----------
// While developing, tests can drive frames by hand (a hidden browser tab gets no animation frames).
if (import.meta.env.DEV) (window as unknown as { flyover: object }).flyover = { widget, frames: (n: number) => { for (let i = 0; i < n; i++) { last -= 1000 / 30; widget.render(); } } };
initInput();
initTouch($('hud'), {
  flapsUp: () => { setNotch(pilot, pilot.notch - 1); toast(`Flaps ${FLAP_DEG[pilot.notch]}`); },
  flapsDown: () => { setNotch(pilot, pilot.notch + 1); toast(`Flaps ${FLAP_DEG[pilot.notch]}`); },
  unlock,
});
// Full screen (and sideways, where the phone allows it).
const fsBtn = $('b-full');
if (!document.fullscreenEnabled) fsBtn.hidden = true;
fsBtn.addEventListener('click', async () => {
  if (document.fullscreenElement) { await document.exitFullscreen(); return; }
  try {
    await document.documentElement.requestFullscreen();
    await (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape');
  } catch { /* not every browser allows it */ }
});
addEventListener('pointerdown', () => unlock(), { once: true });
void setupMap();
// A pleasant view of the globe behind the menu.
scene.camera.setView({ destination: Cartesian3.fromDegrees(-100, 30, 16000000) });
