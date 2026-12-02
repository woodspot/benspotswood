// Flying by hand: take control, steer, throttle, stage early, abort, and give control back.
import { describe, expect, it } from 'vitest';
import { EARTH, abortAscent, altitude, giveControl, orbitOf, stageNow, stepAscent, takeControl } from './physics';
import { EMBER } from './designs';
import { beginLaunch, endLaunch, newSandbox, orderRocket } from './sim';

function launch(seed = 4) {
  const s = newSandbox(seed);
  s.sites[0].weather = 'clear';
  expect(orderRocket(s, s.cur, 'Ember', EMBER)).toBe('');
  const a = beginLaunch(s, s.rockets[s.rockets.length - 1].id, { target: 'orbit', crew: [], cargo: {}, turn: 'normal', altKm: 150 });
  if (typeof a === 'string') throw new Error(a);
  a.cfg.failures.length = 0;
  return { s, a };
}

describe('manual flight', () => {
  it('a simple hand-flown gravity turn reaches orbit', () => {
    const { s, a } = launch();
    takeControl(a);
    expect(a.manual).toBeTruthy();
    let coast = false;
    for (let i = 0; i < 20000 && a.mode !== 'done'; i++) {
      const alt = altitude(a);
      const o = orbitOf(a.x, a.y, a.vx, a.vy, EARTH);
      const r = Math.hypot(a.x, a.y);
      const vUp = (a.vx * a.x + a.vy * a.y) / r;
      if (!coast) {
        a.manual!.pitch = (Math.PI / 2) * Math.min(1, Math.max(0, (alt - a.cfg.turnStart) / (a.cfg.turnEnd - a.cfg.turnStart))) ** 0.62;
        // Like the autopilot: don't fly flat while still climbing slowly.
        if (vUp < 300) a.manual!.pitch = Math.min(a.manual!.pitch, Math.PI / 2 - Math.min(1.2, (300 - vUp) / 500) * (50 * Math.PI) / 180);
        a.manual!.throttle = 1;
        if (o.ap >= 150_000) { coast = true; a.manual!.throttle = 0; }
      } else if (alt > 70_000 && vUp < 40) {
        a.manual!.pitch = Math.PI / 2;
        a.manual!.throttle = 1;
      } else a.manual!.throttle = 0;
      stepAscent(a, 0.2);
    }
    expect(a.end, a.log.map((l) => l.text).join(' / ')).toBe('orbit');
    expect(endLaunch(s, a).good).toBe(true);
  });
  it('cutting the engines low down ends in a fall, not an orbit', () => {
    const { a } = launch(5);
    takeControl(a);
    for (let i = 0; i < 200; i++) stepAscent(a, 0.2);
    a.manual!.throttle = 0;
    for (let i = 0; i < 20000 && a.mode !== 'done'; i++) stepAscent(a, 0.5);
    expect(a.end).toBe('suborbital');
  });
  it('stage drops a stage early, abort ends the flight, and the autopilot can take over again', () => {
    const { a } = launch(6);
    stepAscent(a, 5);
    expect(stageNow(a)).toBe(true);
    expect(a.stage).toBe(1);
    expect(stageNow(a)).toBe(false);
    takeControl(a);
    giveControl(a);
    expect(a.manual).toBeUndefined();
    expect(a.mode).toBe('ascent');
    abortAscent(a);
    expect(a.mode).toBe('done');
    expect(a.end).toBe('breakup');
  });
});
