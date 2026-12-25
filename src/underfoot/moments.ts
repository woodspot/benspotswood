// Moments: now and then something happens that only the colony's mother can decide. Every choice costs something or risks something.
import { DAY, W, MD } from './data';
import type { Colony } from './sim';

export interface Choice { label: string; what: string; can?: (c: Colony) => boolean; do: (c: Colony) => string }
export interface Moment { id: string; title: string; text: string; icon: string; when: (c: Colony) => boolean; choices: Choice[] }
const pay = (c: Colony, n: number, p = 0) => { c.nectar = Math.max(0, c.nectar - n); c.protein = Math.max(0, c.protein - p); };
const has = (n: number, p = 0) => (c: Colony) => c.nectar >= n && c.protein >= p;
const lose = (c: Colony, n: number, kind: 0 | 1) => { let k = 0; for (const a of c.ants) if (k < n && a.kind === kind) { a.hp = 0; k++; } return k; };
const born = (c: Colony, n: number, kind: 0 | 1) => { for (let k = 0; k < n; k++) c.hatch(kind, c.queen.x + c.r(-3, 3), c.queen.y + c.r(-1, 1)); };
const days = (c: Colony, n: number) => c.t + Math.round(DAY * n);

export const MOMENTS: Moment[] = [
  { id: 'queen', title: 'A queen without a home', icon: 'crown', text: 'A small queen waits at the entrance. Her colony was washed away, and a few of her daughters are still with her.', when: () => true, choices: [
    { label: 'Take them in', what: 'Costs 50 nectar. Eight workers join you.', can: has(50), do: (c) => { pay(c, 50); born(c, 8, 0); return 'Eight newcomers learn your scent.'; } },
    { label: 'Take the food she carries', what: 'Gain 60 protein.', do: (c) => { c.add('protein', 60, true); return 'She goes on without it.'; } }] },
  { id: 'sick', title: 'White threads', icon: 'fungus', text: 'Some of the workers move slowly, and white threads grow between their plates. It spreads by touch.', when: (c) => c.workers > 24, choices: [
    { label: 'Carry them out', what: 'Lose 5 workers. It ends today.', do: (c) => { lose(c, 5, 0); return 'The tunnels are clean again.'; } },
    { label: 'Nurse them', what: 'Costs 40 nectar and 40 protein. An even chance to save everyone, or lose 12.', can: has(40, 40), do: (c) => { pay(c, 40, 40); if (c.rnd() < 0.5) { c.perk.hp += 0.06; return 'They all live, and the whole colony is a little tougher for it.'; } lose(c, 12, 0); return 'It spread before it stopped. Twelve are gone.'; } }] },
  { id: 'envoy', title: 'A red envoy', icon: 'join', text: 'One red ant stands at your gate with her feelers low. The red nest wants something from you.', when: (c) => c.red.alive && c.cal > 4 && c.season < 3, choices: [
    { label: 'Pay tribute', what: 'Costs 70 nectar. No raids for three days.', can: has(70), do: (c) => { pay(c, 70); c.truce = c.day + 3; return 'The red ants will stay home for three days.'; } },
    { label: 'Demand tribute', what: 'With 15 soldiers they give you 80 of each food. With fewer they laugh, and their nest grows.', do: (c) => { if (c.soldiers >= 15) { c.add('nectar', 80, true); c.add('protein', 80, true); return 'They looked past her at your soldiers, and paid.'; } c.red.str += 8; return 'She counted your soldiers and went home to tell.'; } },
    { label: 'Send her away', what: 'Nothing changes.', do: () => 'She goes back the way she came.' }] },
  { id: 'wine', title: 'The drunken berry', icon: 'drop', text: 'A berry has been lying in the sun too long. The foragers who tried it are walking in circles, and look very happy.', when: (c) => c.season === 1 || c.season === 2, choices: [
    { label: 'Let them feast', what: 'Everyone is slow for a third of a day, then a quarter faster for two days.', do: (c) => { c.slow = days(c, 0.33); c.fast = days(c, 2.33); return 'There is a great deal of falling over.'; } },
    { label: 'Store it', what: 'Gain 90 nectar.', do: (c) => { c.add('nectar', 90, true); return 'It keeps very well.'; } }] },
  { id: 'drill', title: 'Restless jaws', icon: 'jaw', text: 'The soldiers have begun to wrestle in the tunnels. Left alone they would only get rougher.', when: (c) => c.soldiers >= 8, choices: [
    { label: 'Let them fight it out', what: 'Lose 3 soldiers. The rest bite 12% harder for good.', do: (c) => { lose(c, 3, 1); c.perk.bite += 0.12; return 'The ones that are left are something to see.'; } },
    { label: 'Give them work', what: 'Gain 50 protein from what they hunt.', do: (c) => { c.add('protein', 50, true); return 'They come back with their jaws full.'; } }] },
  { id: 'egg', title: 'The strange egg', icon: 'egg', text: 'The diggers have found an egg as big as a soldier. It is warm, and something inside is turning over.', when: (c) => c.cal > 4, choices: [
    { label: 'Raise it', what: 'Costs 40 protein. It may be a friend, or it may not.', can: has(0, 40), do: (c) => { pay(c, 0, 40); if (c.rnd() < 0.62) { born(c, 4, 1); for (const a of c.ants.slice(-4)) { a.major = true; a.max *= 1.7; a.hp = a.max; } return 'Four giant soldiers climb out, and take you for their mother.'; } c.addFoe('beetle', 'visit', 1, c.ground.gate + 5, 9); return 'It was a beetle, and it is already outside your gate.'; } },
    { label: 'Eat it', what: 'Gain 80 protein.', do: (c) => { c.add('protein', 80, true); return 'It is delicious.'; } }] },
  { id: 'trade', title: 'Harvesters on the road', icon: 'load', text: 'A long line of harvester ants is passing through. They stop, and hold out what they carry.', when: (c) => c.season < 3, choices: [
    { label: 'Trade nectar for protein', what: 'Give 60 nectar, gain 85 protein.', can: has(60), do: (c) => { pay(c, 60); c.add('protein', 85, true); return 'A fair trade.'; } },
    { label: 'Trade protein for nectar', what: 'Give 60 protein, gain 85 nectar.', can: has(0, 60), do: (c) => { pay(c, 0, 60); c.add('nectar', 85, true); return 'A fair trade.'; } },
    { label: 'Ask about the road', what: 'They show you a large part of the meadow.', do: (c) => { const x = c.r(20, W - 20), z = c.r(30, MD - 16); c.see(x, z, 19); return 'Now you know what lies out there.'; } }] },
  { id: 'crack', title: 'A crack in the stone', icon: 'eye', text: 'Cold air comes from a crack behind the royal chamber. A thin ant could get through. Nobody can see how far it goes.', when: (c) => c.workers > 20, choices: [
    { label: 'Send six workers', what: 'They may find a new trait. They may not come back.', do: (c) => { if (c.rnd() < 0.55) { c.gift(); return 'They come back with a piece of amber.'; } lose(c, 6, 0); return 'Nobody came back.'; } },
    { label: 'Close it up', what: 'Gain 40 scent from the stone dust.', do: (c) => { c.scent = Math.min(c.scentCap, c.scent + 40); return 'The draft stops.'; } }] },
  { id: 'old', title: 'The oldest worker', icon: 'heart', text: 'She was there on the first day. Now she can hardly lift her head, but she wants to say something.', when: (c) => c.cal > 6, choices: [
    { label: 'Ask how to dig', what: 'Digging is twice as fast for two days.', do: (c) => { c.digs = days(c, 2); return 'She tells them where the soil is soft.'; } },
    { label: 'Ask how to live', what: 'All your ants are 8% tougher for good.', do: (c) => { c.perk.hp += 0.08; return 'They will remember it.'; } }] },
  { id: 'hoard', title: 'How much is enough?', icon: 'pot', text: 'Autumn. The nurses want food for the young. The storekeepers want every drop locked away until spring.', when: (c) => c.season === 2, choices: [
    { label: 'Feed the young', what: 'Costs 60 nectar. Twelve young hatch at once.', can: has(60), do: (c) => { pay(c, 60); born(c, 12, 0); return 'The nurseries are loud tonight.'; } },
    { label: 'Lock it away', what: 'Everyone eats a fifth less until spring.', do: (c) => { c.thrift = true; return 'They tighten their waists, as far as an ant can.'; } }] },
  { id: 'cold', title: 'The cold comes down', icon: 'moon', text: 'Frost has reached the upper tunnels. The ants press together around the queen.', when: (c) => c.season === 3, choices: [
    { label: 'Burn through the stores', what: 'Costs 90 nectar. Young keep growing at full speed.', can: has(90), do: (c) => { pay(c, 90); c.warmth = days(c, 3); return 'The royal chamber is warm as June.'; } },
    { label: 'Huddle and wait', what: 'Lose 6 workers to the cold.', do: (c) => { lose(c, 6, 0); return 'In the morning six of them do not move.'; } }] },
  { id: 'bee', title: 'A sleeping bee', icon: 'moon', text: 'A bumblebee queen has dug herself in beside your larder to sleep through the winter.', when: (c) => c.season === 3, choices: [
    { label: 'Share your nectar', what: 'Costs 40 nectar. She will remember: each day in spring she brings you 40.', can: has(40), do: (c) => { pay(c, 40); c.bee = true; return 'She hums in her sleep.'; } },
    { label: 'Eat her', what: 'Gain 110 protein.', do: (c) => { c.add('protein', 110, true); return 'Winter is winter.'; } }] },
  { id: 'glow', title: 'Lights on the water', icon: 'sun', text: 'Fireflies have settled around the entrance. All night the meadow is as bright as a full moon.', when: (c) => c.season === 1, choices: [
    { label: 'Work by their light', what: 'Everyone is a quarter faster for a day and a half.', do: (c) => { c.fast = days(c, 1.5); return 'Nobody sleeps, and nobody minds.'; } },
    { label: 'Hunt them', what: 'Gain 70 protein.', do: (c) => { c.add('protein', 70, true); return 'The night is dark again.'; } }] },
  { id: 'spy', title: 'A wrong scent', icon: 'scent', text: 'One of the nurses smells of somewhere else. She has been counting the eggs.', when: (c) => c.red.alive && c.cal > 5, choices: [
    { label: 'Follow her home', what: 'Lose 2 soldiers. The red nest loses a quarter of its strength.', can: (c) => c.soldiers >= 4, do: (c) => { lose(c, 2, 1); c.red.str *= 0.75; c.red.hp *= 0.8; return 'She led your soldiers straight to the back door.'; } },
    { label: 'Keep her', what: 'She becomes one of yours, with three friends.', do: (c) => { for (let k = 0; k < 4; k++) c.hatch(0, c.queen.x, c.queen.y, true); return 'She has stopped counting.'; } }] },
];
