import { describe, expect, it } from 'vitest';
import { DesignPart, EARTH, analyze, dvLeft, freshStates, newAscent, runToEnd, spendDv, toStages, AscentCfg } from './physics';

function cfg(parts: DesignPart[], o: Partial<AscentCfg> = {}): AscentCfg {
  return {
    stages: toStages(parts), body: EARTH, lat: 40, guided: true, targetAlt: 150_000, turnStart: 1500, turnEnd: 60_000,
    qLimit: 60_000, payloadQ: 1e9, cda: 3, failures: [], shearAt: null, ...o,
  };
}

const SOUNDING: DesignPart[] = [{ p: 'sounding', n: 1 }, { p: 'science', n: 1 }, { p: 'kero_xs', n: 1 }, { p: 'old_sparrow', n: 1 }];
const ORBITAL: DesignPart[] = [
  { p: 'sat_weather', n: 1 }, { p: 'probe', n: 1 }, { p: 'fairing', n: 1 }, { p: 'kero_m', n: 1 }, { p: 'swift', n: 1 },
  { p: 'decoupler', n: 1 }, { p: 'kero_l', n: 2 }, { p: 'kestrel', n: 1 },
];

describe('stages', () => {
  it('splits at decouplers, bottom first', () => {
    const st = toStages(ORBITAL);
    expect(st.length).toBe(2);
    expect(st[0].engines[0].key).toBe('kestrel');
    expect(st[1].engines[0].key).toBe('swift');
    expect(st[0].prop.kero).toBeCloseTo(60_000);
  });
  it('rocket equation matches by hand', () => {
    const st = toStages([{ p: 'probe', n: 1 }, { p: 'kero_m', n: 1 }, { p: 'swift', n: 1 }]);
    const info = analyze(st, 9.81, false);
    const m0 = 300 + 8000 + 600, m1 = 300 + 600 + 600;
    expect(info[0].dvVac).toBeCloseTo(340 * 9.80665 * Math.log(m0 / m1), 0);
  });
  it('spends Δv across stages', () => {
    const st = toStages(ORBITAL);
    const sts = freshStates(st);
    const total = dvLeft(st, sts, 0);
    const r = spendDv(st, sts, 0, total * 0.8);
    expect(r.spent).toBeCloseTo(total * 0.8, 0);
    expect(r.stage).toBe(1);
    expect(dvLeft(st, sts, r.stage)).toBeCloseTo(total * 0.2, -1);
  });
});

describe('ascent', () => {
  it('a sounding rocket reaches space', () => {
    const a = newAscent(cfg(SOUNDING, { guided: false, targetAlt: 0, cda: 0.15 }));
    runToEnd(a);
    expect(a.end).toBe('suborbital');
    expect(a.maxAlt).toBeGreaterThan(100_000);
  });
  it('TWR under 1 never leaves the pad', () => {
    const a = newAscent(cfg([{ p: 'sounding', n: 1 }, { p: 'kero_s', n: 4 }, { p: 'sparrow', n: 1 }], { guided: false, targetAlt: 0 }));
    runToEnd(a);
    expect(a.end).toBe('nolift');
  });
  it('the reference two-stage rocket reaches orbit', () => {
    const a = newAscent(cfg(ORBITAL));
    runToEnd(a);
    expect(a.end, a.log.map((l) => l.text).join('\n')).toBe('orbit');
    expect(a.pe!).toBeGreaterThan(70_000);
  });
  it('a single small stage cannot reach orbit', () => {
    const a = newAscent(cfg([{ p: 'probe', n: 1 }, { p: 'kero_l', n: 1 }, { p: 'kestrel', n: 1 }]));
    runToEnd(a);
    expect(a.end).not.toBe('orbit');
  });
  it('an unprotected payload is torn off', () => {
    const a = newAscent(cfg(ORBITAL, { payloadQ: 18_000 }));
    runToEnd(a);
    expect(a.end).toBe('breakup');
  });
});
