// Synthesized sounds: the engine, wind over the airframe, the stall horn and a crash.
import { speaker } from '../gfx/speaker';
let ctx: AudioContext | null = null;
let engGain: GainNode, engOsc: OscillatorNode, engOsc2: OscillatorNode, engFilter: BiquadFilterNode;
let windGain: GainNode, windFilter: BiquadFilterNode;
let hornGain: GainNode;
let master: GainNode;
let muted = localStorage.getItem('flyover.muted') === '1';

export const isMuted = () => muted;
export function setMuted(m: boolean) {
  muted = m;
  localStorage.setItem('flyover.muted', m ? '1' : '0');
  if (master) master.gain.value = m ? 0 : 0.6;
}

function noiseBuffer(c: AudioContext) {
  const b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
  const d = b.getChannelData(0);
  let last = 0;
  for (let i = 0; i < d.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; }
  return b;
}

/** Starts audio; call from a click or key press. */
export function unlock() {
  if (ctx) { void ctx.resume(); return; }
  ctx = speaker();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.6;
  master.connect(ctx.destination);

  engFilter = ctx.createBiquadFilter();
  engFilter.type = 'lowpass';
  engFilter.frequency.value = 400;
  engGain = ctx.createGain();
  engGain.gain.value = 0;
  engOsc = ctx.createOscillator();
  engOsc.type = 'sawtooth';
  engOsc2 = ctx.createOscillator();
  engOsc2.type = 'square';
  engOsc.connect(engFilter);
  engOsc2.connect(engFilter);
  engFilter.connect(engGain).connect(master);
  engOsc.start();
  engOsc2.start();

  const wind = ctx.createBufferSource();
  wind.buffer = noiseBuffer(ctx);
  wind.loop = true;
  windFilter = ctx.createBiquadFilter();
  windFilter.type = 'bandpass';
  windFilter.Q.value = 0.6;
  windGain = ctx.createGain();
  windGain.gain.value = 0;
  wind.connect(windFilter).connect(windGain).connect(master);
  wind.start();

  const horn = ctx.createOscillator();
  horn.type = 'square';
  horn.frequency.value = 520;
  hornGain = ctx.createGain();
  hornGain.gain.value = 0;
  horn.connect(hornGain).connect(master);
  horn.start();
}

/** Called every frame with the plane's state. Silences everything when paused. */
export function updateSound(on: boolean, throttle: number, airspeed: number, stall: boolean) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const rpm = on ? 700 + throttle * 1800 + airspeed * 6 : 0;
  engOsc.frequency.setTargetAtTime(Math.max(rpm, 1) / 60 * 2, t, 0.15);
  engOsc2.frequency.setTargetAtTime(Math.max(rpm, 1) / 60 * 4.02, t, 0.15);
  engFilter.frequency.setTargetAtTime(250 + throttle * 700, t, 0.2);
  engGain.gain.setTargetAtTime(on ? 0.07 + throttle * 0.1 : 0, t, 0.1);
  windFilter.frequency.setTargetAtTime(300 + airspeed * 15, t, 0.3);
  windGain.gain.setTargetAtTime(on ? Math.min(airspeed / 70, 1.2) * 0.25 : 0, t, 0.3);
  hornGain.gain.setTargetAtTime(on && stall ? 0.04 : 0, t, 0.03);
}

export function crashSound() {
  if (!ctx) return;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx);
  const g = ctx.createGain();
  const t = ctx.currentTime;
  g.gain.setValueAtTime(1.2, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 1.8);
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = 700;
  src.connect(f).connect(g).connect(master);
  src.start();
  src.stop(t + 2);
}
