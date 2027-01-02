// What is yours: homes, cars and a plane, and what they cost.
import { PAINTS } from './data';
import type { Career } from './game';
import { CRAFT, type PlaneId } from './hangar';
import { purse } from './shop';
import { COATS, HOMES, LOT, newOff, type HomeId, type OffCareer, type OwnId } from './trades';

export const offOf = (c: Career): OffCareer => (c.off ??= newOff());
/** Planes for sale. The rest belong to the navy, and the navy counts them. */
export const WINGS: [PlaneId, number][] = [['moth', 300], ['heron', 450], ['wren', 550], ['kite', 600], ['hornet', 750], ['comet', 1100], ['viper', 1800]];
export const TINS: [string, number][] = [...PAINTS.map(([n, c]): [string, number] => [`${n[0].toUpperCase()}${n.slice(1)}`, c]), ...Object.values(COATS).map(([n, c]): [string, number] => [n, c])];
const COLOR = 10;
export const tuneCost = (o: OffCareer, n: number): number => Math.round((60 + n * 50) * (o.perks.includes('mate') ? 0.67 : 1));
/** Citizens pay in dollars, ten to the merit. Everybody else pays with merit. */
export const till = { cash: false };
const funds = (c: Career): number => (till.cash ? Math.floor((c.cit?.cash ?? 0) / 10) : purse(c)), price = (n: number): string => (till.cash ? `$${(n * 10).toLocaleString('en-US')}` : `${n} merit`);
const spend = (c: Career, n: number): void => { if (till.cash) c.cit!.cash -= n * 10; else c.spent = (c.spent ?? 0) + n; };
const pay = (c: Career, n: number): boolean => { if (funds(c) < n) return false; spend(c, n); return true; };
/** Everything the garage page can do, as "what:which". Says whether it worked. */
export function deal(c: Career, what: string, which: string): boolean {
  const o = offOf(c), n = Number(which); if (what === 'drive') { if (!o.cars[n]) return false; o.at = n; return true; } if (what === 'car') { const L = LOT[which as OwnId]; if (!L || o.cars.length >= 8 || !pay(c, L[2])) return false; o.cars.push({ type: which as OwnId, color: which === 'taxi' ? 0xd6a21e : 0xe6e6e2, tune: 0 }); o.at = o.cars.length - 1; return true; }
  if (what === 'tune') { const q = o.cars[n]; if (!q || q.tune >= 3 || !pay(c, tuneCost(o, q.tune))) return false; q.tune++; return true; } if (what === 'paint') { const [i, k] = which.split('.').map(Number), q = o.cars[i], T = TINS[k]; if (!q || !T || q.color === T[1] || !pay(c, COLOR)) return false; q.color = T[1]; return true; }
  if (what === 'home') { const H = HOMES[which as HomeId]; if (!H) return false; if (!o.homes.includes(which as HomeId)) { if (!pay(c, H.cost)) return false; o.homes.push(which as HomeId); } o.home = which as HomeId; return true; }
  if (what === 'plane') { const w = WINGS.find(([id]) => id === which); if (!w || o.plane?.id === which) return false; const back = o.plane ? Math.round((WINGS.find(([id]) => id === o.plane!.id)?.[1] ?? 0) / 2) : 0; if (funds(c) + back < w[1]) return false; spend(c, w[1] - back); o.plane = { id: which, color: CRAFT[w[0]].color }; return true; }
  if (what === 'coat') { const T = TINS[n]; if (!o.plane || !T || o.plane.color === T[1] || !pay(c, COLOR)) return false; o.plane.color = T[1]; return true; } return false;
}
const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;
const dots = (key: string, on: number, can: boolean): string => `<div class="dots">${TINS.map(([n, c], k) => `<button data-own="${key}${k}" class="${c === on ? 'on' : ''}" ${can || c === on ? '' : 'disabled'} title="${n}" aria-label="${n}"><i style="background:${hex(c)}"></i></button>`).join('')}</div>`;
/** Homes, cars and planes, on one page. */
export function garageHtml(c: Career, back: string): string {
  const o = offOf(c), p = funds(c), dis = (n: number) => (p >= n ? '' : 'disabled');
  return `<div class="head"><h1>Home and garage</h1><button class="x" data-a="${back}" aria-label="Back">✕</button></div><p>You have ${till.cash ? `<b class="purse">${price(p)}</b> or so in the jar. These are also your cars and homes on a day off.` : `<b class="purse">${p} merit</b> to spend, from all your jobs together. Spending it never costs you a rank.`}</p>
  <h2>Your cars</h2><div class="lot">${o.cars.map((q, k) => `<div class="mine ${k === o.at ? 'on' : ''}"><div class="row"><i class="chip" style="background:${hex(q.color)}"></i><b>${LOT[q.type][0]}</b>${k === o.at ? '<em>You drive this one</em>' : `<button class="btn" data-own="drive:${k}">Drive this one</button>`}</div><small>${LOT[q.type][1]}</small>${dots(`paint:${k}.`, q.color, p >= COLOR)}<button class="btn" data-own="tune:${k}" ${q.tune >= 3 ? 'disabled' : dis(tuneCost(o, q.tune))}>${q.tune >= 3 ? 'As fast as it will ever be' : `Upgrade ${'●'.repeat(q.tune)}${'○'.repeat(3 - q.tune)}: faster, with better tires, ${price(tuneCost(o, q.tune))}`}</button></div>`).join('')}</div><p class="dim">A new color costs ${price(COLOR)}.</p>
  <h2>Buy a car</h2><div class="perks">${(Object.keys(LOT) as OwnId[]).map((k) => `<button data-own="car:${k}" ${o.cars.length >= 8 ? 'disabled' : dis(LOT[k][2])}><b>${LOT[k][0]}</b><span>${LOT[k][1]}</span><em>${price(LOT[k][2])}</em></button>`).join('')}</div>
  <h2>Homes</h2><div class="perks">${(Object.keys(HOMES) as HomeId[]).map((k) => { const have = o.homes.includes(k), at = o.home === k; return `<button data-own="home:${k}" class="${at ? 'have' : ''}" ${at ? 'disabled' : have ? '' : dis(HOMES[k].cost)}><b>${HOMES[k].name}</b><span>${HOMES[k].about}</span><em>${at ? 'You live here' : have ? 'Move back in' : price(HOMES[k].cost)}</em></button>`; }).join('')}</div>
  <h2>Your own plane</h2><p class="dim">It is parked at Skerry Field, next to Hangar Nine. Walk up to it on a day off, and fly.${o.plane ? ' Trade it in for another one, and you get half its price back.' : ''}</p>${o.plane ? dots('coat:', o.plane.color, p >= COLOR) : ''}<div class="perks">${WINGS.map(([id, n]) => { const at = o.plane?.id === id; return `<button data-own="plane:${id}" class="${at ? 'have' : ''}" ${at ? 'disabled' : dis(n - (o.plane ? Math.round((WINGS.find(([q]) => q === o.plane!.id)?.[1] ?? 0) / 2) : 0))}><b>${CRAFT[id].name}</b><span>${CRAFT[id].about}</span><em>${at ? 'Yours' : price(n)}</em></button>`; }).join('')}</div>`;
}
