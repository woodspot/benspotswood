// Every card in Evermark, as data: what it costs, what it does, and how to draw it. `art` is read by figures.ts.
import type { Card, Game, Lane, P, Relic, Unit } from './engine';

export type Mark = 'E' | 'S' | 'O' | 'T' | 'D';
export type Skill = 'fly' | 'over' | 'quick' | 'life' | 'guard' | 'regen' | 'charge' | 'hunter' | 'deadly' | 'ward' | 'sneak' | 'echo' | 'fate' | 'reckless' | 'focus' | 'frozen' | `rally${number}`;
export type Kind = 'unit' | 'spell' | 'gear' | 'arms' | 'relic' | 'curse';
export type Rarity = 'c' | 'u' | 'r' | 'l';
type Aim = 'unit' | 'foe' | 'ally' | 'any' | 'relic' | 'void' | 'lane';
type On = (g: Game, me: P, s: Unit, x: Unit | undefined, t: number) => void;
export interface Def {
  id: string; name: string; kind: Kind; cost: number; need: string; marks: string; atk?: number; hp?: number; sk?: Skill[]; tribe: string; rare: Rarity; art: string; text: string; token?: boolean;
  t?: Aim; t2?: Aim; ok?: (g: Game, u: Unit, me: P) => boolean; run?: (g: Game, me: P, t: number, s: Unit, t2?: number) => void;
  on?: Partial<Record<'summon' | 'death' | 'attack' | 'breach' | 'slay' | 'turn' | 'surge' | 'cast' | 'ally' | 'fallen' | 'anydeath' | 'heal' | 'hurtfoe' | 'swing', On>>;
  aura?: (g: Game, src: Unit | Relic, u: Unit) => { a?: number; h?: number; sk?: Skill[] } | undefined; awaken?: { cost: number; t?: Aim; ok?: Def['ok']; run: NonNullable<Def['run']> }; less?: (g: Game, p: P) => number; thrift?: boolean;
}
export const MARKS: Record<Mark, { name: string; what: string; color: string; deep: string; hex: number }> = {
  E: { name: 'Ember', what: 'Fast, fierce and always attacking.', color: '#ff6a3c', deep: '#5e160c', hex: 0xff6a3c },
  S: { name: 'Sand', what: 'Grows its power, then its giants.', color: '#f2c14a', deep: '#5c3f0d', hex: 0xf2c14a },
  O: { name: 'Oath', what: 'Knights, weapons and wings that hold the line.', color: '#5fc27a', deep: '#0f4028', hex: 0x5fc27a },
  T: { name: 'Tempest', what: 'Storms, flyers and clever spells.', color: '#58a8ff', deep: '#0f2f66', hex: 0x58a8ff },
  D: { name: 'Dusk', what: 'Knives in the dark, and what comes back from the grave.', color: '#b07bea', deep: '#331452', hex: 0xb07bea },
};
export const SKILLS: Record<string, [string, string]> = {
  guard: ['Guard', 'Enemies in its lane must attack it first. It never hides.'], fly: ['Flying', 'Only Guards with Flying can stop it, and it can attack units in either lane.'], over: ['Overwhelm', 'Damage beyond what a unit can take hits the enemy player.'], quick: ['Quickdraw', 'When it attacks, it strikes first. If that kills, it takes nothing back.'], life: ['Lifesteal', 'You gain as much health as it deals.'], charge: ['Charge', 'It can attack on the turn it is played.'],
  hunter: ['Hunter', 'It can attack units, but not the player, on the turn it is played.'], regen: ['Regenerate', 'It heals fully at the start of your turn.'], deadly: ['Deadly', 'Any unit it damages dies.'], ward: ['Ward', 'Stops the next damage or enemy effect on it.'], sneak: ['Unseen', 'Hidden until it attacks, and Guards cannot stop it.'], echo: ['Echo', 'When you draw it, you get a second copy.'], fate: ['Fate', 'If a broken seal gives you this card, you may play it at once for free.'], reckless: ['Reckless', 'If it has not attacked when your turn ends, it attacks by itself.'],
  focus: ['Focus', 'Your spells deal 1 more damage.'], frozen: ['Frozen', 'It cannot attack, and cannot stand as a Guard.'], rally: ['Rally', 'When it attacks, the next unit or weapon in your deck gets this much attack and health.'],
};
export const LANES = [{ name: 'The Road', what: 'Open ground. Units here deal 1 more damage when they hit the enemy player.' }, { name: 'The Mist', what: 'Units that arrive here are hidden until your next turn, and cannot be attacked.' }];
export const skillName = (k: Skill): string => k.startsWith('rally') ? `Rally ${k.slice(5)}` : SKILLS[k][0];
export const RARE: Record<Rarity, string> = { c: 'Common', u: 'Uncommon', r: 'Rare', l: 'Legendary' };
export const CARDS: Record<string, Def> = {};
const foe = (p: P): P => (1 - p) as P, slug = (n: string) => n.split(',')[0].toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '');
type More = Partial<Def>;
const put = (d: Def): void => { if (CARDS[d.id]) throw new Error('Two cards named ' + d.id); CARDS[d.id] = d; };
const marksOf = (need: string) => [...'ESOTD'].filter((m) => need.includes(m)).join('');
const unit = (name: string, cost: number, need: string, atk: number, hp: number, sk: string, tribe: string, rare: Rarity, art: string, text = '', more: More = {}) => put({ id: slug(name), name, kind: 'unit', cost, need, marks: marksOf(need), atk, hp, sk: sk ? sk.split(' ') as Skill[] : [], tribe, rare, art, text, ...more });
const other = (kind: Kind) => (name: string, cost: number, need: string, rare: Rarity, art: string, text: string, more: More = {}) => put({ id: slug(name), name, kind, cost, need, marks: marksOf(need), tribe: '', rare, art, text, ...more });
const spell = other('spell'), gear = (n: string, c: number, need: string, r: Rarity, art: string, text: string, more: More = {}) => other('gear')(n, c, need, r, art, text, { t: 'ally', ...more }), arms = other('arms'), relic = other('relic'), curse = other('curse'), fate: More = { sk: ['fate'] };
/** Units this card's owner is fighting. */
const foes = (g: Game, me: P) => g.allies(foe(me));
/** Which lane a lane target means. */
const L = (t: number) => (-10 - t) as Lane;
const near = (_g: Game, s: { uid: number }, u: Unit) => 'lane' in s && (s as Unit).lane === u.lane && (s as Unit).own === u.own && s.uid !== u.uid;

export const PAIRS: Record<string, string> = { ES: 'Kilnfire', EO: 'Bronzeguard', ET: 'Steamcaller', ED: 'Ashfang', SO: 'Dawnwatch', ST: 'Rainmaker', SD: 'Tombkeeper', OT: 'Skyward', OD: 'Nightwatch', TD: 'Mistwalker' };

// ---------- tokens
const T: More = { token: true };
unit('Cinderling', 1, 'E', 1, 1, '', 'Imp', 'c', 'human;small;horns;fire;#c9472a;#ffb648', '', T); unit('Guard', 2, 'O', 2, 2, 'guard', 'Soldier', 'c', 'human;spear;helm;shield;#4c8a62;#d8dde2', '', T); unit('Wisp', 1, 'T', 1, 1, 'fly', 'Spirit', 'c', 'spirit;small;#7cc6ff;#e8fbff', '', T);
unit('Frog', 1, 'T', 1, 1, '', 'Frog', 'c', 'frog;#5fae4c;#e6d36a', 'Ribbit.', T); unit('Scarab', 1, 'S', 1, 1, '', 'Insect', 'c', 'beetle;#c9a03a;#3f8a80', '', T); unit('Mummy', 2, 'D', 2, 2, '', 'Undead', 'c', 'human;wrapped;#cdbf9c;#7f6ad0', '', T);

