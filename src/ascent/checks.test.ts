// What the designer flags as missing, US units, and the advice after a failed launch.
import { describe, expect, it } from 'vitest';
import { PartId } from './data';
import { checkDesign, fixIndex } from './checks';
import { EXAMPLES } from './designs';
import { DesignPart, runToEnd } from './physics';
import { beginLaunch, designInfo, endLaunch, improveDesign, newSandbox, orderRocket } from './sim';
import { loc, setUnits } from './units';

const P = (p: PartId, n = 1): DesignPart => ({ p, n });
const bad = (parts: DesignPart[], earth = true) => checkDesign(parts, earth).filter((x) => x.level === 'bad');

describe('designer checks', () => {
  it('every example design is complete', () => {
    for (const e of EXAMPLES) expect(bad(e.parts, !e.moon && !e.mars && !e.ceres).map((x) => `${e.name}: ${x.text}`)).toEqual([]);
  });

  it('an engine with no tank of its fuel is flagged, and the fix goes in the same stage', () => {
    const parts = [P('probe'), P('kero_m'), P('swift'), P('decoupler'), P('kero_l', 3), P('heron')];
    const b = bad(parts);
    const eng = b.find((x) => x.at === 5);
    expect(eng?.text).toContain('Hydrolox tank');
    const tank = b.find((x) => x.at === 4);
    expect(tank?.text).toContain('Kerosene engine');
    // Add the tank it suggests: the engine problem goes away.
    const fix = eng!.fix![0];
    parts.splice(fixIndex(parts, 5, fix), 0, P(fix));
    expect(bad(parts).some((x) => x.text.includes('Hydrolox tank'))).toBe(false);
  });

  it('an engine fix lands above the decoupler, in the tank\'s stage', () => {
    const parts = [P('probe'), P('hl_m'), P('decoupler'), P('kero_l'), P('kestrel')];
    const t = bad(parts).find((x) => x.at === 1)!;
    expect(t.fix).toContain('heron');
    const at = fixIndex(parts, 1, 'heron');
    expect(at).toBe(2);
    parts.splice(at, 0, P('heron'));
    expect(bad(parts)).toEqual([]);
  });

  it('satellites need a fairing below them and a core to steer', () => {
    const b = bad([P('sat_weather'), P('kero_m'), P('kestrel')]);
    expect(b.some((x) => x.fix?.includes('fairing'))).toBe(true);
    expect(b.some((x) => x.fix?.includes('probe'))).toBe(true);
    expect(bad([P('sat_weather'), P('probe'), P('fairing'), P('kero_m'), P('kestrel')])).toEqual([]);
  });

  it('a nuclear engine on the launch stage is not allowed on Earth, but is from the Moon', () => {
    const parts = [P('probe'), P('lh2_m'), P('lantern')];
    expect(bad(parts).some((x) => x.text.includes('Nuclear'))).toBe(true);
    expect(bad(parts, false)).toEqual([]);
  });

  it('no engine at the bottom is flagged', () => {
    expect(bad([P('probe'), P('kero_m')]).some((x) => x.text.includes('bottom stage'))).toBe(true);
  });
});

describe('US units', () => {
  it('converts speeds, distances, masses and forces, and leaves other text alone', () => {
    setUnits('us');
    try {
      expect(loc('3.15 km/s')).toBe('7,050 mph');
      expect(loc('In orbit: 200 × 180 km.')).toBe('In orbit: 124 × 112 mi.');
      expect(loc('touch down under 4 m/s')).toBe('touch down under 13 ft/s');
      expect(loc('orbital speed 7800 m/s')).toBe('orbital speed 17,400 mph');
      expect(loc('8 t full')).toBe('8.8 tons full');
      expect(loc('Peaked at 5.2 km.')).toBe('Peaked at 17,100 ft.');
      expect(loc('900 kN')).toBe('202,000 lbf');
      expect(loc('12 m tall')).toBe('39 ft tall');
      expect(loc('Cargo (1.0/10 t)')).toBe('Cargo (1.1/11 tons)');
      expect(loc('200 metal, Stage 2, 5 min, <div style="width:50%">')).toBe('200 metal, Stage 2, 5 min, <div style="width:50%">');
    } finally { setUnits('metric'); }
    expect(loc('3.15 km/s')).toBe('3.15 km/s');
  });
});

describe('after a failed launch', () => {
  it('a sandbox rocket that falls short of orbit comes back, with advice and a design that would make it', () => {
    const s = newSandbox(11);
    s.sites[0].weather = 'clear';
    const parts = [P('probe'), P('kero_l', 2), P('kestrel')];
    expect(orderRocket(s, s.sites[0].id, 'Hopper', parts)).toBe('');
    const id = s.rockets[s.rockets.length - 1].id;
    const a = beginLaunch(s, id, { target: 'orbit', crew: [], cargo: {}, turn: 'normal', altKm: 150 });
    if (typeof a === 'string') throw new Error(a);
    a.cfg.failures.length = 0;
    runToEnd(a);
    const rep = endLaunch(s, a);
    expect(rep.good).toBe(false);
    expect(rep.tips?.some((t) => t.includes('more Δv'))).toBe(true);
    expect(rep.relaunch).toBeDefined();
    expect(s.rockets.some((r) => r.id === rep.relaunch && r.done)).toBe(true);
    expect(rep.fix).toBeDefined();
    const di = designInfo(s, rep.fix!.parts);
    expect(di.dvAscent).toBeGreaterThan(9400);
    expect(di.info[0].twr).toBeGreaterThan(1.2);
    expect(bad(rep.fix!.parts)).toEqual([]);
  });

  it('a rocket too heavy to lift off gets told how many engines to add', () => {
    const s = newSandbox(12);
    s.sites[0].weather = 'clear';
    expect(orderRocket(s, s.sites[0].id, 'Brick', [P('sounding'), P('kero_l', 3), P('sparrow')])).toBe('');
    const a = beginLaunch(s, s.rockets[s.rockets.length - 1].id, { target: 'sub', crew: [], cargo: {}, turn: 'normal', altKm: 150 });
    if (typeof a === 'string') throw new Error(a);
    runToEnd(a);
    const rep = endLaunch(s, a);
    expect(rep.tips?.some((t) => /Add about \d+ more Sparrow/.test(t))).toBe(true);
  });

  it('the improver adds a stage when one is not enough', () => {
    const imp = improveDesign(null, [P('probe'), P('kero_m'), P('swift'), P('decoupler'), P('kero_l', 2), P('kestrel')], 9400);
    expect(imp).not.toBeNull();
    expect(designInfo(null, imp!.parts).dvAscent).toBeGreaterThan(9400);
  });
});

describe('relaxed and realistic', () => {
  it('relaxed is the default: new engines never fail, worn ones less often, storms are kinder', async () => {
    const { engineFailChance, relaxed, weatherRisk } = await import('./sim');
    const s = newSandbox(30);
    expect(relaxed(s)).toBe(true);
    expect(engineFailChance(s, 'kestrel', 0.97)).toBe(0);
    expect(engineFailChance(s, 'old_kestrel', 0.8)).toBeCloseTo(0.1);
    expect(weatherRisk(s, 0.2)).toBeLessThan(0.1);
    s.flags.hard = true;
    expect(engineFailChance(s, 'kestrel', 0.97)).toBeCloseTo(0.03);
    expect(weatherRisk(s, 0.2)).toBe(0.2);
  });
});
