// Lockmere: moments that need a decision. Some come from the inmates, some from the world outside.
// Each has a way to find who it is about, and choices. If nobody answers in time, the last choice happens.
import { CREWS, DAY, TICKS } from './data';
import type { Inmate, Prison } from './sim';
import { called, found, hunt, ignite, plants, supply } from './works';

export interface Ask { id: number; kind: string; who: number; other: number; until: number; name: string }
export interface Choice { label: string; note: string; cost?: (p: Prison) => number; act: (p: Prison, i: Inmate, o: Inmate, a: Ask) => string }
interface Found { who?: Inmate; other?: Inmate; name?: string }
interface Tale { world?: boolean; title: string; text: (p: Prison, i: Inmate, o: Inmate, a: Ask) => string; find: (p: Prison) => Found | null; choices: Choice[] }

const c100 = (v: number) => Math.max(0, Math.min(100, v));
const one = <T>(p: Prison, a: T[]): T | undefined => a[Math.floor(p.rand() * a.length)];
const ok = (p: Prison) => p.inmates.filter((i) => i.state === 'ok' && !i.held && i.room >= 0);
const mood = (i: Inmate, anger: number, reform = 0) => { i.anger = c100(i.anger + anger); i.reform = c100(i.reform + reform); };
const all = (p: Prison, anger: number, reform = 0, who = (_: Inmate) => true) => { for (const i of p.inmates) if (who(i)) mood(i, anger, reform); };
const fame = (p: Prison, n: number) => { p.name_ = c100(p.name_ + n); };
const friends = (p: Prison, i: Inmate) => p.inmates.filter((q) => (i.ties[q.id] ?? 0) >= 50);
const about = (p: Prison, f: (i: Inmate) => boolean): Found | null => { const who = one(p, ok(p).filter(f)); return who ? { who } : null; };
const hours = (p: Prison, id: string, h: number) => { p.spells[id] = p.t + h * TICKS; };
const boss = (p: Prison, crew: number) => p.inmates.filter((i) => i.crew === crew).sort((a, b) => b.served + b.level * 2000 - a.served - a.level * 2000)[0];