// ---------- Ember
unit('Cinder Whelp', 1, 'E', 2, 1, '', 'Dragon', 'c', 'dragon;small;#d8502c;#ffc04a', 'Last word: deal 1 damage to the enemy player.', { on: { death: (g, me) => g.hurt(foe(me), 1) } });
unit('Ash Drummer', 1, 'E', 1, 2, 'rally1', 'Raider', 'c', 'human;drum;horns;#8f3b22;#e8b25a');
unit('Pit Brawler', 2, 'EE', 4, 2, 'reckless', 'Raider', 'c', 'human;fists;big;#a8492c;#d9a066');
unit('Spark Thrower', 2, 'E', 2, 2, '', 'Raider', 'c', 'human;orb;hood;#b5452b;#ffd05a', 'Summon: deal 1 damage to any target.', { t: 'any', on: { summon: (g, _me, _s, _x, t) => t && g.bolt(t, 1) } });
unit('Imp Wrangler', 2, 'E', 1, 1, '', 'Raider', 'c', 'human;whip;hat;#9b3f28;#e0c08a', 'Summon: play a Cinderling.', { on: { summon: (g, me) => g.token(me, 'cinderling') } });
unit('Blade Dancer', 3, 'EE', 3, 3, 'quick', 'Raider', 'u', 'human;twin;plume;#c23b30;#f0c26a');
unit('Kiln Rider', 3, 'E', 2, 3, 'charge', 'Raider', 'c', 'beast;boar;rider;#7a3a26;#ffb14a');
unit('Flamekeeper', 3, 'E', 2, 4, '', 'Mage', 'u', 'human;staff;robe;fire;#b2341f;#ffc558', 'When you play a spell, deal 1 damage to the enemy player.', { on: { cast: (g, me) => g.hurt(foe(me), 1) } });
unit('Horned Ogre', 4, 'EE', 5, 4, 'rally1', 'Ogre', 'c', 'human;club;big;horns;#9e4a30;#e2b98a');
unit('Siege Ram', 4, 'E', 4, 4, 'over', 'Beast', 'c', 'beast;ram;armor;#6b3b2c;#d98b45');
unit('Pyre Phoenix', 5, 'EE', 3, 2, 'fly charge', 'Bird', 'r', 'bird;fire;#ff6a22;#ffd860', 'Last word: return it to your hand. It costs 1 more.', { on: { death: (g, me, s) => { const v = g.sides[me].void, k = v.findIndex((c) => c.uid === s.uid); if (k >= 0) { const c = { ...g.make('pyre-phoenix'), c: s.c + 1 }; v.splice(k, 1); g.toHand(me, c); } } } });
unit('Bombardier', 5, 'EE', 4, 4, 'fate', 'Raider', 'u', 'human;cannon;goggles;#8a3a28;#c9ced4', 'Summon: deal 3 damage to a unit.', { t: 'foe', on: { summon: (g, _m, _s, _x, t) => t && g.bolt(t, 3) } });
unit('Magma Hulk', 6, 'EEE', 7, 6, 'over', 'Giant', 'u', 'golem;fire;#4a2c28;#ff7a22');
unit('Ashen Warlord', 4, 'EE', 3, 4, '', 'Raider', 'r', 'human;axe;crown;cape;#8b2a20;#f2b04a', 'Your other units have +1 attack.', { aura: (_g, s, u) => u.own === s.own && u.uid !== s.uid ? { a: 1 } : undefined });
unit('Vashka, the Wildfire', 5, 'EEE', 4, 3, 'charge quick', 'Raider', 'l', 'human;twin;crown;cape;fire;#d8341c;#ffd24a', 'When she hits the enemy player, deal 2 damage to each enemy unit.', { on: { breach: (g, me) => foes(g, me).forEach((u) => g.unitDmg(u, 2)) } });
unit('Cinder Dragon', 7, 'EEE', 5, 6, 'fly charge', 'Dragon', 'l', 'dragon;big;fire;#b3271a;#ffb02e', 'Summon: deal 2 damage to each enemy.', { on: { summon: (g, me) => { foes(g, me).forEach((u) => g.unitDmg(u, 2)); g.hurt(foe(me), 2); } } });
spell('Singe', 1, 'E', 'c', 'flame', 'Deal 3 damage to any target.', { ...fate, t: 'any', run: (g, _m, t) => g.bolt(t, 3, true) });
spell('Hot Temper', 1, 'E', 'c', 'fist', 'A unit of yours gets +3 attack and Quickdraw this turn.', { t: 'ally', run: (g, _m, t) => g.boost(g.find(t), 3, 0, ['quick']) });
spell('Blazing Volley', 3, 'EE', 'u', 'arrows', 'Deal 3 damage to each enemy unit in a lane.', { t: 'lane', run: (g, me, t) => g.at(foe(me), L(t)).forEach((u) => g.unitDmg(u, 3, true)) });
spell('Meteor', 5, 'EE', 'u', 'meteor', 'Deal 6 damage to any target.', { ...fate, t: 'any', run: (g, _m, t) => g.bolt(t, 6, true) });
spell('Call to Fire', 3, 'E', 'c', 'horn', 'Your units get +2 attack this turn. Those just played can attack.', { run: (g, me) => g.allies(me).forEach((u) => g.boost(u, 2, 0, ['charge'])) });
spell('Smash and Burn', 2, 'E', 'u', 'gem', 'Destroy a weapon, relic or curse. Deal 2 damage to the enemy player.', { ...fate, id: 'break-the-seal', t: 'relic', run: (g, me, t) => { g.shatter(t); g.hurt(foe(me), 2); } });
gear('Hot Iron', 2, 'E', 'c', 'mace;#ff7a2c', '', { atk: 3, hp: 1 });
arms('Cinder Axe', 4, 'EE', 'r', 'axe;#ff7a2c', 'When you strike the enemy player with it, deal 1 damage to each enemy unit.', { atk: 4, hp: 3, on: { swing: (g, me) => foes(g, me).forEach((u) => g.unitDmg(u, 1)) } });

// ---------- Sand
unit('Dune Scout', 1, 'S', 1, 2, '', 'Nomad', 'c', 'human;spear;hood;#b98a3e;#f0dcae', 'Summon: foresee.', { on: { summon: (g, me) => g.foresee(me) } });
unit('Sun Acolyte', 2, 'S', 1, 4, '', 'Mage', 'c', 'human;staff;robe;sunny;#d9a640;#fff0c0', 'At the start of your turn, you have 1 more power this turn.', { on: { turn: (g, me) => { g.sides[me].power++; } } });
unit('Sandstone Jackal', 2, 'SS', 3, 4, '', 'Beast', 'c', 'beast;wolf;#c9a05a;#6b4a26');
unit('Oasis Keeper', 2, 'S', 2, 5, '', 'Nomad', 'c', 'human;lantern;hat;#5c9a78;#e8cf90', 'Surge: gain 2 health.', { on: { surge: (g, me) => g.heal(me, 2) } });
unit('Mirage Lizard', 3, 'S', 3, 2, 'echo', 'Beast', 'c', 'beast;lizard;#d8b25c;#4fa39a');
unit('Dune Strider', 3, 'SS', 4, 5, '', 'Beast', 'c', 'beast;stag;#caa25c;#7a4f2a');
unit('Glass Cobra', 2, 'S', 1, 2, 'deadly', 'Serpent', 'u', 'serpent;hood;#d8c06a;#3b7f78');
unit('Lore Keeper', 3, 'S', 1, 3, '', 'Mage', 'c', 'human;book;robe;#a87f3a;#f5e6bf', 'Summon: draw a card.', { on: { summon: (g, me) => g.draw(me) } });
unit('Fated Falcon', 3, 'S', 3, 3, 'fly fate', 'Bird', 'u', 'bird;#d9a94a;#fff1cf');
unit('Hill Tortoise', 4, 'SS', 4, 7, 'guard', 'Beast', 'c', 'tortoise;#8a7a44;#c9a35a');
unit('Riddle Sphinx', 5, 'SSS', 4, 6, 'fly', 'Sphinx', 'r', 'beast;lion;winged;crown;#e0b45c;#4a86b8', 'Summon: draw a card, then foresee.', { on: { summon: (g, me) => { g.draw(me); g.foresee(me); } } });
unit('Obelisk Guardian', 5, 'S', 6, 7, 'fate', 'Sentinel', 'c', 'golem;#c9a766;#58d0c8');
unit('Sun Rhino', 6, 'SS', 6, 7, 'over', 'Beast', 'u', 'beast;rhino;armor;#b58f55;#f7d46a');
unit('Devourer of Dunes', 7, 'SSS', 9, 9, 'over', 'Serpent', 'r', 'serpent;big;maw;#b98a4a;#7b2f1c');
unit('Hourglass Sage', 4, 'SSS', 3, 5, '', 'Mage', 'r', 'human;staff;beard;robe;sunny;#cf9d3a;#ffe9ae', 'At the start of your turn, another random unit of yours gets +1/+1.', { on: { turn: (g, me, s) => g.buff(g.pick(g.allies(me, s)), 1, 1) } });
unit('Khepra, First Dawn', 8, 'SSSS', 8, 8, 'over', 'Sentinel', 'l', 'golem;big;winged;crown;#e8bf5e;#fff2b0', 'Summon: your other units get +2/+2, and your power grows by 1.', { on: { summon: (g, me, s) => { g.allies(me, s).forEach((u) => g.buff(u, 2, 2)); g.ramp(me); } } });
spell('Dig Deep', 2, 'S', 'c', 'spade', 'Your power grows by 1.', { run: (g, me) => g.ramp(me) });
spell('Stand Tall', 1, 'S', 'c', 'tree', 'A unit of yours gets +3/+3 this turn.', { ...fate, t: 'ally', run: (g, _m, t) => g.boost(g.find(t), 3, 3) });
spell('Hush', 1, 'S', 'c', 'scroll', 'Silence a unit: it loses its skills, its text and anything it has gained.', { ...fate, t: 'unit', run: (g, _m, t) => g.silence(g.find(t)) });
spell('Turn Back Time', 3, 'S', 'u', 'hourglass', "Put a unit on top of its owner's deck.", { ...fate, t: 'unit', run: (g, _m, t) => g.bounce(g.find(t), true) });
spell('Unearth', 2, 'S', 'u', 'gate', 'Return a unit from your void to your hand. Gain 3 health.', { t: 'void', run: (g, me, t) => { g.revive(me, t); g.heal(me, 3); } });
spell('Desert Judgment', 4, 'SSS', 'r', 'sun', 'Destroy every unit that costs 3 or less.', { run: (g, me) => [...g.allies(me), ...foes(g, me)].filter((u) => CARDS[u.id].cost <= 3).forEach((u) => g.kill(u)) });
gear('Sunlit Spear', 3, 'S', 'c', 'spear;#ffd860', '', { atk: 3, hp: 3 });
relic('Noon Obelisk', 2, 'S', 'r', 'obelisk', 'Surge: gain 1 health, and a random unit of yours gets +1/+1.', { on: { surge: (g, me) => { g.heal(me, 1); g.buff(g.pick(g.allies(me)), 1, 1); } } });

