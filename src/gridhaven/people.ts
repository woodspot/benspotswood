// Gridhaven: the townsfolk. Who lives in each house, and the people who come to the town hall with something to ask.
// Each tale has a way to find where it happens, and choices. If nobody answers in time, the last choice happens.
import { AVENUE, BUILDINGS, DAYS, EMPTY, FERRY, HOMES, LANE, MUD, N, SEA, STAGES, STATION, TRADE, W, WALL, YARDS, type Service } from './data';
import { step, xy, type City } from './sim';

export interface Ask { id: number; kind: string; name: string; at: number; until: number }
export interface Later { kind: string; name: string; at: number; day: number }
export interface Choice { label: string; note: string; cost?: (c: City) => number; act: (c: City, a: Ask) => string }
interface Tale { title: string; who: string; text: (c: City, a: Ask) => string; /** Where it happens, or -1 when it cannot. Tales without one only follow from others. */ find?: (c: City) => number; choices: Choice[] }

const FIRST = ['Bram', 'Odile', 'Tamsin', 'Corwin', 'Hester', 'Piet', 'Maudie', 'Anselm', 'Wren', 'Jory', 'Isolde', 'Tobias', 'Nell', 'Casper', 'Agnes', 'Rufus', 'Linnet', 'Osric', 'Dorrit', 'Silas', 'Marta', 'Ewan', 'Philippa', 'Joost', 'Elspeth', 'Barnaby', 'Greet', 'Hugo', 'Clemency', 'Lars'];
const LAST = ['Tallow', 'Eelgrass', 'Vanterpool', 'Sedge', 'Quillon', 'Marrow', 'Plover', 'Hobday', 'Saltmarsh', 'Thackeray', 'Bruin', 'Osier', 'Pennywhistle', 'Dace', 'Lanternjaw', 'Fenwick', 'Mudge', 'Cobbler', 'Heron', 'Vries', 'Applegarth', 'Tidewell', 'Stook', 'Bellamy'];
const WORK = ['baker', 'eel smoker', 'net mender', 'lamplighter', 'clerk', 'cooper', 'seamstress', 'pilot', 'piano tuner', 'midwife', 'bricklayer', 'tea merchant', 'sail maker', 'printer', 'bargee', 'clockmaker', 'teacher', 'retired smuggler', 'gull counter', 'plasterer'];
const mix = (i: number, n: number) => (Math.imul(i * 31 + n * 7919 + 101, 2654435761) >>> 8) % 100000;
export const nameAt = (i: number, seed: number) => `${FIRST[mix(i, seed + 1) % FIRST.length]} ${LAST[mix(i, seed + 2) % LAST.length]}`;
/** Who lives in a house, and what they would say about it today. */
export function household(c: City, i: number): string {
  const w = WORK[mix(i, c.seed + 3) % WORK.length], pick = (a: string[]) => a[mix(i, Math.floor(c.day / 60)) % a.length], r = c.roadNear(i);
  const say = c.fire[i] ? 'Not now!' : c.flood[i] ? pick(['There is an eel in the kitchen.', 'The stairs are the only dry room we have.'])
    : !c.powered[i] ? 'We are down to our last candle.' : !c.watered[i] ? 'I carry every bucket up myself.'
    : c.smoke[i] > 22 ? pick(['I hang out white sheets and take in gray ones.', 'You get used to the cough.'])
    : c.crime[i] > 38 ? pick(['Somebody took the door knocker. Then the door.', 'I am home before dark, these days.'])
    : r >= 0 && c.traffic[r] > 1 ? pick(['It is quicker to walk over the carts than round them.', 'The same cart has been outside since Tuesday.'])
    : c.unburied() > 1 ? 'We had to take Grandmother three towns over.'
    : c.on('strike') ? 'Everybody I know is on strike, and all of them are at my table.'
    : c.reach[i] & 1 && mix(i, 5) % 3 === 0 ? pick(['The tram stops outside. I have not run anywhere since spring.', 'I can tell the time by the tram bell.'])
    : c.cover.joy[i] > 0.6 ? pick(['You can hear the music from our window.', 'We walk out after supper every evening.', 'My youngest has named all the ducks.'])
    : c.tax.homes > 11 ? 'The tax man knows my dog by name.' : c.happy > 65 ? pick(['We were only going to stay the summer.', 'I would not live anywhere else.', 'It is a good street, this.'])
    : c.happy < 40 ? pick(['My cousin says it is nicer upriver.', 'We are looking at boats.']) : pick(['Mustn’t grumble.', 'A new coat of paint and it will be grand.', 'The gulls are bad this year.', 'You should have seen it when it was all reeds.']);
  return `<b>${nameAt(i, c.seed)}</b>, ${w}: “${say}”`;
}

