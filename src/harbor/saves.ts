// The page for playing on other devices: a code to carry over, and the choice when two devices have both moved on.
import { Cloud, type Copy } from '../gfx/cloud';
import type { Career } from './game';
import { esc } from './ui';

export const cloud = new Cloud('harbor.save', 'harbor.cloud', 'harbor save');
/** Merit and shifts from every job together, to tell two saves apart. */
export const sums = (c: Career): { merit: number; shifts: number } => { const l = [c, c.rescue, c.tow, c.news, c.air, c.sea, c.off, c.cit]; return { merit: l.reduce((s, q) => s + (q?.merit ?? 0), 0), shifts: l.reduce((s, q) => s + Math.max(0, (q?.day ?? 1) - 1), 0) }; };
const count = (c: Career | null): string => { if (!c) return 'A saved game'; const s = sums(c); return `${s.shifts === 1 ? '1 shift' : `${s.shifts} shifts`} worked, ${s.merit} merit`; };
const parse = (v: string): Career | null => { try { const c = JSON.parse(v) as Career; return c?.v === 1 ? c : null; } catch { return null; } };
const ago = (t: number): string => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; };
export const linkFor = (code: string): string => `${location.origin}/harbor/#save=${code}`;
/** A code that came in with the address, as when the link is opened on a new device. */
export const invited = (): string => { const m = /[#&]save=([a-z0-9-]{6,60})/i.exec(location.hash); return m ? m[1].toLowerCase() : ''; };
const head = (t: string): string => `<div class="head"><h1>${t}</h1><button class="x" data-a="title" aria-label="Back">✕</button></div>`;

export function savesHtml(c: Career | null, note = '', typed = '', busy = false): string {
  const L = cloud.link, off = busy ? 'disabled' : '', say = `<p class="say" role="status">${esc(busy ? 'One moment...' : note || cloud.trouble)}</p>`;
  if (cloud.clash) return clashHtml(c, cloud.clash, off, say);
  if (L) return `${head('Play on other devices')}<p>This game is shared. It saves itself here and on every device that has this code:</p><p class="code">${esc(L.code)}</p><div class="btns"><button class="btn main" data-c="share">Send the link</button><button class="btn" data-c="copy">Copy the code</button><button class="btn" data-c="sync" ${off}>Update now</button></div>${say}<p class="dim">${L.at ? `Last in step ${ago(L.at)}.` : 'Not in step yet.'} On the other device, open Night Harbor, choose <b>Play on other devices</b>, and type the code. Finish on one device before you start on the next. Keep the code to yourself: anybody who has it can play your game.</p><div class="btns"><button class="btn" data-c="leave" ${off}>Stop on this device</button><button class="btn" data-c="forget" ${off}>Delete the shared copy</button></div>`;
  return `${head('Play on other devices')}${typed ? '<p>This link carries on a game from another device.</p>' : `<p>Your game saves itself on this device all the time. With a code, it follows you to your phone, tablet or another computer. No account needed.</p>${c ? `<h2>This is the device with my game</h2><div class="btns"><button class="btn main" data-c="make" ${off}>Make a code<small>${count(c)}</small></button></div>` : ''}`}<h2>${typed ? 'The code' : 'I already have a code'}</h2><form id="join"><input id="codebox" maxlength="60" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="goat-lantern-maple-7342" aria-label="Your code" value="${esc(typed)}"><button class="btn ${typed || !c ? 'main' : ''}" ${off}>Use this code</button></form>${say}${c ? '<p class="dim">If this device already has a game too, you are asked which one to keep.</p>' : ''}`;
}
function clashHtml(c: Career | null, k: Copy, off: string, say: string): string {
  return `${head('Which game do you want?')}<p>Both devices have played since they were last in step, and only one game can carry on. The other one is replaced everywhere.</p><div class="pick"><button data-c="mine" ${off}><b>The one on this device</b><span>${count(c)}</span></button><button data-c="theirs" ${off}><b>The shared one</b><span>${count(parse(k.v))}</span><em>Saved ${ago(k.t)}</em></button></div>${say}`;
}