// ---------- Oath
unit('Young Squire', 1, 'O', 2, 1, '', 'Knight', 'c', 'human;sword;small;#5a9a72;#d6dce2', 'Awaken, 5 power: it gets +3/+4.', { awaken: { cost: 5, run: (g, _m, _t, s) => g.buff(s, 3, 4) } });
unit('Shield Sister', 2, 'O', 2, 3, 'guard', 'Knight', 'c', 'human;sword;shield;helm;#4d9268;#e6e9ee');
unit('Sworn Cadet', 2, 'OO', 2, 2, 'ward', 'Knight', 'u', 'human;spear;helm;#3f8a5c;#f0d88a');
unit('Page of the Winds', 2, 'O', 1, 3, 'fly', 'Knight', 'c', 'human;spear;winged;small;#66b488;#f7f3e6');
unit('Banner Guard', 3, 'O', 2, 4, '', 'Soldier', 'u', 'human;banner;helm;#3c8558;#f2c95c', 'Your other units in this lane have +1/+1.', { aura: (g, s, u) => near(g, s, u) ? { a: 1, h: 1 } : undefined });
unit('Court Duelist', 3, 'OO', 3, 3, 'guard', 'Knight', 'c', 'human;rapier;plume;cape;#2f7a52;#f1ead2');
unit('Quartermaster', 3, 'O', 2, 3, '', 'Soldier', 'c', 'human;hammer;beard;#7a6a48;#cfd6da', 'Summon: draw the next weapon in your deck.', { on: { summon: (g, me) => g.fetch(me, (d) => d.kind === 'gear' || d.kind === 'arms') } });
unit('Silverwing Rider', 4, 'OO', 3, 4, 'fly', 'Knight', 'c', 'bird;rider;#d9e2ea;#4f9a70');
unit('Field Marshal', 4, 'OO', 4, 4, 'rally2', 'Knight', 'r', 'human;sword;crown;cape;#2c6e4a;#f6d77a');
unit('Temple Healer', 2, 'O', 2, 2, '', 'Mage', 'c', 'human;staff;robe;sunny;#e9efe6;#5fc27a', 'Summon: gain 4 health.', { on: { summon: (g, me) => g.heal(me, 4) } });
unit('Lawbringer', 4, 'O', 3, 4, '', 'Knight', 'u', 'human;hammer;mask;cape;#46785c;#e8e2cc', 'Summon: an enemy unit gets -3 attack for good.', { t: 'foe', on: { summon: (g, _m, _s, _x, t) => g.buff(g.find(t), -3, 0) } });
unit('White Hart', 5, 'OO', 4, 5, 'guard', 'Beast', 'u', 'beast;stag;sunny;#f1efe6;#e3c25e', 'When it attacks, your other units in this lane get +1/+1 for good.', { on: { attack: (g, me, s) => g.at(me, s.lane).forEach((u) => u !== s && g.buff(u, 1, 1)) } });
unit('Gryphon Captain', 5, 'OO', 4, 4, 'fly ward', 'Gryphon', 'u', 'beast;gryphon;winged;armor;#c9a46a;#f4f1e4');
unit('Stone Paragon', 6, 'OOO', 5, 7, 'guard life', 'Sentinel', 'r', 'human;big;sword;shield;helm;#9fb0a6;#f3d77e');
unit('Ser Aldric, Oathkeeper', 5, 'OOO', 5, 5, 'guard', 'Knight', 'l', 'human;sword;shield;crown;cape;sunny;#2f8054;#ffe08a', 'When he attacks, your other units get +1/+1 for good.', { on: { attack: (g, me, s) => g.allies(me, s).forEach((u) => g.buff(u, 1, 1)) } });
unit('Ilyane, Dawnwing', 7, 'OOO', 4, 5, 'fly life ward', 'Seraph', 'l', 'human;sword;winged;crown;robe;sunny;#f2ead2;#ffd564', 'Summon: your other units gain Ward.', { on: { summon: (g, me, s) => g.allies(me, s).forEach((u) => g.shield(u)) } });
spell('Stand Firm', 1, 'O', 'c', 'shield', 'A unit of yours gets +1/+1 and Ward.', { ...fate, t: 'ally', run: (g, _m, t) => { g.buff(g.find(t), 1, 1); g.shield(g.find(t)); } });
spell('Finest Hour', 2, 'O', 'c', 'crown', 'A unit of yours gets +2/+2.', { ...fate, t: 'ally', run: (g, _m, t) => g.buff(g.find(t), 2, 2) });
spell('Strike Down', 3, 'O', 'u', 'sword', 'Destroy an enemy unit with 4 or more attack.', { ...fate, t: 'foe', ok: (g, u) => g.atk(u) >= 4, run: (g, _m, t) => g.kill(g.find(t)) });
spell('Day of Reckoning', 6, 'OOO', 'r', 'scales', 'Destroy every unit.', { run: (g, me) => [...g.allies(me), ...foes(g, me)].forEach((u) => g.kill(u)) });
spell('Muster', 4, 'O', 'c', 'banner', 'Play a Guard in each lane.', { run: (g, me) => { g.token(me, 'guard', 1, 0); g.token(me, 'guard', 1, 1); } });
gear('Iron Mace', 2, 'O', 'c', 'mace;#dfe6ea', '', { atk: 2, hp: 2 });
gear('Oathblade', 4, 'OO', 'r', 'sword;#8fe6b0', '', { atk: 3, hp: 3, sk: ['life', 'ward'] });
arms('Hammer of Dawn', 5, 'OO', 'r', 'hammer;#ffe08a', 'When you play it, gain 3 health.', { atk: 3, hp: 6, run: (g, me) => g.heal(me, 3) });

