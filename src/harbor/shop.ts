// Spending merit. Rank comes from everything ever earned, so buying things never takes a rank away.
import type { Career } from './game';
import { COATS, GOODS, RIGS, type GoodId, type RigId } from './trades';

/** What is left to spend, out of all the jobs together. */
export const purse = (c: Career): number => Math.max(0, c.merit + (c.rescue?.merit ?? 0) + (c.tow?.merit ?? 0) + (c.news?.merit ?? 0) + (c.air?.merit ?? 0) + (c.sea?.merit ?? 0) + (c.off?.merit ?? 0) - (c.spent ?? 0));
export const owned = (c: Career, k: string): boolean => !!c.owns?.includes(k);
/** Buy something for the station, or a paint. Says whether it worked. */
export function buy(c: Career, k: string): boolean { const cost = GOODS[k as GoodId]?.cost ?? COATS[k]?.[2]; if (cost === undefined || owned(c, k) || purse(c) < cost) return false; c.spent = (c.spent ?? 0) + cost; (c.owns ??= []).push(k); return true; }
/** Paint a vehicle in something you own. Nothing at all puts it back to how it was. */
export function paint(c: Career, rig: RigId, coat: string): boolean { if (!RIGS[rig] || (coat && !owned(c, coat))) return false; const l = c.coats ??= {}; if (coat) l[rig] = coat; else delete l[rig]; return true; }

const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;
export function shopHtml(c: Career): string {
  const p = purse(c), can = (n: number) => (p >= n ? '' : 'disabled'), groups = [...new Set(Object.values(GOODS).map((g) => g.group))], mine = Object.keys(COATS).filter((k) => owned(c, k));
  return `<div class="head"><h1>Merit shop</h1><button class="x" data-a="shifts" aria-label="Back">✕</button></div><p>You have <b class="purse">${p} merit</b> to spend, from all your jobs together. Spending it never costs you a rank.</p>${groups.map((g) => `<h2>${g}</h2><div class="perks">${(Object.keys(GOODS) as GoodId[]).filter((k) => GOODS[k].group === g).map((k) => { const o = GOODS[k], have = owned(c, k); return `<button data-buy="${k}" class="${have ? 'have' : ''}" ${have ? 'disabled' : can(o.cost)}><b>${o.name}</b><span>${o.about}</span><em>${have ? 'Yours' : `${o.cost} merit`}</em></button>`; }).join('')}</div>`).join('')}
  <h2>Paint</h2><p class="dim">Buy a color once, and use it on anything you drive or fly.</p><div class="tins">${Object.entries(COATS).map(([k, [name, color, cost]]) => `<button data-buy="${k}" class="${owned(c, k) ? 'have' : ''}" ${owned(c, k) ? 'disabled' : can(cost)}><i style="background:${hex(color)}"></i><b>${name}</b><em>${owned(c, k) ? 'Yours' : `${cost} merit`}</em></button>`).join('')}</div>
  ${mine.length ? `<div class="coats">${(Object.keys(RIGS) as RigId[]).map((r) => { const on = c.coats?.[r] ?? ''; return `<div><span>${RIGS[r][0]}</span><div>${['', ...mine].map((k) => `<button data-coat="${r}:${k}" class="${on === k ? 'on' : ''}" title="${k ? COATS[k][0] : 'As it was'}" aria-label="${RIGS[r][0]}: ${k ? COATS[k][0] : 'as it was'}"><i style="background:${hex(k ? COATS[k][1] : RIGS[r][1])}"></i></button>`).join('')}</div></div>`; }).join('')}</div>` : ''}`;
}
