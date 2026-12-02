// Ascent: what each rocket part needs, and what a design is missing, in plain words. Pure: no game state.
import { PARTS, PartDef, PartId, PART_ORDER } from './data';
import { DesignPart } from './physics';

export type Fuel = NonNullable<PartDef['fuel']>;
/** How each fuel is shown: a colour tag and plain words. */
export const FUELS: Record<Fuel, { name: string; icon: string; color: string; what: string }> = {
  kero: { name: 'Kerosene', icon: '⛽', color: '#f0a64a', what: 'kerosene + liquid oxygen' },
  hydrolox: { name: 'Hydrolox', icon: '💧', color: '#5fb4ff', what: 'liquid hydrogen + liquid oxygen' },
  methalox: { name: 'Methalox', icon: '💨', color: '#c48cff', what: 'liquid methane + liquid oxygen' },
  lh2: { name: 'Hydrogen', icon: '❄️', color: '#8fe8f0', what: 'pure liquid hydrogen (no oxygen)' },
  solid: { name: 'Solid', icon: '🧨', color: '#ff7a5a', what: 'solid fuel, packed inside' },
};

export function fuelTag(f: Fuel): string {
  const F = FUELS[f];
  return `<span class="ftag" style="--fc:${F.color}">${F.icon} ${F.name}</span>`;
}

const PAYLOAD_KINDS = ['sat', 'cargo', 'habitat', 'station', 'stationmod'];
const engines = (f: Fuel) => PART_ORDER.filter((p) => PARTS[p].kind === 'engine' && PARTS[p].fuel === f);
const tanks = (f: Fuel) => PART_ORDER.filter((p) => PARTS[p].kind === 'tank' && PARTS[p].fuel === f);
const names = (ps: PartId[]) => ps.map((p) => PARTS[p].name.replace(/ \(.*\)$/, '')).join(', ');

/** One short line on what a part needs to work, for the parts list. */
export function partNeeds(p: PartId): string {
  const d = PARTS[p];
  switch (d.kind) {
    case 'engine': return `Burns ${FUELS[d.fuel!].what}. Needs a ${FUELS[d.fuel!].name} tank in the same stage.`;
    case 'tank': return `Feeds ${FUELS[d.fuel!].name} engines in the same stage: ${names(engines(d.fuel!))}.`;
    case 'srb': return 'Fuel built in: needs no tank. Fires at liftoff with its stage.';
    case 'sat': return 'Needs a Fairing below it, and a Probe Core to steer it to orbit.';
    case 'cargo': case 'habitat': case 'stationmod': return 'Needs a Fairing below it, and a Probe Core or Capsule to steer.';
    case 'station': return 'Needs a Fairing below it. Steers itself.';
    case 'chute': return 'Brings a nose or probe home. Capsules have one built in; an extra one slows them more.';
    case 'escape': return 'Only useful with a Crew Capsule: put it at the very top.';
    case 'legs': return 'Needed to land on the Moon, Mars or Ceres.';
    case 'heatshield': return 'For coming back into Earth\'s air, or landing on Mars.';
    case 'decoupler': return 'Goes between stages. The parts below it are one stage.';
    case 'fairing': return 'Goes below the satellites or cargo it protects.';
    case 'capsule': return 'Parachute built in. Add an Escape Tower above it to save the crew if the launch goes wrong.';
    case 'power': return 'Add with a Probe Core for trips far from the Sun.';
    default: return '';
  }
}

export interface Issue {
  level: 'bad' | 'warn';
  text: string;
  /** The part it is about (index in the design), or none for the whole rocket. */
  at?: number;
  /** Parts that would fix it. */
  fix?: PartId[];
}

/** Which stage each part is in (0 fires first), matching the physics. */
export function stagesOf(parts: DesignPart[]): number[] {
  const out: number[] = new Array(parts.length).fill(0);
  let stg = 0;
  for (let i = parts.length - 1; i >= 0; i--) {
    out[i] = stg;
    if (PARTS[parts[i].p].kind === 'decoupler' && i !== parts.length - 1) stg++;
  }
  return out;
}