export const TALES: Record<string, Tale> = {
  parole: {
    title: 'A parole hearing', text: (_, i) => `${i.name} goes before the parole board tomorrow, with ${Math.ceil(i.left / DAY)} days still to serve. The board will follow your advice. Readiness for release: ${Math.round(i.reform)} out of 100.`,
    find: (p) => about(p, (i) => i.reform > 40 && i.left > 4 * DAY),
    choices: [
      { label: 'Support release', note: 'They go home today. If they come back, people will remember who vouched for them', act: (p, i) => { const b = p.tally.back; p.release(i); fame(p, p.tally.back > b ? -4 : 3); return p.tally.back > b ? `${i.name} went home on your word, and was arrested again within weeks.` : `${i.name} went home early, and has a job already.`; } },
      { label: 'Ask them to wait', note: 'Safe, and a bitter disappointment', act: (_, i) => { mood(i, 18, -4); return `${i.name} was told to finish the sentence.`; } },
    ],
  },
  parent: {
    title: 'Bad news from home', text: (_, i) => `${i.name}'s mother is seriously ill. ${i.name} is asking to see her.`, find: (p) => about(p, (i) => i.needs.family > 30),
    choices: [
      { label: 'Escorted visit', note: 'An officer is away for a day. There is a small risk of a run', cost: () => 500, act: (p, i) => { const w = p.workers.find((q) => q.type === 'officer' && !q.away); if (w) p.sendAway(w, DAY); if (p.rand() < 0.02 + Math.max(0, i.anger - 50) / 250) { p.escaped(i, 'slipped away from the escort'); return `${i.name} slipped away from the escort at the hospital.`; } i.needs.family = 0; mood(i, -30, 14); return `${i.name} sat with her all afternoon, came back quietly, and thanked the officer.`; } },
      { label: 'A long phone call', note: 'Kind, and cheap', act: (_, i) => { i.needs.family = c100(i.needs.family - 45); mood(i, -5, 3); return `${i.name} spoke with her for an hour.`; } },
      { label: 'Refuse', note: 'Nothing leaves the site', act: (p, i) => { mood(i, 28, -8); for (const f of friends(p, i)) mood(f, 10); return `${i.name} was told no. Friends have heard about it.`; } },
    ],
  },
  informant: {
    title: 'Somebody wants to talk', text: (_, i) => `${i.name} will say who is hiding what, but wants protection. If word gets out, it will go badly.`, find: (p) => (p.inmates.filter((i) => i.item).length >= 2 ? about(p, (i) => !i.item && i.trait !== 'schemer') : null),
    choices: [
      { label: 'Listen, and protect them', note: 'A quiet room and a new number', cost: () => 600, act: (p, i) => { const n = p.sweep(0.8); i.crew = 0; mood(i, -12, 8); return `${i.name} talked. Officers found ${n} hidden thing${n === 1 ? '' : 's'}.`; } },
      { label: 'Listen, and promise nothing', note: 'The same tip, for free', act: (p, i) => { const n = p.sweep(0.8), f = one(p, ok(p).filter((q) => q !== i && q.crew)); if (f) { p.tie(i, f, -90); i.health = c100(i.health - 25); } mood(i, 22, -8); return `Officers found ${n} hidden thing${n === 1 ? '' : 's'}. By evening everybody knew who had talked, and ${i.name} was hurt.`; } },
      { label: 'Send them away', note: 'Nothing changes', act: (_, i) => { mood(i, 4); return `${i.name} will not offer again.`; } },
    ],
  },
  feud: {
    title: 'A feud', text: (_, i, o) => `${i.name} and ${o.name} cannot be in the same room. The next time may be worse.`,
    find: (p) => { for (const i of ok(p)) for (const o of ok(p)) if (i.id < o.id && (i.ties[o.id] ?? 0) <= -50 && p.rand() < 0.5) return { who: i, other: o }; return null; },
    choices: [
      { label: 'Sit them down together', note: 'Works better on calm people, and with a counselor', act: (p, i, o) => { const good = p.rand() < 0.75 - (i.anger + o.anger) / 320 + (p.staff('counselor') ? 0.2 : 0); p.tie(i, o, good ? 75 : -20); mood(i, good ? -12 : 10, good ? 4 : 0); mood(o, good ? -12 : 10, good ? 4 : 0); return good ? `${i.name} and ${o.name} shook hands. It seems to have held.` : `${i.name} and ${o.name} were shouting within a minute.`; } },
      { label: 'Separate them for two days', note: 'Both are kept in', act: (_, i, o) => { i.held = o.held = DAY * 2; mood(i, 6); mood(o, 6); return `${i.name} and ${o.name} are being kept apart.`; } },
      { label: 'Leave it', note: 'They are adults', act: (p, i, o) => { p.tie(i, o, -30); return `${i.name} and ${o.name} are still circling each other.`; } },
    ],
  },
  crew: {
    title: 'An offer from a crew', text: (p, i) => `${i.name} speaks for ${CREWS[i.crew]}, ${p.inmates.filter((q) => q.crew === i.crew).length} strong. They will keep things quiet if officers look the other way now and then.`,
    find: (p) => { const c = [1, 2, 3].filter((k) => p.inmates.filter((i) => i.crew === k).length >= 4), k = one(p, c), who = k && boss(p, k); return who && who.state === 'ok' ? { who } : null; },
    choices: [
      { label: 'Accept quietly', note: 'They calm down. Other crews do not, and more gets in', act: (p, i) => { all(p, -18, -3, (q) => q.crew === i.crew); all(p, 12, 0, (q) => q.crew > 0 && q.crew !== i.crew); hours(p, 'deal', 24 * 6); return `${CREWS[i.crew]} are on their best behavior. Everybody else can see why.`; } },
      { label: 'Break them up', note: 'The leader goes to isolation, and some of the rest drift away', act: (p, i) => { const c = i.crew; i.held = DAY * 3; all(p, 14, 0, (q) => q.crew === c); let n = 0; for (const q of p.inmates) if (q.crew === c && q !== i && p.rand() < 0.4) { q.crew = 0; n++; } return `${i.name} is in isolation. ${n} of the others have quit.`; } },
      { label: 'Refuse politely', note: 'No deals', act: (p, i) => { all(p, 5, 0, (q) => q.crew === i.crew); return `${i.name} shrugged, and said you would remember this.`; } },
    ],
  },
  talent: {
    title: 'A hidden talent', text: (_, i) => `${i.name}, once a ${i.was}, has been painting on the canteen wall. It is good. People stop to look.`, find: (p) => about(p, (i) => i.reform > 25),
    choices: [
      { label: 'Buy paint and brushes', note: 'A mural, and perhaps a story in the paper', cost: () => 700, act: (p, i) => { mood(i, -25, 15); all(p, -5, 1); fame(p, 4); return `The mural is finished. The local paper printed a photograph of it.`; } },
      { label: 'Let them carry on', note: 'With whatever they can find', act: (_, i) => { mood(i, -8, 5); return `${i.name} is still painting, mostly in tea.`; } },
      { label: 'Paint over it', note: 'Rules are rules', act: (p, i) => { mood(i, 20, -10); all(p, 3); return `The wall is grey again.`; } },
    ],
  },
  wedding: {
    title: 'A wedding', text: (_, i) => `${i.name} has asked to be married here. There are eleven guests, one of whom plays the accordion.`, find: (p) => (p.total('chapel') || p.total('visiting') ? about(p, (i) => i.level < 2) : null),
    choices: [
      { label: 'Host it properly', note: 'Cake for everybody', cost: () => 600, act: (p, i) => { i.needs.family = 0; mood(i, -30, 12); all(p, -7); for (const q of p.inmates) q.needs.company = c100(q.needs.company - 25); fame(p, 2); return `${i.name} was married at noon. The accordion went on until four.`; } },
      { label: 'Allow a short ceremony', note: 'Ten minutes, no accordion', act: (_, i) => { i.needs.family = c100(i.needs.family - 40); mood(i, -12, 5); return `${i.name} was married in ten minutes flat.`; } },
      { label: 'Not here', note: 'They can marry when they get out', act: (_, i) => { mood(i, 22, -6); return `${i.name} has taken the photograph down from the cell wall.`; } },
    ],
  },
  tutor: {
    title: 'A volunteer', text: (_, i) => `${i.name} has offered to teach the others to read in the evenings.`, find: (p) => about(p, (i) => i.reform > 45 || i.trait === 'reader'),
    choices: [
      { label: 'Set up a reading group', note: 'Books cost a little, and everybody learns', cost: () => 400, act: (p, i) => { mood(i, -12, 12); all(p, -2, 5); return `${i.name}'s reading group has a waiting list.`; } },
      { label: 'Leave it to the teachers', note: 'No change', act: (_, i) => { mood(i, 6, -2); return `${i.name} was thanked and sent back to the wing.`; } },
    ],
  },
  complaint: {
    title: 'A complaint', text: (_, i, __, a) => `${i.name} says officer ${a.name} went too far during a search. ${a.name} says it was by the book.`, find: (p) => { const w = one(p, p.workers.filter((q) => q.type === 'officer' && !q.away)), f = about(p, (i) => i.anger > 35); return w && f && p.rules.search > 0 ? { ...f, name: w.name } : null; },
    choices: [
      { label: 'Look into it properly', note: 'The officer is off for a day and comes back wiser', cost: () => 250, act: (p, i, _, a) => { const w = p.workers.find((q) => q.name === a.name); if (w) { p.sendAway(w, DAY); w.skill = c100(w.skill + 8); } mood(i, -14, 4); all(p, -3); p.care = c100(p.care + 2); return `The inquiry found faults on both sides, and said so. People noticed.`; } },
      { label: 'Apologize, and move on', note: 'Quick and cheap', act: (_, i) => { mood(i, -5); return `${i.name} accepted the apology, more or less.`; } },
      { label: 'Back the officer', note: 'The staff will like it. Nobody else will', act: (p, i) => { mood(i, 16, -4); all(p, 4); for (const w of p.workers) w.tired = c100(w.tired - 15); return `The complaint was closed. The wings are muttering.`; } },
    ],
  },
  hunger: {
    title: 'A hunger strike', text: (_, i) => `${i.name} and several others are refusing cheap meals until the food improves.`, find: (p) => (p.rules.meals === 0 ? about(p, (i) => i.anger > 35) : null),
    choices: [
      { label: 'Improve the meals', note: 'Meals go up to decent', act: (p, i) => { p.rules.meals = 1; all(p, -8); mood(i, -10); return `Dinner was better tonight. ${i.name} had seconds.`; } },
      { label: 'Wait it out', note: 'Somebody may be hurt', act: (p, i) => { i.health = c100(Math.max(12, i.health - 30)); all(p, 7); fame(p, -3); return `The strike ended after three days. The papers had the story after two.`; } },
    ],
  },
  // ── From outside ─────────────────────────────────────────────
  blackout: {
    world: true, title: 'The lights are out', text: () => 'A line is down in the hills and the whole valley is dark. The engineers say it will be tomorrow morning.', find: (p) => (p.has('solar') || (p.fuel > 60 && plants(p) > p.load.need) ? null : {}),
    choices: [
      { label: 'Hire generators', note: 'Light within the hour', cost: () => 1500, act: () => 'The generators are loud, and the lights are on.' },
      { label: 'Manage with torches', note: 'Only your own generators will run. A dark night suits some people', act: (p) => { hours(p, 'blackout', 20); return 'Torches have been handed out. The wings are very quiet, which is not the same as calm.'; } },
    ],
  },
  heat: {
    world: true, title: 'A heatwave', text: () => 'Four days of fierce heat are on the way, and the cell wings hold it like an oven.', find: (p) => (p.has('climate') || p.season !== 1 ? null : {}),
    choices: [
      { label: 'Fans, ice and shade', note: 'Everybody copes', cost: (p) => 40 * p.inmates.length + 300, act: (p) => { all(p, -3); return 'There are fans in every wing, and ice at every meal.'; } },
      { label: 'Tell people to drink water', note: 'Tempers will be short for four days', act: (p) => { hours(p, 'heat', 96); return 'It is too hot to sleep, and too hot to be polite.'; } },
    ],
  },
  cold: {
    world: true, title: 'A bitter frost', text: () => 'The boiler is struggling, and the forecast says it will get worse before it gets better.', find: (p) => (p.has('climate') || p.season !== 3 ? null : {}),
    choices: [
      { label: 'Repair it and buy blankets', note: 'Warm by nightfall', cost: (p) => 30 * p.inmates.length + 400, act: () => 'The boiler is mended. The blankets are ugly, and very popular.' },
      { label: 'Wear another layer', note: 'Four cold, cross days', act: (p) => { hours(p, 'heat', 96); return 'People can see their breath at breakfast.'; } },
    ],
  },
  flu: {
    world: true, title: 'Flu on the wings', text: (p) => `${Math.max(2, Math.ceil(p.inmates.length / 12))} people woke up with a fever. It spreads quickly where people share rooms.`, find: (p) => (p.inmates.length >= 10 ? {} : null),
    choices: [
      { label: 'Vaccinate everybody', note: 'It stops here', cost: (p) => 45 * p.inmates.length, act: (p) => { p.infect(1); for (const i of p.inmates) if (!i.sick) i.sick = -1; return 'Everybody has a sore arm, and hardly anybody has the flu.'; } },
      { label: 'Keep the sick in their cells', note: 'Slower to spread, and lonely for the sick', act: (p) => { p.infect(Math.max(2, Math.ceil(p.inmates.length / 12))); hours(p, 'bedrest', 120); return 'The sick are resting in their cells.'; } },
      { label: 'Carry on as normal', note: 'It will go around', act: (p) => { p.infect(Math.max(2, Math.ceil(p.inmates.length / 12))); return 'By lunch, half the canteen was coughing.'; } },
    ],
  },
  press: {
    world: true, title: 'A journalist at the gate', text: () => 'Imogen Tarrant of the Brask Courier is writing about private prisons, and would like to look around.', find: () => ({}),
    choices: [
      { label: 'Show her everything', note: 'An honest story. Good for you only if care is good', act: (p) => { const d = Math.round((p.care - 52) / 3); fame(p, d); p.guest('press'); return d >= 0 ? `"Not what I expected," wrote the Courier, and meant it kindly.` : `The Courier's story ran on the front page, with photographs. It was not kind.`; } },
      { label: 'A polished tour', note: 'Fresh paint and careful answers', cost: () => 900, act: (p) => { const good = p.rand() < 0.75; fame(p, good ? 3 : -5); p.guest('press'); return good ? 'The Courier printed a pleasant half page.' : '"The paint was still wet," began the story in the Courier.'; } },
      { label: 'Turn her away', note: 'She will write something anyway', act: (p) => { fame(p, -3); return '"Lockmere declined to comment," wrote the Courier, four times.'; } },
    ],
  },
  strike: {
    world: true, title: 'The staff have had enough', text: (p) => `Long shifts, short breaks. ${one(p, p.workers)?.name ?? 'A spokesperson'} says half the staff will stay home from tomorrow.`, find: (p) => { const o = p.workers.filter((w) => w.type === 'officer'); return p.workers.length >= 5 && (o.reduce((s, w) => s + w.tired, 0) / Math.max(1, o.length) > 55 || p.total('staff') * 4 < p.workers.length) ? {} : null; },
    choices: [
      { label: 'Raise all wages by 8%', note: 'For good', act: (p) => { p.wage = Math.round(p.wage * 1.08 * 1000) / 1000; for (const w of p.workers) w.tired = 10; return 'Everybody came to work in the morning, and some of them were smiling.'; } },
      { label: 'Pay a bonus', note: 'Once, for everybody', cost: (p) => 120 * p.workers.length, act: (p) => { for (const w of p.workers) w.tired = c100(w.tired - 40); return 'The bonus was accepted. It will not work forever.'; } },
      { label: 'Call their bluff', note: 'Half the staff are gone for two days', act: (p) => { p.workers.forEach((w, k) => { if (k % 2) p.sendAway(w, DAY * 2); }); return 'It was not a bluff.'; } },
    ],
  },
  star: {
    world: true, title: 'A famous face', text: () => 'The state asks you to take a singer who is known everywhere, for a tax matter. They will pay 350 a day on top. There will be photographers.', find: (p) => (p.spare >= 1 && p.total('cells') > 0 && !p.inmates.some((i) => i.star) ? {} : null),
    choices: [
      { label: 'Take them', note: 'Good money and attention. Everybody will want something from them', act: (p) => { const i = p.admit(0); i.star = true; i.name = one(p, ['Rex Valentine', 'Orlando Fay', 'Lucian Starling', 'Dorian Blaze'])!; i.left = DAY * 14; i.was = 'singer'; i.hope = 'make a comeback'; fame(p, 3); return `${i.name} arrived in sunglasses and signed the intake form twice.`; } },
      { label: 'No, thank you', note: 'A quiet life', act: () => 'The singer went elsewhere, and so did the photographers.' },
    ],
  },
  storm: {
    world: true, title: 'Storm damage', text: () => 'A tree came down on the fence in the night. There is a gap you could drive a bus through.', find: (p) => (p.season === 1 ? null : {}),
    choices: [
      { label: 'Mend it today', note: 'A crew is waiting for your call', cost: (p) => 1200 + p.fence * 600, act: () => 'The fence was whole again before dark.' },
      { label: 'Tie it up with wire', note: 'Your own people will have it mended in five days', act: (p) => { hours(p, 'breach', 120); return 'The gap has been tied up with wire. Everybody inside has noticed.'; } },
    ],
  },
  burst: {
    world: true, title: 'A burst water main', text: () => 'The road outside the gate is a stream, and the taps inside are coughing. The water company can come the day after tomorrow.', find: (p) => (p.inmates.length >= 6 && supply(p).water > 0 ? {} : null),
    choices: [
      { label: 'Bring in water by tanker', note: 'Everything runs as normal', cost: (p) => 20 * p.inmates.length + 400, act: () => 'A tanker is parked by the kitchen, and a hose runs in through the window.' },
      { label: 'Use what we have', note: 'Only your own pumps will run, for two days. No sprinklers without water', act: (p) => { hours(p, 'burst', 48); return p.rooms.some((r) => r.type === 'pump') ? 'The pump house is doing all the work now.' : 'Buckets have been handed out. Nobody has washed today, and it is noticeable.'; } },
    ],
  },
  road: {
    world: true, title: 'The road is closed', text: (p) => `${p.season === 3 ? 'Snow has' : 'A landslip has'} blocked the valley road. No trucks for four days. There is food for ${Math.max(0, Math.floor(p.food / Math.max(1, p.inmates.length * 3)))} days.`, find: (p) => (p.inmates.length >= 8 && !p.spell('closed') ? {} : null),
    choices: [
      { label: 'Hire a boat and a tractor', note: 'Deliveries carry on', cost: (p) => 500 + 25 * p.inmates.length, act: () => 'The first delivery came by tractor, with a goat on it. Nobody has explained the goat.' },
      { label: 'Live off the shelves', note: 'Fine, if the shelves are full', act: (p) => { hours(p, 'closed', 96); return 'The cooks are counting tins.'; } },
    ],
  },
  driver: {
    world: true, title: 'The truck driver', text: () => 'The usual driver has a new watch, new boots and a very old truck. Your deputy thinks somebody inside is paying.', find: (p) => (p.supplier < 2 && p.day > 5 ? {} : null),
    choices: [
      { label: 'Ask for another driver', note: 'It costs a little to be fussy', cost: () => 450, act: (p) => { p.safety = c100(p.safety + 2); return 'The new driver whistles, and has terrible boots.'; } },
      { label: 'Say nothing, and watch', note: 'You may catch the buyer. More will get in until you do', act: (p) => { hours(p, 'driver', 120); const l = p.inmates.filter((i) => i.item), i = one(p, l); if (i && p.rand() < 0.6) { const n = l.filter((q) => q === i || (q.crew && q.crew === i.crew)); for (const q of n) { q.item = ''; q.plot = 0; } i.held = DAY * 2; return `${i.name} was waiting by the truck with an empty laundry bag. Officers took ${n.length} thing${n.length === 1 ? '' : 's'}.`; } return 'Two days of watching, and nobody came near the truck. Somebody has warned them.'; } },
    ],
  },
  grease: {
    world: true, title: 'The kitchen flue', text: () => 'The cook says the flue is thick with grease, and that the last place they worked had a flue like that. It does not have one now.', find: (p) => (p.total('kitchen') && !p.has('sprinklers') ? {} : null),
    choices: [
      { label: 'Have it cleaned', note: 'One cold lunch', cost: () => 350, act: () => 'They took four buckets out of the flue. Lunch was sandwiches.' },
      { label: 'Next month', note: 'Kitchen fires are much more likely for ten days', act: (p) => { hours(p, 'grease', 240); return 'The cook has moved their coat away from the stove.'; } },
    ],
  },
  whisper: {
    title: 'Something under the floor', text: (p, i) => `${i.name} cannot sleep. There is a scraping noise in ${called(p, p.room(i.cell))}, every night, from about one until four.`,
    find: (p) => { const d = p.digs.find((q) => !q.known); const who = d && one(p, ok(p).filter((i) => i.cell === d.room && !d.crew.includes(i.id))); return who ? { who } : null; },
    choices: [
      { label: 'Take up the floor now', note: 'Ends the tunnel', act: (p, i) => { const d = p.digs.find((q) => q.room === i.cell); if (!d) return 'There was a hole, but nobody has used it for a while.'; found(p, d, 'Officers have found'); return `There was a tunnel behind the basin. ${i.name} slept until nine.`; } },
      { label: 'Wait, and watch who comes and goes', note: 'You will know where it is. So will they, if you wait too long', act: (p, i) => { const d = p.digs.find((q) => q.room === i.cell); if (d) { d.known = true; p.changed = true; } return 'The deputy has drawn it on the map in pencil.'; } },
      { label: 'Tell them it is the pipes', note: 'It may be the pipes', act: (_, i) => { mood(i, 3); return `${i.name} was told it was the pipes.`; } },
    ],
  },
  smoke: {
    title: 'A smell of smoke', text: (p, i) => `${i.name} has been setting fire to small things in ${called(p, p.room(i.cell))}. A sock, a letter, half a pillow.`, find: (p) => about(p, (i) => i.anger > 42 && i.trait !== 'peace'),
    choices: [
      { label: 'Find out what the letter said', note: 'Takes a counselor an afternoon', cost: () => 200, act: (_, i) => { mood(i, -22, 8); return `It was from a landlord. ${i.name} talked for three hours and handed over the matches.`; } },
      { label: 'Two days in isolation', note: 'No matches there', act: (_, i) => { i.held = DAY * 2; mood(i, 10, -3); return `${i.name} is in isolation, with a blanket that does not burn.`; } },
      { label: 'Take the matches away', note: 'There are always more matches', act: (p, i) => { const r = p.room(i.cell); if (r && p.rand() < 0.4) { ignite(p, r); return `There were more matches.`; } return `${i.name} gave up one box.`; } },
    ],
  },
  hunt: {
    title: 'Somebody is out', text: (p, _, __, a) => `${a.name}${p.loose.length > 1 ? ` and ${p.loose.length - 1} more are` : ' is'} somewhere in the valley. The first few hours matter most.`, find: () => null,
    choices: [
      { label: 'Send two officers after them', note: 'Away until tomorrow. Dogs help a lot', act: (p) => { hunt(p, 1); let n = 0; for (const w of p.workers) if (n < 2 && w.type === 'officer' && !w.away && p.staff('officer') > 2) { p.sendAway(w, 18 * TICKS); n++; } return p.total('kennel') ? 'The dogs had the scent before they were out of the gate.' : 'Two officers have gone, with a flask and a map.'; } },
      { label: 'Ask the state police', note: 'The best chance of all', cost: () => 2000, act: (p) => { hunt(p, 2); return 'There is a helicopter over the lake.'; } },
      { label: 'Leave it to the county', note: 'They will look, when they have a moment', act: (p) => { hunt(p, 0); return 'The county has put up a poster.'; } },
    ],
  },
  gift: {
    world: true, title: 'A gift', text: () => 'A retired teacher has left you a barn full of books and sports gear, and a letter asking that people be allowed to use them.', find: () => ({}),
    choices: [
      { label: 'Share them out', note: 'Everybody gains a little', act: (p) => { all(p, -6, 5); return 'There is a book on almost every bunk, and one very old football in the yard.'; } },
      { label: 'Sell them', note: 'The money goes in the bank', act: (p) => { if (!p.sandbox) p.money += 1800; fame(p, -1); return 'The barn is empty, and there is 1,800 in the bank.'; } },
    ],
  },
};

