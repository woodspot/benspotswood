// Which of the real human models plays each person. Hair and coat colors are clues, so they always match what the notebook says.
import type { Person } from './folk';

const WOMEN = new Set('Ada Anya Beatriz Calla Cleo Dara Edie Esme Fern Freya Greta Hana Ida Imani Ines Juno Kira Leona Lina Mabel Mara Mina Nadia Noor Odile Opal Orla Pearl Petra Rhea Rosa Sable Sana Selma Tamsin Tova Uma Vera Wanda Yara Zadie Augusta Marguerite Cornelia Agnes'.split(' ')), EITHER = new Set('Emre Kai Quinn Remy Wes'.split(' '));
/** Whether a woman plays this person. Names that could be anybody's go by the haircut. */
export const lady = (p: Person): boolean => { const n = p.name.split(/[ ,]+/); return n.some((w) => WOMEN.has(w)) || (n.some((w) => EITHER.has(w)) && p.face.cut >= 3 && !p.face.beard); };
/** For each hair color in order (black, brown, blond, red, gray), who can play it. A star means their hair is dyed for the part. */
const F = ['business-female-01 female-adult-05 female-adult-11 female-adult-09*', 'female-adult-09 female-adult-14 female-adult-15 female-adult-05*', 'female-adult-01 female-adult-04 business-female-02 female-adult-15*', 'female-adult-15* female-adult-14* female-adult-09* female-adult-05*', 'female-adult-14* female-adult-09* female-adult-05*'].map((l) => l.split(' '));
const M = ['business-male-05 male-adult-04 male-adult-10 male-adult-12 medical-male-01 male-adult-07', 'business-male-01 male-adult-02 male-adult-06 male-adult-20 construction-male-06', 'male-adult-06* male-adult-02* construction-male-06* male-adult-20*', 'male-adult-20* male-adult-06* male-adult-02* business-male-01*', 'male-adult-03 business-male-01* male-adult-07* male-adult-02*'].map((l) => l.split(' '));
const HANDS = /mechanic|welder|carpenter|baggage|deckhand/, MEDIC = /^Dr\./;
export const OFFICER = 'security-male-01', /** The model in work overalls, and the firefighter made from it. */ WORKER = 'construction-male-06', FIREMAN = 'firefighter';
export interface Role { model: string; dyed: boolean; lady: boolean }
export function role(p: Person): Role { if (p.job === 'police officer') return { model: OFFICER, dyed: false, lady: false };
  const f = lady(p), l = (f ? F : M)[p.face.hair] ?? M[0]; let s = l[(p.id * 7 + (p.id >> 3)) % l.length]; if (!f && HANDS.test(p.job)) s = `construction-male-06${p.face.hair === 1 ? '' : '*'}`; else if (!f && MEDIC.test(p.name)) s = `medical-male-01${p.face.hair === 0 ? '' : '*'}`;
  return { model: s.replace('*', ''), dyed: s.endsWith('*'), lady: f };
}
export const MODELS = [...new Set([OFFICER, ...M.flat(), ...F.flat()].map((s) => s.replace('*', '')))];