// ---------- Tempest
unit('Frost Kit', 1, 'T', 1, 3, '', 'Beast', 'c', 'beast;cat;small;icy;#a9cdea;#f4fbff', 'When you play a spell, it gets +2 attack this turn.', { on: { cast: (g, _m, s) => g.boost(s, 2, 0) } });
unit('Snowcap Yeti', 1, 'T', 2, 1, '', 'Yeti', 'c', 'yeti;small;#e9f3fa;#5f8fbe');
unit('Storm Crow', 2, 'T', 2, 3, 'fly', 'Bird', 'c', 'bird;#34507c;#8fd0ff');
unit('Rime Mage', 2, 'T', 1, 4, 'focus', 'Mage', 'u', 'human;staff;hood;robe;icy;#3c6fae;#d8f2ff');
unit('Cloud Owl', 3, 'T', 2, 4, 'fly', 'Bird', 'c', 'bird;owl;#9db7d4;#f7fbff', 'Summon: foresee, and foresee again.', { on: { summon: (g, me) => { g.foresee(me); g.foresee(me); } } });
unit('Frostkin Warrior', 3, 'TT', 4, 5, '', 'Yeti', 'c', 'yeti;axe;#cfe3f2;#4a78a8');
unit('Rime Wolf', 3, 'T', 3, 3, 'fate', 'Beast', 'c', 'beast;wolf;icy;#8fb4d8;#eaf7ff', 'Summon: stun an enemy unit.', { t: 'foe', on: { summon: (g, _m, _s, _x, t) => g.stun(g.find(t)) } });
unit('Rain Shaman', 3, 'T', 2, 5, '', 'Mage', 'u', 'human;staff;mask;#3a6a94;#8fe0d0', 'When you play a spell, it gets +1/+1.', { on: { cast: (g, _m, s) => g.buff(s, 1, 1) } });
unit('Thunderbird', 4, 'TT', 4, 5, 'fly fate', 'Bird', 'c', 'bird;storm;#2f5fae;#ffe27a');
unit('Glacier Golem', 5, 'T', 5, 7, 'guard fate', 'Golem', 'c', 'golem;icy;#8fc0e4;#e9fbff');
unit('Storm Drake', 5, 'TT', 5, 5, 'fly ward', 'Dragon', 'r', 'dragon;storm;#2d62b8;#a8ecff');
unit('Tidecaller', 4, 'TT', 4, 4, '', 'Mage', 'u', 'human;staff;robe;beard;#2f7f9c;#d9f7f0', "Summon: return an enemy unit to its owner's hand.", { t: 'foe', on: { summon: (g, _m, _s, _x, t) => g.bounce(g.find(t)) } });
unit('Deep Kraken', 7, 'TTT', 8, 8, '', 'Beast', 'r', 'kraken;#2c5f8c;#7fe0d8', 'Summon: stun each enemy unit.', { on: { summon: (g, me) => foes(g, me).forEach((u) => g.stun(u)) } });
unit('Skysinger', 4, 'TT', 3, 5, 'fly fate', 'Spirit', 'u', 'human;harp;winged;#5a8fd0;#f2f6ff');
unit('Eirun, Storm Queen', 6, 'TTT', 5, 6, 'fly', 'Mage', 'l', 'human;staff;crown;winged;storm;robe;#2a58b0;#bfeaff', 'When you play a spell, deal 2 damage to a random enemy.', { on: { cast: (g, me) => { const u = g.pick([undefined, ...foes(g, me)]); if (u) g.unitDmg(u, 2); else g.hurt(foe(me), 2); } } });
unit('Rime King', 6, 'TTT', 6, 6, 'ward', 'Yeti', 'l', 'yeti;big;crown;axe;icy;#dcecf7;#4f8fd0', 'At the start of your turn, stun the strongest enemy unit.', { on: { turn: (g, me) => g.stun(g.top(foe(me))) } });
spell('Snowball', 1, 'T', 'c', 'snow', 'Deal 2 damage to a unit.', { ...fate, t: 'unit', run: (g, _m, t) => g.bolt(t, 2, true) });
spell('Lightning Strike', 3, 'TT', 'u', 'bolt', 'Deal 5 damage to a unit.', { ...fate, t: 'unit', run: (g, _m, t) => g.bolt(t, 5, true) });
curse('Permafrost', 2, 'T', 'c', 'ice', 'The cursed unit cannot attack, or stand as a Guard.', { t: 'foe', sk: ['frozen'] });
spell('Unweave', 2, 'TT', 'u', 'thread', 'Silence an enemy unit and stun it.', { ...fate, t: 'foe', run: (g, _m, t) => { const u = g.find(t); g.silence(u); g.stun(u); } });
spell('Deep Study', 3, 'T', 'c', 'book', 'Draw 2 cards.', { run: (g, me) => g.draw(me, 2) });
spell('Hailstorm', 4, 'TT', 'r', 'storm', 'Deal 3 damage to each enemy unit in a lane, and stun those that live.', { t: 'lane', run: (g, me, t) => g.at(foe(me), L(t)).forEach((u) => { g.unitDmg(u, 3, true); if (g.hp(u) > 0) g.stun(u); }) });
spell('Frogskin', 3, 'TT', 'r', 'frog', 'Turn a unit into a 1/1 Frog.', { t: 'foe', run: (g, _m, t) => g.morph(g.find(t), 'frog') });
relic('Storm Totem', 2, 'TT', 'r', 'totem', 'When you play a spell, play a 1/1 Wisp with Flying.', { on: { cast: (g, me) => g.token(me, 'wisp') } });

// ---------- Dusk
unit('Needle Spider', 1, 'D', 1, 1, 'deadly', 'Spider', 'c', 'spider;small;#3a2a4c;#c46aff');
unit('Dusk Bat', 2, 'D', 2, 3, 'fly life', 'Beast', 'c', 'bird;bat;#4a3560;#d47aff');
unit('Alley Knife', 2, 'D', 3, 2, 'sneak', 'Rogue', 'c', 'human;daggers;hood;#3b2f4e;#b9a6d6');
unit('Grave Robber', 3, 'D', 2, 3, '', 'Rogue', 'c', 'human;lantern;hat;#4b4438;#9ad07a', 'Summon: return a unit from your void to your hand.', { t: 'void', on: { summon: (g, me, _s, _x, t) => t && g.revive(me, t) } });
unit('Shade Initiate', 2, 'DD', 3, 2, 'life', 'Shade', 'u', 'human;scythe;hood;robe;#2e2440;#b07bea');
unit('Night Raven', 1, 'D', 1, 2, 'fly', 'Bird', 'c', 'bird;small;#241f36;#8f6ad0');
unit('Executioner', 4, 'DD', 3, 4, 'fate', 'Rogue', 'u', 'human;axe;mask;big;#33283f;#c04a6a', 'Summon: an enemy unit gets -3/-3 this turn.', { t: 'foe', on: { summon: (g, _m, _s, _x, t) => g.boost(g.find(t), -3, -3) } });
unit('Blood Count', 5, 'DD', 4, 4, 'fly life', 'Vampire', 'r', 'human;rapier;cape;winged;#2a1a30;#d8344e');
unit('Hungry Ghoul', 2, 'D', 2, 3, '', 'Undead', 'c', 'human;claws;wrapped;#6f8a62;#3c2a44', 'When another unit of yours dies, it gets +1/+1.', { on: { fallen: (g, _m, s) => g.buff(s, 1, 1) } });
unit('Cutpurse', 3, 'D', 4, 3, '', 'Rogue', 'c', 'human;daggers;mask;cape;#46355c;#e8c66a', 'When it hits the enemy player, draw a card.', { on: { breach: (g, me) => g.draw(me) } });
unit('Bone Colossus', 6, 'DD', 4, 4, '', 'Undead', 'u', 'golem;bone;#d9cfb8;#8a5fd0', 'Summon: gets +1/+1 for each unit in your void, up to 5.', { on: { summon: (g, me, s) => { const n = Math.min(5, g.sides[me].void.filter((c) => CARDS[c.id].kind === 'unit').length); if (n) g.buff(s, n, n); } } });
unit('Night Hag', 4, 'D', 3, 6, '', 'Witch', 'u', 'human;staff;hat;robe;#3a2a52;#8fe07a', 'At the start of your turn, the enemy player loses 1 health and you gain 1.', { on: { turn: (g, me) => { g.hurt(foe(me), 1); g.heal(me, 1); } } });
unit('Silent Hunter', 4, 'DD', 4, 4, 'hunter', 'Rogue', 'u', 'human;bow;hood;cape;#2c2a40;#9fb8d8');
unit('Dread Wyrm', 7, 'DDD', 7, 6, 'fly', 'Dragon', 'r', 'dragon;big;bone;#3a2450;#c77aff', 'Last word: destroy a random enemy unit.', { on: { death: (g, me) => g.kill(g.pick(foes(g, me))) } });
unit('Morrow, the Last Door', 5, 'DDD', 4, 5, '', 'Shade', 'l', 'human;scythe;hood;robe;big;#1d1630;#cfa8ff', 'When any other unit dies, the enemy player loses 1 health and you gain 1.', { on: { anydeath: (g, me) => { g.hurt(foe(me), 1); g.heal(me, 1); } } });
unit('Veyra, Queen of Knives', 4, 'DDD', 3, 3, 'sneak', 'Rogue', 'l', 'human;daggers;crown;cape;#3a1c4e;#ff7ab8', 'When she hits the enemy player, draw a card and they discard one.', { on: { breach: (g, me) => { g.draw(me); g.discard(foe(me)); } } });
spell('Snuff Out', 2, 'D', 'c', 'candle', 'A unit gets -3/-3 this turn.', { ...fate, t: 'unit', run: (g, _m, t) => g.boost(g.find(t), -3, -3) });
spell('Last Breath', 4, 'DD', 'u', 'skull', 'Destroy a unit.', { ...fate, t: 'foe', run: (g, _m, t) => g.kill(g.find(t)) });
spell('Blood Price', 1, 'D', 'c', 'heart', 'Destroy a unit of yours. Draw 2 cards.', { t: 'ally', run: (g, me, t) => { g.kill(g.find(t)); g.draw(me, 2); } });
spell('Pickpocket', 2, 'D', 'c', 'hand', 'The enemy player discards a random card. Draw a card.', { run: (g, me) => { g.discard(foe(me)); g.draw(me); } });
spell('Rise Again', 4, 'DD', 'r', 'coffin', 'Play a unit from your void for free.', { t: 'void', run: (g, me, t) => g.revive(me, t, true) });
curse('Withering', 3, 'D', 'c', 'thorns', 'The cursed unit has -3/-2.', { t: 'foe', atk: -3, hp: -2 });
gear("Leech's Kiss", 3, 'D', 'u', 'daggers;#d05aff', '', { atk: 2, hp: 1, sk: ['life'] });
spell('Black Plague', 5, 'DDD', 'r', 'rat', 'Each enemy unit gets -2/-2 for good.', { run: (g, me) => foes(g, me).forEach((u) => g.buff(u, -2, -2)) });

