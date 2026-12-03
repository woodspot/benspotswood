// Every saved example that launches from Earth really gets there.
import { describe, expect, it } from 'vitest';
import { runToEnd } from './physics';
import { beginLaunch, curSite, endLaunch, newSandbox, orderRocket } from './sim';
import { EXAMPLES, HOPPER } from './designs';

describe('example rockets', () => {
  for (const e of EXAMPLES.filter((x) => !x.moon && !x.mars && !x.ceres)) {
    it(`${e.name} flies`, () => {
      const s = newSandbox(77);
      const st = curSite(s);
      st.weather = 'clear';
      expect(orderRocket(s, st.id, e.name, e.parts)).toBe('');
      const r = s.rockets[s.rockets.length - 1];
      r.done = true;
      const sub = e.parts === HOPPER || e.parts.some((x) => x.p === 'sounding');
      const a = beginLaunch(s, r.id, { target: sub ? 'sub' : 'orbit', crew: [], cargo: {}, turn: 'normal', altKm: 200 });
      if (typeof a === 'string') throw new Error(a);
      a.cfg.failures.length = 0;
      runToEnd(a);
      const rep = endLaunch(s, a);
      expect(rep.good, `${a.end}: ${rep.lines.join(' ')}`).toBe(true);
    });
  }
});