const any = (c: City, ok: (i: number) => boolean): number => { let at = -1, n = 0; for (let i = 0; i < N; i++) if (ok(i) && c.rand() < 1 / ++n) at = i; return at; };
const home = (c: City, l = 1) => any(c, (i) => c.kind[i] === HOMES && c.lvl[i] >= l);
const yard = (c: City, l = 1) => any(c, (i) => c.kind[i] === YARDS && c.lvl[i] >= l);
const when = (ok: boolean, at: () => number) => (ok ? at() : -1);
const spell = (c: City, id: string, days: number) => { c.spells[id] = Math.max(c.spells[id] ?? 0, c.day) + days; };
const mood = (c: City, n: number) => { c.happy = Math.max(0, Math.min(100, c.happy + n)); };
const later = (c: City, a: Ask, kind: string, days: number) => { c.later.push({ kind, name: a.name, at: a.at, day: c.day + days }); };
const pay = (c: City, n: number) => { c.money += n; };
/** A price that grows with the town, rounded to something a person would say. */
const fee = (n: number, per = 0) => (c: City) => Math.round((n + c.pop * per) / 50) * 50;
const near = (at: number, r: number) => { const [x, y] = xy(Math.max(0, at)); return (i: number) => { const [a, b] = xy(i); return Math.hypot(a - x, b - y) <= r; }; };
const shrink = (c: City, ok: (i: number) => boolean, by: number, most: number) => { let n = 0; for (let i = 0; i < N && n < most; i++) if (c.lvl[i] && ok(i)) { c.setLevel(i, c.lvl[i] - by); n++; } return n; };
const covers = (c: City, s: Service) => { let n = 0, t = 0; for (let i = 0; i < N; i++) if (c.kind[i] === HOMES && c.lvl[i]) { t++; if (c.cover[s][i] > 0.15) n++; } return t ? n / t : 0; };