// ---------- two marks
unit('Kiln Priest', 3, 'ES', 3, 3, '', 'Mage', 'u', 'human;staff;robe;fire;#c97a2c;#ffe08a', 'Surge: deal 1 damage to the enemy player.', { on: { surge: (g, me) => g.hurt(foe(me), 1) } });
unit('Sunforged Titan', 5, 'EESS', 6, 6, 'reckless over', 'Giant', 'r', 'golem;big;fire;crown;#b8802f;#ffcf4a');
spell('Fossil Fire', 3, 'ES', 'u', 'fossil', 'Deal 4 damage to a unit. Your power grows by 1.', { ...fate, t: 'foe', run: (g, me, t) => { g.bolt(t, 4, true); g.ramp(me); } });
unit('Red Templar', 3, 'EO', 3, 2, 'quick ward', 'Knight', 'u', 'human;sword;helm;cape;#b5382c;#e8e2d0');
unit('Forge Marshal', 4, 'EEOO', 3, 3, 'quick rally3', 'Knight', 'r', 'human;hammer;crown;big;#8f4a2c;#7fd09a');
spell('Battle Hymn', 3, 'EO', 'u', 'horn', 'Your units get +1/+1 and Quickdraw this turn.', { run: (g, me) => g.allies(me).forEach((u) => g.boost(u, 1, 1, ['quick'])) });
unit('Storm Raider', 3, 'ET', 3, 1, 'fly charge', 'Raider', 'u', 'bird;rider;storm;#b84a34;#7cc6ff');
unit('Steam Djinn', 4, 'ET', 4, 4, '', 'Spirit', 'r', 'spirit;big;#e89a7a;#d8f2ff', 'When you play a spell, deal 1 damage to a random enemy unit and to the enemy player.', { on: { cast: (g, me) => { g.unitDmg(g.pick(foes(g, me)), 1); g.hurt(foe(me), 1); } } });
spell('Frostfire', 4, 'ET', 'u', 'frostfire', 'Deal 3 damage to any target. Draw a card.', { ...fate, t: 'any', run: (g, me, t) => { g.bolt(t, 3, true); g.draw(me); } });
unit('Ash Hound', 2, 'ED', 3, 1, 'charge', 'Beast', 'u', 'beast;wolf;fire;#3a2430;#ff5a3a', 'Last word: deal 1 damage to the enemy player.', { on: { death: (g, me) => g.hurt(foe(me), 1) } });
unit('Cinder Reaper', 5, 'EEDD', 5, 5, 'charge life', 'Shade', 'r', 'human;scythe;hood;fire;cape;#2e1a26;#ff6a3c');
spell('Burnt Offering', 2, 'ED', 'u', 'altar', 'Destroy a unit of yours. Deal 5 damage to any target.', { t: 'ally', t2: 'any', run: (g, _m, t, _s, t2) => { g.kill(g.find(t)); g.bolt(t2 ?? 0, 5, true); } });
unit('Dawn Warden', 3, 'SO', 3, 4, 'guard', 'Sentinel', 'u', 'human;spear;shield;helm;sunny;#c9a24a;#6fc48a');
unit('Temple Lion', 4, 'SO', 4, 4, 'fate ward', 'Beast', 'r', 'beast;lion;armor;#e3bd68;#4f9a70');
unit('Solar Bishop', 5, 'SSOO', 3, 6, '', 'Mage', 'r', 'human;staff;crown;robe;sunny;big;#f0dfae;#4faa70', 'When you gain health, it gets +1/+1. Summon: gain 4 health.', { on: { heal: (g, _m, s) => g.buff(s, 1, 1), summon: (g, me) => g.heal(me, 4) } });
unit('Rainmaker Djinn', 3, 'ST', 2, 5, '', 'Spirit', 'u', 'spirit;#5fc0c8;#ffe9ae', 'Surge: foresee, and it gets +1 attack.', { on: { surge: (g, me, s) => { g.foresee(me); g.buff(s, 1, 0); } } });
unit('Thunder Lizard', 5, 'ST', 5, 5, 'echo', 'Beast', 'r', 'beast;lizard;big;storm;#4f8a9c;#ffd860');
spell('Long Memory', 5, 'ST', 'u', 'eye', 'Draw 3 cards. Gain 3 health.', { run: (g, me) => { g.draw(me, 3); g.heal(me, 3); } });
unit('Tomb Jackal', 2, 'SD', 2, 3, '', 'Undead', 'u', 'beast;wolf;bone;#c9b88a;#7f5ad0', 'Last word: play a Mummy.', { on: { death: (g, me) => g.token(me, 'mummy') } });
unit('Scarab Lord', 4, 'SSDD', 4, 5, 'deadly', 'Insect', 'r', 'beetle;big;crown;#2f5a6a;#f2c14a');
spell('Grave Bloom', 3, 'SD', 'u', 'flower', 'Return a unit from your void to your hand. A random unit of yours gets +2/+2.', { t: 'void', run: (g, me, t) => { g.revive(me, t); g.buff(g.pick(g.allies(me)), 2, 2); } });
unit('Frost Paladin', 3, 'OT', 3, 2, 'ward', 'Knight', 'u', 'human;hammer;helm;icy;cape;#5a90c8;#eaf4f0', 'When it attacks, stun the strongest enemy unit in this lane.', { on: { attack: (g, me, s) => g.stun(g.top(foe(me), s.lane)) } });
unit('Sky Captain', 4, 'OT', 3, 3, 'fly', 'Knight', 'r', 'human;rapier;hat;winged;cape;#3a6fb0;#8fe0a8', 'Your other units with Flying have +1/+1.', { aura: (_g, s, u) => u.own === s.own && u.uid !== s.uid && !u.mute && (CARDS[u.id].sk ?? []).includes('fly') ? { a: 1, h: 1 } : undefined });
spell('Aegis of Clouds', 3, 'OT', 'u', 'feather', 'Your units gain Ward. Draw a card.', { ...fate, run: (g, me) => { g.allies(me).forEach((u) => g.shield(u)); g.draw(me); } });
unit('Fallen Knight', 3, 'OD', 3, 3, 'life', 'Knight', 'u', 'human;sword;helm;cape;#33283f;#7fc79a');
unit('Crimson Confessor', 4, 'OODD', 3, 4, 'fly', 'Vampire', 'r', 'human;book;winged;robe;#5a1f34;#f0e2c0', 'When another unit of yours dies, it gets +1/+1 and you gain 1 health.', { on: { fallen: (g, me, s) => { g.buff(s, 1, 1); g.heal(me, 1); } } });
spell('Last Rites', 3, 'OD', 'u', 'candle', 'Destroy a unit that costs 3 or less. Gain 3 health.', { ...fate, t: 'foe', ok: (_g, u) => CARDS[u.id].cost <= 3, run: (g, me, t) => { g.kill(g.find(t)); g.heal(me, 3); } });
unit('Night Siren', 3, 'TD', 3, 4, 'sneak', 'Spirit', 'u', 'human;harp;robe;#2f4a80;#d89aff', 'When she hits the enemy player, foresee.', { on: { breach: (g, me) => g.foresee(me) } });
unit('Fog Leviathan', 6, 'TTDD', 6, 6, 'fate sneak', 'Serpent', 'r', 'serpent;big;finned;#3a4a78;#b9a6ff');
spell('Whisper Away', 3, 'TD', 'u', 'mask', "Return a unit to its owner's hand. Then its owner discards a random card.", { ...fate, t: 'foe', run: (g, me, t) => { g.bounce(g.find(t)); g.discard(foe(me)); } });

