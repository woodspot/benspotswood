// Development only: puts the camera and the clock somewhere for a picture. Removed from the finished build.
export function peek(uf: { view: any; c: any }): void {
  (window as any).shot = (s: number, x: number, d: number, hour?: number) => { const v = uf.view; document.body.classList.remove('title'); document.getElementById('sheet')!.hidden = true; v.goTo = () => {}; v.tx = x; v.ts = s; v.td = d; v.jump(); if (hour !== undefined) uf.c.t = Math.floor(uf.c.t / 1800) * 1800 + Math.floor(hour * 1800); };
}