export const TALES: Record<string, Tale> = {
  taxbreak: {
    title: 'A word about the tax', who: 'owns the biggest yard in town', find: (c) => when(c.pop > 500 && !c.on('taxbreak'), () => yard(c, 3)),
    text: (_, a) => `${a.name} has a finger on the map, three towns upriver. “Lovely spot. No smoke rules. Hardly any tax. But I would so hate to move.”`,
    choices: [
      { label: 'A year at a lower rate', note: 'Yards pay a third less tax for a year, and more of them come', act: (c, a) => { spell(c, 'taxbreak', DAYS * 12); return `${a.name} is staying, and has written to a few friends in the trade.`; } },
      { label: 'Offer to mend the road instead', note: 'One payment, and it is settled', cost: fee(600, 0.35), act: (c, a) => { mood(c, 1); return `${a.name} grumbled, looked at the new paving, and stayed.`; } },
      { label: 'Good luck upriver', note: 'It may be a bluff. It may not', act: (c, a) => { if (c.rand() < 0.5) { const n = shrink(c, (i) => c.kind[i] === YARDS && near(a.at, 3)(i), 5, 4); return `${a.name} was not bluffing. ${n} yards stand empty tonight.`; } return `${a.name} is still here, and has stopped mentioning upriver.`; } },
    ],
  },
  street: {
    title: 'The straight line', who: 'speaks for a street that is in the way', find: (c) => any(c, (i) => c.kind[i] === LANE && c.traffic[i] > 1 && [1, -1, W, -W].some((d) => { const j = step(i, d); return j >= 0 && c.kind[j] === HOMES && c.lvl[j] > 1; })),
    text: (_, a) => `Your engineers want to widen a jammed lane, and have drawn a straight line on the map to show where. ${a.name} lives on the line. So does everybody holding a candle outside your window.`,
    choices: [
      { label: 'Widen the road', note: 'Up to 12 jammed tiles nearby become avenue for free. Homes beside it shrink, and people are sore about it', act: (c, a) => { const ok = near(a.at, 9); let n = 0; for (let i = 0; i < N && n < 12; i++) if (c.kind[i] === LANE && c.traffic[i] > 0.8 && ok(i)) { c.kind[i] = AVENUE; c.touch(i); n++; } shrink(c, (i) => c.kind[i] === HOMES && near(a.at, 3)(i), 2, 6); spell(c, 'sore', 90); return `The road is open and the carts are moving. ${a.name} watched the whole thing from a kitchen chair on the pavement.`; } },
      { label: 'Save the street', note: 'The jam stays, and so does everybody else', act: (c, a) => { spell(c, 'glad', 90); return `The street had a party that went on until Thursday. ${a.name} was carried round it twice.`; } },
    ],
  },
  boat: {
    title: 'Sixty families', who: 'is captain of a boat that is riding very low', find: (c) => when(c.pop > 250, () => home(c)),
    text: () => 'A storm took their town. They have tools, four goats and a piano. They are asking if there is room.',
    choices: [
      { label: 'Welcome them, and feed them', note: 'Homes fill quickly for four months, and people are proud of it', cost: fee(700, 0.1), act: (c, a) => { spell(c, 'newcomers', 120); spell(c, 'glad', 40); later(c, a, 'piano', 300); return 'The boats are empty and every kettle in town is on. The piano came up the slip on eel barrels.'; } },
      { label: 'Let them camp on the meadow', note: 'Homes fill quickly for a while. It is not a comfortable winter', act: (c) => { spell(c, 'newcomers', 120); spell(c, 'crooks', 80); return 'There are tents on the meadow. Some people bring soup. Others count their spoons.'; } },
      { label: 'Send them on', note: 'They leave on the evening tide', act: (c) => { mood(c, -5); return 'The boats went out on the evening tide. Nobody talked much at supper.'; } },
    ],
  },
  piano: {
    title: 'The piano', who: 'came on the boat last year',
    text: (_, a) => `${a.name} has a whole orchestra now, in a net loft. They would like to give a concert, to say thank you. They have invited everybody. They mean everybody.`,
    choices: [
      { label: 'Close the streets for it', note: 'A night to remember', cost: fee(300, 0.08), act: (c) => { spell(c, 'glad', 120); spell(c, 'famous', 90); return 'Everybody came. It is said the last encore could be heard out at the light buoys.'; } },
      { label: 'Go, and clap', note: 'The net loft holds two hundred', act: (c) => { spell(c, 'glad', 60); return 'It was very hot and very good. You were made to dance.'; } },
    ],
  },
  strike: {
    title: 'The yards are quiet', who: 'has climbed onto a barrel to be heard', find: (c) => when(c.pop > 900 && !c.law('guilds') && c.yardJobs > 150, () => yard(c, 2)),
    text: (_, a) => `${a.name} wants a sixth more pay and a roof over the privies. Nobody has lifted a hammer since breakfast.`,
    choices: [
      { label: 'Pay for it yourself', note: 'They are back at work by noon', cost: (c) => Math.max(400, Math.round(c.yardJobs * 0.55 / 50) * 50), act: (c, a) => { mood(c, 5); return `${a.name} shook your hand hard enough to hurt. The hammers started at noon.`; } },
      { label: 'Let the owners sort it out', note: 'It could take two months. No yard tax and no goods until then', act: (c) => { spell(c, 'strike', 30 + Math.floor(c.rand() * 45)); return 'The braziers are lit at the yard gates, and somebody has brought a fiddle. This may take a while.'; } },
      { label: 'Bring in workers from outside', note: 'Work goes on. The town will not forget', act: (c) => { spell(c, 'sore', 180); spell(c, 'crooks', 120); return 'Boats came in the night with new workers. By morning there was not one unbroken window in the yards.'; } },
    ],
  },
  fever: {
    title: 'Marsh fever', who: 'is a doctor who has not slept', find: (c) => when(c.pop > 600, () => (covers(c, 'health') < 0.8 || c.rand() < 0.35 ? home(c) : -1)),
    text: (c, a) => `${a.name} has counted ${10 + Math.round(c.pop / 90)} cases since Sunday, all near the same pump. “It is spreading. I can stop it, if I am allowed to.”`,
    choices: [
      { label: 'Medicine for everybody', note: 'It ends this week', cost: (c) => Math.round(c.pop * 0.45 / 50) * 50 + 200, act: (c) => { mood(c, 3); return 'There was a queue at every infirmary door, and by Friday there was not. The fever is over.'; } },
      { label: 'Shut the shops and the harbor', note: 'Trade and visitors suffer for six weeks', act: (c) => { spell(c, 'quarantine', 45); return 'The streets are empty and the harbor chain is up. It is dull, and it is working.'; } },
      { label: 'It will pass', note: 'It will. So will some of the people', act: (c, a) => { const n = shrink(c, (i) => c.kind[i] === HOMES && near(a.at, 12)(i), 1, 24); mood(c, -6); return `It passed. ${n} houses have fewer people in them now.`; } },
    ],
  },
  flying: {
    title: 'It is nearly an aeroplane', who: 'has borrowed your ladder', find: (c) => when(c.pop > 400, () => home(c)),
    text: (_, a) => `${a.name} is nineteen and has built a flying machine out of bedsheets, a mangle and most of a boat. It needs a proper engine. “And a softer place to land.”`,
    choices: [
      { label: 'Buy the engine', note: 'It could make the town famous. It could make a hole', cost: fee(900, 0.05), act: (c, a) => { if (c.rand() < 0.6) { spell(c, 'famous', 360); spell(c, 'glad', 60); later(c, a, 'mail', 420); return `${a.name} flew twice round the harbor and waved. Every newspaper on the coast has printed it.`; } later(c, a, 'again', 200); return `${a.name} flew for nine seconds and is now in the infirmary, drawing.`; } },
      { label: 'Ask for the ladder back', note: 'Sensible', act: (_, a) => `${a.name} gave the ladder back. It has had holes drilled in it, to save weight.` },
    ],
  },
  again: {
    title: 'It is much more nearly an aeroplane', who: 'is out of the infirmary',
    text: (_, a) => `${a.name} has worked out what went wrong. “Everything, but in the wrong order.” There is a new drawing.`,
    choices: [
      { label: 'One more engine', note: 'What is the worst that could happen?', cost: fee(900, 0.05), act: (c, a) => { spell(c, 'famous', 400); spell(c, 'glad', 80); later(c, a, 'mail', 420); return `It flew. ${a.name} went out over the bar, round the light buoy, and home in time for tea.`; } },
      { label: 'Suggest another hobby', note: 'Something lower', act: (_, a) => `${a.name} has taken up diving.` },
    ],
  },
  mail: {
    title: 'By air', who: 'owns four aeroplanes now',
    text: (_, a) => `${a.name} flies letters down the coast at a crown each, and has not forgotten who bought the first engine.`,
    choices: [
      { label: 'Take a share of the business', note: 'Money for the town', act: (c, a) => { pay(c, 3000 + Math.round(c.pop * 0.3)); return `${a.name} sent a check, and a photograph of your roof from above. It needs a slate.`; } },
      { label: 'Ask for free rides for the schools', note: 'People will be talking about it for months', act: (c) => { spell(c, 'glad', 240); return 'Every child in town has now been sick over the harbor, and wants to go again.'; } },
    ],
  },
  smuggler: {
    title: 'A quiet word on the quay', who: 'does not give a last name, but this is it', find: (c) => when(c.pop > 300, () => any(c, (i) => c.kind[i] === TRADE && c.lvl[i] > 0)),
    text: (_, a) => `${a.name} would like the watch to look at the stars on Thursday nights. There would be an envelope. “Nothing nasty. Brandy, mostly. Some cheese.”`,
    choices: [
      { label: 'Admire the stars', note: 'A good fat envelope, and four months of rougher company', act: (c) => { pay(c, 1200 + Math.round(c.pop * 0.35)); spell(c, 'crooks', 130); return 'The envelope came under the door. The stars on Thursday were very fine.'; } },
      { label: 'Tell the watch', note: 'People like to feel safe', act: (c, a) => { mood(c, 4); return `The watch met ${a.name} on the slip. The brandy has been taken into care. So, for some reason, has the cheese.`; } },
      { label: 'You did not hear that', note: 'Nothing changes', act: (_, a) => `${a.name} tipped a hat and rowed off without a sound.` },
    ],
  },
  ship: {
    title: 'Something under the mud', who: 'was only digging a drain', find: (c) => when(c.pop > 300, () => any(c, (i) => c.kind[i] === YARDS && c.lvl[i] > 0)),
    text: (_, a) => `${a.name}'s spade has hit a ship: oak, very old, with a dragon on the front and something heavy in the hold.`,
    choices: [
      { label: 'Dig it out properly', note: 'Visitors will come to see it for two years', cost: fee(1100), act: (c) => { spell(c, 'famous', DAYS * 24); return 'It took a month with soft brushes. The dragon is grinning at a queue that goes round the corner.'; } },
      { label: 'Sell what is in the hold', note: 'Quick money', act: (c) => { const n = 1800 + Math.round(c.rand() * 2200); pay(c, n); return `The hold was full of silver spoons. They fetched ${n.toLocaleString('en-US')} crowns. The dragon was not consulted.`; } },
      { label: 'Fill it in', note: 'The drain still needs digging', act: (_, a) => `${a.name} filled it in, and has dug the drain somewhere less interesting.` },
    ],
  },
  wall: {
    title: 'Wet feet', who: 'lives where the floor is sometimes the sea', find: (c) => any(c, (i) => c.kind[i] === HOMES && c.lvl[i] > 0 && [1, -1, W, -W].some((d) => { const j = step(i, d); return j >= 0 && (c.elev[j] === MUD || c.elev[j] === SEA); })),
    text: (_, a) => `${a.name} has brought a petition, a jar with a crab in it, and eleven neighbors. They want a sea wall before the autumn.`,
    choices: [
      { label: 'Build it now', note: 'Sea wall goes up on free ground along the shore near them, at a better price than you could get', cost: () => 500, act: (c, a) => { let n = 0; const ok = near(a.at, 8); for (let i = 0; i < N && n < 26; i++) if (c.kind[i] === EMPTY && c.elev[i] !== SEA && ok(i) && [1, -1, W, -W].some((d) => { const j = step(i, d); return j >= 0 && c.elev[j] === SEA; })) { c.kind[i] = WALL; c.wood[i] = 0; c.touch(i); n++; } mood(c, 3); return n ? `${n} lengths of wall are up. The crab has been let go on the right side of it.` : 'There was no free ground on the shore to build on, so the mason has raised their doorsteps instead.'; } },
      { label: 'Promise to look into it', note: 'They have heard that before', act: (c, a) => { mood(c, -3); return `${a.name} left the crab on your desk.`; } },
    ],
  },
  scholar: {
    title: 'The cleverest person in the room', who: 'teaches the top class', find: (c) => when(covers(c, 'school') > 0.2, () => home(c)),
    text: (_, a) => `${a.name} has a pupil who corrected the textbook, and was right. There is a place for her at the great school on the mainland. There is no money for it.`,
    choices: [
      { label: 'The town will pay', note: 'She may come back one day', cost: fee(800), act: (c, a) => { later(c, { ...a, name: 'Wilhelmina Sedge' }, 'engineer', 560); mood(c, 2); return 'She left on the Monday boat with a trunk of books and everybody’s sandwiches.'; } },
      { label: 'There are clever jobs here', note: 'The ledger office could use her', act: (c) => { pay(c, 600); return 'She has already found 600 crowns that the ledger office had lost, and looks bored.'; } },
    ],
  },
  engineer: {
    title: 'Back on the Monday boat', who: 'is twenty-one, and an engineer',
    text: (_, a) => `You paid for ${a.name}'s schooling. She has brought back a set of drawings, and asks which you would like first.`,
    choices: [
      { label: 'Better pumps and dynamos', note: 'Money back from everything the works spends', act: (c) => { pay(c, 4000 + c.pop * 0.3); return 'The works runs on two thirds of the coal and half the swearing. The savings are already in the ledger.'; } },
      { label: 'A finer waterfront', note: 'People come from all over to see it', act: (c) => { spell(c, 'famous', 540); spell(c, 'glad', 120); return 'There are iron lilies along the whole front, and they light up. Nobody goes home at a sensible time any more.'; } },
    ],
  },
  toll: {
    title: 'A penny a bridge', who: 'has never paid for anything', find: (c) => when(c.pop > 500, () => any(c, (i) => (c.kind[i] === LANE || c.kind[i] === AVENUE) && c.elev[i] === SEA)),
    text: (_, a) => `${a.name} has a plan for a toll gate on every bridge. “They have to cross. That is the beauty of it.”`,
    choices: [
      { label: 'Put up the gates', note: 'Money every month for half a year. Nobody will thank you', act: (c) => { spell(c, 'tolls', 180); return 'The gates are up. So is the number of people who say they can swim.'; } },
      { label: 'Bridges are free', note: 'A popular thing to say', act: (c) => { mood(c, 3); return 'You said it from the middle of a bridge, and somebody painted it on the side.'; } },
    ],
  },
  paper: {
    title: 'The front page', who: 'edits the Delta Lamp', find: (c) => when(c.pop > 700 && c.happy < 62, () => any(c, (i) => c.kind[i] === TRADE && c.lvl[i] > 0)),
    text: (_, a) => `Tomorrow's headline is about you, and it is not kind. ${a.name} is asking, out of courtesy, whether you have anything to say.`,
    choices: [
      { label: 'Admit it, and spend some money', note: 'Fix what the paper complains about', cost: fee(500, 0.2), act: (c) => { spell(c, 'glad', 90); return 'The headline is now “WELL, FAIR ENOUGH”. Readers seem to like it.'; } },
      { label: 'Buy every copy', note: 'It only works once', cost: fee(300, 0.08), act: (c) => { if (c.rand() < 0.4) { spell(c, 'sore', 90); return 'They printed more. The new headline is about somebody buying every copy.'; } return 'You have four thousand newspapers and no headline.'; } },
      { label: 'No comment', note: 'It runs as written', act: (c) => { mood(c, -6); return 'It ran as written, with a drawing. The nose was unnecessary.'; } },
    ],
  },
  gulls: {
    title: 'The gull question', who: 'was robbed of a whole pie', find: (c) => when(c.pop > 200, () => home(c)),
    text: (_, a) => `The gulls have learned to work in pairs. ${a.name} would like something done, and is not interested in hearing that it was a very good pie.`,
    choices: [
      { label: 'Hire a man with an owl', note: 'He comes recommended', cost: () => 250, act: (c) => { mood(c, 4); return 'The gulls have gone to bother the next town. The owl has been given a small hat.'; } },
      { label: 'Teach people to hold their pies', note: 'Free', act: (c) => { if (c.rand() < 0.5) { mood(c, 3); return `It is called the ${c.name} grip, and visitors ask to be shown it.`; } mood(c, -2); return 'The gulls have learned the grip too.'; } },
    ],
  },
  lamplighter: {
    title: 'The last round', who: 'has lit the lamps for fifty years', find: (c) => when(c.pop > 400, () => home(c)),
    text: (_, a) => `${a.name} is retiring on Friday, and would rather nobody made a fuss.`,
    choices: [
      { label: 'Make an enormous fuss', note: 'Every lamp in town, all at once', cost: fee(200, 0.06), act: (c, a) => { spell(c, 'glad', 100); spell(c, 'famous', 45); return `On Friday every window in town went dark, and then ${a.name} was handed one switch. People are still talking about it.`; } },
      { label: 'A handshake and a good watch', note: 'As asked', act: (c, a) => { mood(c, 2); return `${a.name} looked at the watch, said it was four minutes slow, and seemed pleased.`; } },
    ],
  },
  investor: {
    title: 'Money, on a silver tray', who: 'has come by private boat', find: (c) => when(c.pop > 1200 && !c.on('investor'), () => any(c, (i) => c.kind[i] === TRADE && c.lvl[i] > 1)),
    text: (c, a) => `${a.name} is offering ${(4000 + Math.round(c.pop * 0.8 / 100) * 100).toLocaleString('en-US')} crowns today, for a fifth of the trade tax for three years. The pen is already out.`,
    choices: [
      { label: 'Sign', note: 'A lot now, less later', act: (c) => { pay(c, 4000 + Math.round(c.pop * 0.8 / 100) * 100); spell(c, 'investor', DAYS * 36); return 'The money is in the ledger. The pen, you notice later, was yours.'; } },
      { label: 'Keep what is ours', note: 'The boat is blocking the ferry', act: (c) => { mood(c, 1); return 'The private boat left with its tray. It hit the jetty on the way out, twice.'; } },
    ],
  },
  neighbor: {
    title: 'The lights are out across the water', who: 'is mayor of Pellow Sound', find: (c) => when(c.name !== 'Pellow Sound' && c.pop > 600 && c.power.have > c.power.need + 450 && !c.on('powerdeal'), () => any(c, (i) => c.own[i] === i && !!BUILDINGS[c.type[i]]!.power)),
    text: (_, a) => `Pellow Sound has blown its only dynamo. ${a.name} can see your lamps from the window, and has brought a very long cable.`,
    choices: [
      { label: 'Sell them power', note: '180 crowns a month for two years', act: (c) => { spell(c, 'powerdeal', DAYS * 24); return 'The cable is across the channel. Pellow Sound pays on the first of the month, with a card.'; } },
      { label: 'Light them for free, this once', note: 'Kindness gets about', act: (c) => { spell(c, 'glad', 60); spell(c, 'famous', 120); return 'Pellow Sound sent a brass band to say thank you. It has been here for three days.'; } },
      { label: 'We need it ourselves', note: 'Nothing changes', act: () => 'The cable was rolled up again. It took all afternoon, in silence.' },
    ],
  },
  twins: {
    title: 'Two bakers, one corner', who: 'is not speaking to the other one', find: (c) => when(c.pop > 350, () => any(c, (i) => c.kind[i] === TRADE && c.lvl[i] > 0)),
    text: (_, a) => `${a.name} has opened a bakery directly opposite a bakery. The other baker is ${a.name}'s twin. There has been an incident with an éclair.`,
    choices: [
      { label: 'Hold a contest', note: 'The whole town will have to judge it', cost: () => 350, act: (c) => { spell(c, 'glad', 70); spell(c, 'famous', 40); return 'It was a tie. They have been seen speaking. There are plans for a very large pie.'; } },
      { label: 'One must move', note: 'You choose which', act: (c) => { mood(c, -3); return 'Whichever one you chose, it was the wrong one. Half the town now buys no bread at all.'; } },
      { label: 'Buy a bun from each', note: 'And say nothing', act: () => 'You ate both buns where both could see you. It is holding, for now.' },
    ],
  },
  whale: {
    title: 'There is a whale', who: 'keeps the tide tables', find: (c) => when(c.pop > 250, () => any(c, (i) => c.elev[i] === MUD && c.kind[i] === EMPTY && [1, -1, W, -W].some((d) => { const j = step(i, d); return j >= 0 && c.elev[j] === SEA; }))),
    text: (_, a) => `It is on the mudflat, it is alive, and it is looking at people. ${a.name} says the next high water is at four in the morning.`,
    choices: [
      { label: 'Every boat, every rope', note: 'And hot soup', cost: fee(300, 0.04), act: (c, a) => { spell(c, 'glad', 150); later(c, a, 'calf', 330); return 'At ten past four it floated, blew once, soaked the choir, and was gone. Nobody went to work.'; } },
      { label: 'Sell tickets', note: 'It will not be there for long', act: (c) => { pay(c, 900 + Math.round(c.pop * 0.1)); mood(c, -7); return 'You sold every ticket. By Wednesday nobody wanted to look at it, or at you.'; } },
    ],
  },
  calf: {
    title: 'It is back', who: 'keeps the tide tables',
    text: (_, a) => `${a.name} ran all the way here. The whale is in the harbor. It has brought a small one to show you.`,
    choices: [
      { label: 'Put it on the town flag', note: 'Obviously', act: (c) => { spell(c, 'famous', 500); spell(c, 'glad', 200); return 'There is a whale on the town flag, and most Septembers there are two in the harbor.'; } },
    ],
  },
  growth: {
    title: 'How big is big enough?', who: 'has lived here since it was all reeds', find: (c) => when(c.stage >= 3, () => home(c, 2)),
    text: (c, a) => `“When I came there were nine houses and one cow,” says ${a.name}. “Now we are a ${STAGES[c.stage][1].toLowerCase()} and I do not know my own milkman. What is it all for?”`,
    choices: [
      { label: 'So there is room for everybody', note: 'More families come', act: (c) => { spell(c, 'newcomers', 90); return 'It was a good answer. It has been written on the end of a barn, in very large letters.'; } },
      { label: 'So we can have nice things', note: 'You will have to prove it', cost: fee(400, 0.12), act: (c) => { spell(c, 'glad', 130); return 'There are new benches in every street, and a brass cow where the cow used to be.'; } },
      { label: 'You are not sure either', note: 'Honest', act: (c, a) => { mood(c, 2); return `${a.name} patted your arm, and said that was what the last one said.`; } },
    ],
  },
  station: {
    title: 'The night train', who: 'is the stationmaster', find: (c) => when(c.linked, () => any(c, (i) => c.own[i] === i && c.type[i] === STATION)),
    text: (_, a) => `The sleeper from the mountains could stop here at ten past two. ${a.name} thinks it would fill every inn. The neighbors think it has a whistle.`,
    choices: [
      { label: 'Let it stop', note: 'More visitors for a year, and a tired street', act: (c) => { spell(c, 'famous', 360); mood(c, -3); return 'It stopped at ten past two. So did everybody else.'; } },
      { label: 'Let it stop, without the whistle', note: 'The railway wants paying for that', cost: fee(900), act: (c) => { spell(c, 'famous', 360); return `It glides in at ten past two, and somebody with a lamp says “${c.name}” very softly.`; } },
      { label: 'Let it pass', note: 'Sleep is worth something too', act: (c) => { mood(c, 2); return 'It goes through at speed, with all its windows lit. Children stay up to see it.'; } },
    ],
  },
  rower: {
    title: 'The ferry race', who: 'pilots the early boat', find: (c) => when(c.riders.ferry > 0, () => any(c, (i) => c.own[i] === i && c.type[i] === FERRY)),
    text: (_, a) => `${a.name} says the early boat is faster than the late boat. The late boat disagrees. Money has been mentioned.`,
    choices: [
      { label: 'Race day, with flags', note: 'The whole waterfront turns out', cost: fee(250, 0.05), act: (c) => { spell(c, 'glad', 80); spell(c, 'famous', 60); return 'The early boat won by a nose. The late boat has asked to see the nose.'; } },
      { label: 'The timetable is the timetable', note: 'Somebody has to say it', act: () => 'Both boats are now exactly on time, and nobody is enjoying it.' },
    ],
  },
};

/** Somebody the town has not heard from lately. */
export function nextTale(c: City): Ask | null {
  const ids = Object.keys(TALES).filter((k) => TALES[k].find && !c.told.includes(k));
  for (let n = 0; n < 8 && ids.length; n++) {
    const kind = ids.splice(Math.floor(c.rand() * ids.length), 1)[0], at = TALES[kind].find!(c); if (at < 0) continue;
    c.told.push(kind); if (c.told.length > 14) c.told.shift();
    return { id: ++c.asks, kind, name: nameAt(at + c.asks * 97, c.seed), at, until: c.day + 240 };
  }
  return null;
}