// ---------- the second set
unit('Torch Runner', 1, 'E', 1, 1, 'charge', 'Raider', 'c', 'human;orb;small;fire;#c4512e;#ffcf6a');
unit('Cinder Fox', 2, 'E', 3, 1, 'hunter', 'Beast', 'c', 'beast;wolf;small;fire;#d9632e;#ffe0a0');
unit('Fire Eater', 2, 'EE', 2, 2, '', 'Raider', 'c', 'human;orb;plume;big;#a83a4a;#ffb84a', 'When it attacks, it gets +1 attack for good.', { on: { attack: (g, _m, s) => g.buff(s, 1, 0) } });
unit('Wall Breaker', 3, 'E', 3, 3, '', 'Ogre', 'c', 'human;hammer;big;helm;#7a4a36;#d98a4a', 'Summon: deal 3 damage to an enemy Guard.', { t: 'foe', ok: (g, u) => g.has(u, 'guard'), on: { summon: (g, _m, _s, _x, t) => t && g.bolt(t, 3) } });
unit('Ember Juggler', 3, 'E', 2, 3, '', 'Raider', 'u', 'human;orb;hat;#b83a3a;#ffd86a', 'Summon: deal 1 damage to each enemy unit in this lane.', { on: { summon: (g, me, s) => g.at(foe(me), s.lane).forEach((u) => g.unitDmg(u, 1)) } });
unit('Rage Drummer', 4, 'EE', 2, 4, '', 'Raider', 'u', 'human;drum;big;horns;#7a2a22;#ff9a4a', 'Your other units in this lane have +2 attack.', { aura: (g, s, u) => near(g, s, u) ? { a: 2 } : undefined });
unit('Cave Salamander', 4, 'E', 4, 3, 'quick fate', 'Beast', 'c', 'beast;lizard;fire;#3a2a2c;#ff7a2c');
unit('Volcano Boar', 5, 'EE', 5, 3, 'charge over', 'Beast', 'u', 'beast;boar;fire;armor;#5a2a22;#ff8a3a');
unit('Berserk Chieftain', 5, 'EE', 4, 5, '', 'Raider', 'r', 'human;twin;big;beard;horns;#a03a24;#e8c08a', 'When it destroys a unit, it is ready to attack again.', { on: { slay: (g, _m, s) => g.ready(s) } });
unit('Korrag, Heart of the Mountain', 8, 'EEE', 7, 8, 'over', 'Giant', 'l', 'golem;big;fire;crown;#2c1c20;#ff4a1a', 'Summon: deal 4 damage to each other unit in this lane.', { on: { summon: (g, me, s) => [...g.at(foe(me), s.lane), ...g.at(me, s.lane)].forEach((u) => u !== s && g.unitDmg(u, 4)) } });
spell('Whetstone', 1, 'E', 'c', 'mace;#ffb04a', 'A unit of yours gets +2 attack for good.', { t: 'ally', run: (g, _m, t) => g.buff(g.find(t), 2, 0) });
spell('Scorched Earth', 3, 'E', 'c', 'altar', 'Deal 2 damage to each unit in a lane, then play a Cinderling there.', { ...fate, t: 'lane', run: (g, me, t) => { [...g.at(foe(me), L(t)), ...g.at(me, L(t))].forEach((u) => g.unitDmg(u, 2, true)); g.token(me, 'cinderling', 1, L(t)); } });
spell('Eruption', 7, 'EEE', 'r', 'meteor', 'Deal 6 damage to each enemy unit in a lane and 3 to the enemy player.', { t: 'lane', run: (g, me, t) => { g.at(foe(me), L(t)).forEach((u) => g.unitDmg(u, 6, true)); g.hurt(foe(me), 3); } });
gear('Burning Whip', 3, 'E', 'u', 'daggers;#ff8a3a', '', { atk: 2, hp: 1, sk: ['quick'] });

unit('Sand Sprite', 1, 'S', 1, 1, '', 'Spirit', 'c', 'spirit;small;#e0b860;#fff0c0', 'Last word: gain 3 health.', { on: { death: (g, me) => g.heal(me, 3) } });
unit('Shell Turtle', 2, 'S', 1, 5, 'guard', 'Beast', 'c', 'tortoise;#6f8a5a;#d8b060');
unit('Caravan Master', 3, 'S', 3, 3, '', 'Nomad', 'u', 'human;whip;hat;beard;#8a5a34;#f0d090', 'Summon: your power grows by 1.', { on: { summon: (g, me) => g.ramp(me) } });
unit('Thornback', 3, 'S', 3, 5, 'regen fate', 'Beast', 'c', 'beast;lizard;armor;#7a8a4a;#d8c07a');
unit('Scarab Keeper', 3, 'S', 2, 2, '', 'Nomad', 'c', 'human;staff;hood;#4a7a70;#e8c25a', 'Summon: play a Scarab in each lane.', { on: { summon: (g, me) => { g.token(me, 'scarab', 1, 0); g.token(me, 'scarab', 1, 1); } } });
unit('Sandstorm Rider', 4, 'S', 4, 5, '', 'Nomad', 'c', 'beast;stag;rider;#b08a50;#5a9a9a', 'Summon: move an enemy unit to the other lane.', { t: 'foe', on: { summon: (g, _m, _s, _x, t) => g.shift(g.find(t)) } });
unit('Sunscale Basilisk', 4, 'SS', 2, 5, 'guard deadly', 'Serpent', 'r', 'serpent;hood;big;#c9a83a;#4a9a5a');
unit('Oracle of Noon', 5, 'SS', 4, 4, '', 'Mage', 'r', 'human;book;crown;robe;sunny;#e8c878;#fff6d0', 'Summon: draw a card. If you have 8 or more power, draw 2 instead.', { on: { summon: (g, me) => g.draw(me, g.sides[me].max >= 8 ? 2 : 1) } });
unit('Patient Colossus', 6, 'S', 6, 8, 'guard', 'Sentinel', 'c', 'golem;big;#b89a6a;#7fd0a0');
unit('Sethra, the Buried Sun', 7, 'SSS', 6, 7, 'guard regen', 'Serpent', 'l', 'serpent;big;hood;crown;#e0b040;#ff9a3a', 'Surge: deal 2 damage to each enemy unit in this lane.', { on: { surge: (g, me, s) => g.at(foe(me), s.lane).forEach((u) => g.unitDmg(u, 2)) } });
spell('Shifting Sands', 1, 'S', 'c', 'wave', 'Move a unit to the other lane. Foresee.', { t: 'unit', run: (g, me, t) => { g.shift(g.find(t)); g.foresee(me); } });
spell('Swallowed Whole', 4, 'SS', 'u', 'gate', 'Destroy an enemy unit that costs 5 or more.', { ...fate, t: 'foe', ok: (_g, u) => CARDS[u.id].cost >= 5, run: (g, _m, t) => g.kill(g.find(t)) });
spell('Rich Harvest', 3, 'SS', 'u', 'tree', 'Your power grows by 2. Gain 2 health.', { run: (g, me) => { g.ramp(me, 2); g.heal(me, 2); } });
relic('Bronze Sundial', 3, 'SS', 'r', 'sun', 'Surge: if you hold 3 cards or fewer, draw a card.', { on: { surge: (g, me) => { if (g.sides[me].hand.length <= 3) g.draw(me); } } });