const NOBODY = { name: 'Somebody', ties: {}, needs: {} } as unknown as Inmate;
const cast = (p: Prison, a: Ask): [Inmate | undefined, Inmate | undefined] => [p.inmates.find((i) => i.id === a.who), p.inmates.find((i) => i.id === a.other)];
/** Still about people who are here and able to answer? */
export function stands(p: Prison, a: Ask): boolean { const [i, o] = cast(p, a); return (a.who < 0 || i?.state === 'ok') && (a.other < 0 || o?.state === 'ok'); }
export function describe(p: Prison, a: Ask): { title: string; text: string; choices: { label: string; note: string; cost: number }[] } {
  const t = TALES[a.kind], [i, o] = cast(p, a); return { title: t.title, text: t.text(p, i ?? NOBODY, o ?? NOBODY, a), choices: t.choices.map((c) => ({ label: c.label, note: c.note, cost: c.cost?.(p) ?? 0 })) };
}
export function answer(p: Prison, id: number, k: number): string | null {
  const n = p.asks.findIndex((a) => a.id === id); if (n < 0) return null; const a = p.asks[n], [i, o] = cast(p, a), c = TALES[a.kind].choices[k];
  if (!stands(p, a)) { p.asks.splice(n, 1); return null; }
  if (c.cost && !p.spend(c.cost(p))) return null;
  p.asks.splice(n, 1); const said = c.act(p, i ?? NOBODY, o ?? NOBODY, a);
  for (const q of [i, o]) if (q) p.note(q, said); p.tell(TALES[a.kind].world ? 'books' : 'deputy', said); return said;
}
/** Something that cannot wait for the usual round. */
export function urgent(p: Prison, kind: string, name = ''): void { if (!p.asks.some((a) => a.kind === kind)) p.asks.unshift({ id: p.next++, kind, who: -1, other: -1, until: p.t + 6 * TICKS, name }); }
/** Perhaps something happens. Called twice a day. */
export function stir(p: Prison, world: boolean): void {
  if (!p.stories || p.day < 2 || p.asks.length > 1 || p.inmates.length < 4 || p.rand() > (world ? 0.2 : 0.42)) return;
  const kinds = Object.keys(TALES).filter((k) => !!TALES[k].world === world && p.day - (p.told[k] ?? -99) >= (world ? 13 : 7));
  for (let n = 0; n < 5 && kinds.length; n++) {
    const kind = kinds.splice(Math.floor(p.rand() * kinds.length), 1)[0], f = TALES[kind].find(p); if (!f) continue;
    p.told[kind] = p.day; p.asks.push({ id: p.next++, kind, who: f.who?.id ?? -1, other: f.other?.id ?? -1, until: p.t + DAY, name: f.name ?? '' }); return;
  }
}
