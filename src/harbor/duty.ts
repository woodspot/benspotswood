// What every job besides police work has in common, so the game can run any of them the same way.
import type { Mark, Prompt, Report } from './game';
import type { Task } from './rescue';
import type { Inputs } from './traffic';

/** One or two meters in the corner of the screen. */
export interface Meters { a: string; b: string; p: number; hot?: boolean; c: string; d: string; q: number; hot2?: boolean }
export interface Duty {
  c: { merit: number; day: number }; /** What the player drives, in words. */ rides: string; /** What is said when it is brought to where the player stands. */ brought: string; /** Something being done by hand, with the marker. */ task: Task | null; /** Too busy for the shift to end. */ busy: boolean; /** Keep the flashing lights on after arriving. */ lit: boolean;
  tick(dt: number, i: Inputs): void; prompt(): Prompt | null; marks(): Mark[]; report(): Report; hint(touch: boolean): string; tap(): void; swap(): void; ready(x: number, z: number): void; short(x: number, z: number): number; meters(): Meters | null;
}