unit('Gate Watch', 1, 'O', 1, 3, 'guard', 'Soldier', 'c', 'human;spear;shield;small;#5a7a8a;#e8d8a0');
unit('Recruiter', 3, 'O', 2, 2, '', 'Soldier', 'c', 'human;banner;hat;#8a4a3a;#f0e0b0', 'Summon: play a Guard in this lane.', { on: { summon: (g, me) => g.token(me, 'guard') } });
unit('Cloud Charger', 3, 'O', 3, 2, 'fly', 'Knight', 'c', 'beast;stag;winged;#f0ece0;#a8c8e0');
unit('Living Wall', 3, 'O', 0, 7, 'guard', 'Sentinel', 'c', 'golem;#8a9488;#6fd08a');
unit('War Priest', 4, 'O', 3, 4, '', 'Mage', 'c', 'human;mace;robe;helm;#e0d8c0;#4faa70', 'Summon: your other units heal fully, and you gain 2 health.', { on: { summon: (g, me, s) => { g.allies(me, s).forEach((u) => g.mend(u)); g.heal(me, 2); } } });
unit('Royal Lancer', 4, 'OO', 4, 3, 'over hunter', 'Knight', 'u', 'beast;stag;rider;armor;#d8d0c0;#3f8a5c');
unit('Hall Champion', 4, 'OO', 3, 3, 'fate', 'Knight', 'u', 'human;axe;helm;big;cape;#4a8a6a;#e0c070', 'Summon: gets +1/+1 for each other unit you have.', { on: { summon: (g, me, s) => { const n = g.allies(me, s).length; if (n) g.buff(s, n, n); } } });
unit('Sworn Shield', 5, 'O', 3, 6, 'guard ward fate', 'Knight', 'c', 'human;sword;shield;helm;big;#3a6a58;#c8d8e0');
unit('Blademaster', 5, 'OO', 4, 3, 'quick ward', 'Knight', 'r', 'human;rapier;cape;plume;#2a6a4a;#f0e0c0');
unit('Maren, the Unbroken', 6, 'OOO', 3, 6, 'guard regen', 'Knight', 'l', 'human;hammer;shield;crown;big;cape;#3f7a5a;#ffe6a0', 'When another unit of yours dies, she gets +2/+2.', { on: { fallen: (g, _m, s) => g.buff(s, 2, 2) } });
spell('Hold the Line', 3, 'O', 'c', 'shield', 'Your units in a lane get +1/+2 and Guard for good.', { ...fate, t: 'lane', run: (g, me, t) => g.at(me, L(t)).forEach((u) => { g.buff(u, 1, 2, ['guard']); u.hid = false; }) });
spell('Bell of Judgment', 4, 'OO', 'u', 'horn', 'Stun each enemy unit in a lane. Gain 1 health for each.', { ...fate, t: 'lane', run: (g, me, t) => { const l = g.at(foe(me), L(t)); l.forEach((u) => g.stun(u)); g.heal(me, l.length); } });
spell('Raise the Host', 5, 'OO', 'r', 'banner', 'Your units get +2/+2.', { run: (g, me) => g.allies(me).forEach((u) => g.buff(u, 2, 2)) });
gear('Tower Shield', 3, 'O', 'c', 'shield;#c8d8e0', '', { atk: 1, hp: 4, sk: ['guard'] });

unit('Hail Imp', 2, 'T', 2, 3, '', 'Imp', 'c', 'human;small;horns;icy;#6fa8d8;#e8f8ff', 'When you play a spell, deal 1 damage to a random enemy unit.', { on: { cast: (g, me) => g.unitDmg(g.pick(foes(g, me)), 1) } });
unit('Snow Leopard', 2, 'T', 3, 3, 'hunter', 'Beast', 'c', 'beast;cat;#e0e8f0;#5a7aa0');
unit('Wind Dancer', 3, 'T', 3, 4, '', 'Spirit', 'c', 'human;daggers;plume;#6ac0d0;#f0ffff', 'Summon: move a unit to the other lane.', { t: 'unit', on: { summon: (g, _m, _s, _x, t) => g.shift(g.find(t)) } });
unit('Gale Falcon', 3, 'T', 3, 2, 'fly charge', 'Bird', 'u', 'bird;storm;small;#a8c0d8;#ffffff');
unit('Storm Archer', 3, 'T', 2, 3, '', 'Mage', 'c', 'human;bow;hood;#3a5a9a;#ffe27a', 'Summon: deal 2 damage to a unit.', { t: 'foe', on: { summon: (g, _m, _s, _x, t) => t && g.bolt(t, 2) } });
unit('Weather Witch', 3, 'T', 3, 5, '', 'Witch', 'u', 'human;staff;hat;robe;storm;#3a5a80;#c0e8ff', 'Your spells cost 1 less.', { thrift: true });
unit('Mirror Mage', 4, 'TT', 4, 4, '', 'Mage', 'r', 'human;orb;mask;robe;icy;#8ab8e0;#e0f0ff', "Summon: get a copy of the next card in the enemy's deck.", { on: { summon: (g, me) => { const c = g.sides[foe(me)].deck[0]; if (c) g.gain(me, c.id); } } });
unit('Frozen Giant', 5, 'T', 8, 8, '', 'Giant', 'c', 'golem;big;icy;#6a90b8;#c8f0ff', 'Summon: it is stunned.', { on: { summon: (_g, _m, s) => { s.stun = 2; s.tired = true; } } });
unit('Sea Serpent', 5, 'TT', 6, 6, '', 'Serpent', 'u', 'serpent;finned;big;#2a7a9a;#a0f0e0', 'When it destroys a unit, draw a card.', { on: { slay: (g, me) => g.draw(me) } });
unit('Ondara, the Drowned Bell', 5, 'TTT', 4, 5, 'ward', 'Spirit', 'l', 'human;harp;crown;robe;icy;#2a8a9a;#d0fff0', 'Surge: get a Snowball. It costs 1 less.', { on: { surge: (g, me) => g.toHand(me, { ...g.make('snowball'), c: -1 }) } });
spell('Quick Study', 1, 'T', 'c', 'scroll', 'Draw a card, then foresee.', { run: (g, me) => { g.draw(me); g.foresee(me); } });
spell('Sudden Gust', 2, 'T', 'c', 'feather', 'Deal 3 damage to an enemy unit, then move it to the other lane.', { ...fate, t: 'foe', run: (g, _m, t) => { g.bolt(t, 3, true); g.shift(g.find(t)); } });
spell('Blizzard', 5, 'TTT', 'r', 'snow', 'Deal 2 damage to each enemy unit and stun them all.', { run: (g, me) => foes(g, me).forEach((u) => { g.unitDmg(u, 2, true); if (g.hp(u) > 0) g.stun(u); }) });
relic('Lightning Rod', 3, 'T', 'u', 'spear;#8fd8ff', 'Surge: deal 1 damage to a random enemy unit.', { on: { surge: (g, me) => g.unitDmg(g.pick(foes(g, me)), 1) } });

unit('Black Cat', 1, 'D', 2, 1, 'sneak', 'Beast', 'c', 'beast;cat;small;#221c2e;#d8ff7a');
unit('Poisoner', 3, 'D', 2, 4, '', 'Rogue', 'c', 'human;orb;hood;#2f4a3a;#a0ff7a', 'Summon: an enemy unit gets -1/-1 for good.', { t: 'foe', on: { summon: (g, _m, _s, _x, t) => g.buff(g.find(t), -1, -1) } });
unit('Bone Archer', 3, 'D', 3, 4, 'quick', 'Undead', 'c', 'human;bow;wrapped;#d8ccb0;#8a5fd0');
unit('Vampire Thrall', 3, 'D', 3, 5, 'life fate', 'Vampire', 'c', 'human;claws;cape;#4a1f30;#e87a8a');
unit('Crypt Keeper', 3, 'D', 2, 3, '', 'Undead', 'u', 'human;lantern;hood;beard;#3a3a48;#a07aff', 'Last word: return a random other unit from your void to your hand.', { on: { death: (g, me, s) => { const c = g.pick(g.sides[me].void.filter((x) => x.uid !== s.uid && CARDS[x.id].kind === 'unit')); if (c) g.revive(me, c.uid); } } });
unit('Rotting Boar', 4, 'D', 4, 4, '', 'Undead', 'c', 'beast;boar;bone;#5a6a4a;#c0a0e0', 'Last word: play a Mummy.', { on: { death: (g, me) => g.token(me, 'mummy') } });
unit('Mist Stalker', 4, 'D', 3, 4, '', 'Shade', 'u', 'beast;wolf;big;storm;#2a2440;#b08aff', 'While in the Mist, it has +1/+1 and Deadly.', { aura: (_g, s, u) => u.uid === s.uid && u.lane === 1 ? { a: 1, h: 1, sk: ['deadly'] } : undefined });
unit('Soul Broker', 4, 'DD', 3, 4, '', 'Witch', 'u', 'human;book;hood;robe;#4a2a5a;#ff9ad0', 'Summon: destroy another unit of yours to draw 2 cards.', { t: 'ally', on: { summon: (g, me, _s, _x, t) => { if (t) { g.kill(g.find(t)); g.draw(me, 2); } } } });
unit('Tomb Titan', 8, 'DD', 7, 7, 'guard', 'Undead', 'r', 'golem;big;bone;crown;#c8bc9a;#9a5aff', 'Summon: play two Mummies in this lane.', { on: { summon: (g, me) => g.token(me, 'mummy', 2) } });
unit('Ozrel, the King Below', 7, 'DDD', 5, 6, '', 'Undead', 'l', 'human;axe;crown;cape;wrapped;big;#8a7f6a;#b060ff', 'At the start of your turn, play a random unit from your void.', { on: { turn: (g, me) => { const c = g.pick(g.sides[me].void.filter((x) => CARDS[x.id].kind === 'unit' && x.id !== 'ozrel')); if (c) g.revive(me, c.uid, true); } } });
spell('Shadow Step', 1, 'D', 'c', 'mask', 'A unit of yours gets +2/+1 and moves to the other lane.', { ...fate, t: 'ally', run: (g, _m, t) => { const u = g.find(t); g.buff(u, 2, 1); g.shift(u); } });
spell('Drain Life', 2, 'D', 'u', 'heart', 'Deal 3 damage to any target. Gain 3 health.', { ...fate, t: 'any', run: (g, me, t) => { g.bolt(t, 3, true); g.heal(me, 3); } });
spell('Mass Grave', 6, 'DD', 'r', 'coffin', 'Destroy every unit in a lane.', { t: 'lane', run: (g, me, t) => [...g.at(foe(me), L(t)), ...g.at(me, L(t))].forEach((u) => g.kill(u)) });
gear('Grave Knife', 3, 'D', 'u', 'daggers;#8aff9a', '', { atk: 1, hp: 1, sk: ['deadly'] });