/** Everything missing or wrong in a design, part by part. earth: launching through Earth's air. */
export function checkDesign(parts: DesignPart[], earth = true, known: (p: PartId) => boolean = () => true): Issue[] {
  const out: Issue[] = [];
  if (!parts.length) return out;
  const stg = stagesOf(parts);
  const nStages = Math.max(...stg) + 1;
  const kinds = parts.map((x) => PARTS[x.p].kind);
  const has = (k: string) => kinds.includes(k as never);
  // Researched parts first, and new engines before worn salvaged ones.
  const pick = (ps: PartId[]) => {
    const k = ps.filter(known);
    const fresh = k.filter((p) => !PARTS[p].salvaged);
    return (fresh.length ? fresh : k.length ? k : ps).slice(0, 3);
  };
  const stageName = (i: number) => (nStages > 1 ? `stage ${i + 1}` : 'the rocket');

  // Fuel: every engine needs a matching tank in its own stage, and every tank an engine.
  for (let s = 0; s < nStages; s++) {
    const idx = parts.map((_, i) => i).filter((i) => stg[i] === s);
    const engFuels = new Set(idx.filter((i) => kinds[i] === 'engine').map((i) => PARTS[parts[i].p].fuel!));
    const tankFuels = new Set(idx.filter((i) => kinds[i] === 'tank').map((i) => PARTS[parts[i].p].fuel!));
    for (const i of idx) {
      const d = PARTS[parts[i].p];
      if (d.kind === 'engine' && !tankFuels.has(d.fuel!)) {
        out.push({ level: 'bad', at: i, text: `No ${FUELS[d.fuel!].name} tank in ${stageName(s)}: this engine has nothing to burn.`, fix: pick(tanks(d.fuel!)) });
      }
      if (d.kind === 'tank' && !engFuels.has(d.fuel!)) {
        out.push({ level: 'bad', at: i, text: `No ${FUELS[d.fuel!].name} engine in ${stageName(s)}: this fuel can't be burnt, so it's dead weight.`, fix: pick(engines(d.fuel!)) });
      }
    }
    const pushes = idx.some((i) => kinds[i] === 'engine' || kinds[i] === 'srb');
    if (s === 0 && !pushes) {
      out.push({ level: 'bad', at: idx[idx.length - 1], text: 'The bottom stage has no engine or booster, so it can\'t lift off. Engines go at the bottom.', fix: pick(['sparrow', 'kestrel', 'srb_s']) });
    }
    if (s > 0 && s < nStages - 1 && !pushes && idx.some((i) => kinds[i] !== 'decoupler')) {
      out.push({ level: 'warn', at: idx[idx.length - 1], text: `${stageName(s)[0].toUpperCase() + stageName(s).slice(1)} has no engine: it will just be carried, then dropped.` });
    }
  }

  // Engines in the wrong place.
  parts.forEach((x, i) => {
    const d = PARTS[x.p];
    if (d.kind !== 'engine' || stg[i] !== 0 || !earth) return;
    if (x.p === 'lantern') out.push({ level: 'bad', at: i, text: 'Nuclear engines may not fire in Earth\'s air. Put a decoupler below it, with a launch stage under that.' });
    else if (d.ispSL! < 0.75 * d.ispVac! && !parts.some((y, j) => stg[j] === 0 && y.p !== x.p && (PARTS[y.p].kind === 'srb' || (PARTS[y.p].kind === 'engine' && PARTS[y.p].ispSL! >= 0.75 * PARTS[y.p].ispVac!)))) {
      out.push({ level: 'warn', at: i, text: 'A vacuum engine is weak in thick air. It works best on an upper stage, with a sea-level engine below.' });
    }
  });

  // Nose, steering and payloads.
  const guided = parts.some((x) => PARTS[x.p].guided);
  if (!has('core') && !has('capsule') && !guided) out.push({ level: 'bad', at: 0, text: 'No nose or core at the top: the rocket needs one to fly.', fix: pick(['sounding', 'probe', 'capsule']) });
  parts.forEach((x, i) => {
    const d = PARTS[x.p];
    if (!PAYLOAD_KINDS.includes(d.kind)) return;
    if (earth && !parts.slice(i + 1).some((y) => PARTS[y.p].kind === 'fairing')) out.push({ level: 'bad', at: i, text: 'Needs a Fairing somewhere below it, or the air will tear it off.', fix: ['fairing'] });
    if (!guided) out.push({ level: 'bad', at: i, text: 'Nothing to steer it to orbit: add a Probe Core or Crew Capsule.', fix: pick(['probe', 'capsule']) });
  });

  // Parts that only work alongside others.
  parts.forEach((x, i) => {
    const d = PARTS[x.p];
    if (d.kind === 'escape' && !has('capsule')) out.push({ level: 'warn', at: i, text: 'An escape tower only saves a crew: there is no Crew Capsule.', fix: pick(['capsule']) });
    if (d.kind === 'chute' && !has('capsule') && !has('core')) out.push({ level: 'warn', at: i, text: 'Nothing for the parachute to bring home: add a capsule or nose.', fix: pick(['capsule', 'sounding', 'probe']) });
    if (d.kind === 'power' && !guided) out.push({ level: 'warn', at: i, text: 'An RTG powers a probe: add a Probe Core.', fix: pick(['probe']) });
    if (d.kind === 'decoupler' && (i === parts.length - 1 || i === 0)) out.push({ level: 'warn', at: i, text: i === 0 ? 'Nothing above this decoupler: it does nothing.' : 'A decoupler at the very bottom does nothing.' });
    if (d.kind === 'decoupler' && i > 0 && PARTS[parts[i - 1].p].kind === 'decoupler') out.push({ level: 'warn', at: i, text: 'Two decouplers in a row make an empty stage.' });
  });
  return out;
}

/** Parts that would fix something, for highlighting in the parts list. */
export function fixParts(issues: Issue[]): Set<PartId> {
  const out = new Set<PartId>();
  for (const x of issues) if (x.level === 'bad') x.fix?.forEach((p) => out.add(p));
  return out;
}

/** Where to put a part that fixes the issue at `at`, so it lands in the right stage. */
export function fixIndex(parts: DesignPart[], at: number, p: PartId): number {
  const k = PARTS[p].kind;
  const stg = stagesOf(parts);
  if (at < 0 || at >= parts.length) return k === 'engine' || k === 'srb' ? parts.length : 0;
  if (k === 'engine' || k === 'srb') {
    // At the bottom of the stage, above the decoupler that holds it.
    let j = at;
    while (j + 1 < parts.length && stg[j + 1] === stg[at] && PARTS[parts[j + 1].p].kind !== 'decoupler') j++;
    return j + 1;
  }
  if (k === 'tank') return PARTS[parts[at].p].kind === 'engine' ? at : at + 1;
  if (k === 'fairing' || k === 'chute') return at + 1;
  if (k === 'capsule' && PARTS[parts[at].p].kind === 'escape') return at + 1;
  return 0;
}
