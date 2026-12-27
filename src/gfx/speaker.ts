// Getting sound out of phones. Every game that makes its own sound starts it here.
//  - iPhones silence web pages while the phone is on silent. That is how the owner wants it, so leave `navigator.audioSession` alone here.
//  - Sound may only start from a tap, and on iPhones the finger going down does not count: lifting it does.
//  - A call, an alarm or the lock screen stops the sound ("interrupted"), and only asking again brings it back.
const all: AudioContext[] = [];
const again = (c: AudioContext): void => { if (c.state !== 'running' && c.state !== 'closed') c.resume().catch(() => { /* not allowed yet: the next tap asks again */ }); };
let looked = 0;
/** After any tap: start whatever is not playing. Sometimes an iPhone says "running" while time stands still, so look for that too. */
function tapped(): void {
  all.forEach(again); const now = Date.now(); if (now - looked < 3000) return; looked = now;
  for (const c of all) if (c.state === 'running') { const t = c.currentTime; setTimeout(() => { if (c.state === 'running' && c.currentTime === t && !document.hidden) c.suspend().then(() => again(c), () => { /* the next tap tries again */ }); }, 600); }
}
/** A new sound engine that keeps itself going. Call it from a tap, a click or a key. */
export function speaker(): AudioContext {
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext, c = new AC();
  if (!all.length) { for (const e of ['touchend', 'pointerup', 'click', 'keydown']) addEventListener(e, tapped, { capture: true, passive: true }); document.addEventListener('visibilitychange', () => { if (!document.hidden) all.forEach(again); }); }
  all.push(c); again(c); return c;
}
/** How the sound is doing, in plain words. */
export function speaking(): string { const c = all[0]; return !c ? 'not started, tap anywhere' : c.state !== 'running' ? 'stopped by this device, tap anywhere' : 'playing. A phone on silent stays silent'; }