unit('Furnace Rhino', 4, 'ES', 3, 5, '', 'Beast', 'u', 'beast;rhino;fire;#8a5030;#ffc04a', 'Surge: it gets +1 attack.', { on: { surge: (g, _m, s) => g.buff(s, 1, 0) } });
spell('Sun Flare', 5, 'ES', 'r', 'sun', 'Deal 3 damage to each enemy unit. Your power grows by 1.', { ...fate, run: (g, me) => { foes(g, me).forEach((u) => g.unitDmg(u, 3, true)); g.ramp(me); } });
unit('Banner Captain', 3, 'EO', 2, 3, '', 'Knight', 'r', 'human;banner;plume;cape;#b04a30;#7fd09a', 'Your other units in this lane have +1/+1.', { aura: (g, s, u) => near(g, s, u) ? { a: 1, h: 1 } : undefined });
spell('Once More', 3, 'EO', 'u', 'fist', 'A unit of yours gets +2/+2 and is ready to attack.', { t: 'ally', run: (g, _m, t) => { const u = g.find(t); g.buff(u, 2, 2); g.ready(u); } });
unit('Cinder Kite', 2, 'ET', 2, 2, 'fly', 'Bird', 'u', 'bird;fire;small;#d86a4a;#9ad8ff', 'Last word: deal 2 damage to a random enemy unit.', { on: { death: (g, me) => g.unitDmg(g.pick(foes(g, me)), 2) } });
unit('Thunder Drummer', 4, 'ET', 3, 4, '', 'Raider', 'r', 'human;drum;storm;horns;#8a4a5a;#9ae0ff', 'When you play a spell, your units get +1 attack this turn.', { on: { cast: (g, me) => g.allies(me).forEach((u) => g.boost(u, 1, 0)) } });
unit('Blood Duelist', 3, 'ED', 5, 4, '', 'Rogue', 'u', 'human;rapier;mask;cape;#8a1f30;#ffb08a', 'When it attacks, you lose 1 health.', { on: { attack: (g, me) => g.hurt(me, 1) } });
unit('Bonfire Fiend', 5, 'ED', 5, 5, '', 'Shade', 'r', 'spirit;big;#ff7a4a;#a04aff', 'When another unit of yours dies, deal 2 damage to the enemy player.', { on: { fallen: (g, me) => g.hurt(foe(me), 2) } });
unit('Gilded Sentry', 4, 'SO', 3, 6, 'guard fate', 'Sentinel', 'u', 'golem;crown;#e0c070;#6fe0a0', 'Surge: gain 1 health.', { on: { surge: (g, me) => g.heal(me, 1) } });
unit('Elder of the Dawn', 6, 'SO', 4, 6, '', 'Mage', 'r', 'human;staff;beard;crown;robe;sunny;#f0e8d0;#e0b84a', 'Summon: your other units heal fully and get +1/+2. Gain 3 health.', { on: { summon: (g, me, s) => { g.allies(me, s).forEach((u) => { g.mend(u); g.buff(u, 1, 2); }); g.heal(me, 3); } } });
unit('River Drake', 5, 'ST', 4, 6, 'fly', 'Dragon', 'u', 'dragon;#3f9a8a;#f0dc9a', 'Summon: foresee.', { on: { summon: (g, me) => g.foresee(me) } });
spell('Monsoon', 6, 'ST', 'r', 'wave', "Return each enemy unit in a lane to its owner's hand. Draw a card.", { t: 'lane', run: (g, me, t) => { g.at(foe(me), L(t)).forEach((u) => g.bounce(u)); g.draw(me); } });
unit('Dust Viper', 2, 'SD', 2, 1, 'deadly', 'Serpent', 'u', 'serpent;#a08a5a;#b07bea', 'Last word: foresee.', { on: { death: (g, me) => g.foresee(me) } });
unit('Sand Lich', 6, 'SD', 4, 4, '', 'Undead', 'r', 'human;staff;crown;wrapped;cape;#c8b080;#a060ff', 'Summon: play a random unit that costs 4 or less from your void.', { on: { summon: (g, me) => { const c = g.pick(g.sides[me].void.filter((x) => CARDS[x.id].kind === 'unit' && CARDS[x.id].cost <= 4)); if (c) g.revive(me, c.uid, true); } } });
unit('Storm Lancer', 4, 'OT', 4, 2, 'fly quick', 'Knight', 'r', 'bird;rider;storm;big;#d8e8f8;#4a8ad8');
spell('Frozen Oath', 2, 'OT', 'u', 'ice', 'Stun an enemy unit. Your strongest unit gains Ward.', { ...fate, t: 'foe', run: (g, me, t) => { g.stun(g.find(t)); g.shield(g.top(me)); } });
unit('Grim Bailiff', 4, 'OD', 3, 4, 'guard fate', 'Knight', 'u', 'human;axe;hood;shield;big;#3a3a44;#8fc0a0', 'Last word: a random enemy unit gets -2/-2 for good.', { on: { death: (g, me) => g.buff(g.pick(foes(g, me)), -2, -2) } });
spell('Oath Broken', 6, 'OD', 'r', 'chain', 'Destroy an enemy unit. Play a Guard in each lane.', { t: 'foe', run: (g, me, t) => { g.kill(g.find(t)); g.token(me, 'guard', 1, 0); g.token(me, 'guard', 1, 1); } });
unit('Mist Weaver', 3, 'TD', 2, 5, '', 'Witch', 'u', 'human;orb;hat;robe;#4a4a80;#c0a8ff', 'At the start of your turn, a random enemy unit gets -1 attack for good.', { on: { turn: (g, me) => g.buff(g.pick(foes(g, me)), -1, 0) } });
unit('Drowned Choir', 5, 'TD', 5, 5, '', 'Spirit', 'r', 'spirit;big;#4a7ab0;#d0b0ff', 'Your units in the Mist have +1/+1.', { aura: (_g, s, u) => u.own === s.own && u.lane === 1 ? { a: 1, h: 1 } : undefined });

/** Cards a player can own and put in a deck. */
export const POOL: Def[] = Object.values(CARDS).filter((d) => !d.token);
/** The words on a card, skills first. */
export function words(c: { id: string; sk?: Skill[] }): { skills: Skill[]; text: string; lead: string } { const d = CARDS[c.id]; return { skills: [...new Set([...(d.sk ?? []).filter((k) => k !== 'frozen'), ...(c.sk ?? [])])], text: d.text, lead: { unit: d.tribe, spell: 'Spell', gear: 'Weapon', arms: 'Hero weapon', relic: 'Relic', curse: 'Curse' }[d.kind] }; }
export type { Card };
