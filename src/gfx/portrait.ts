// Small pictures of the 3D models, for buttons and cards. One spare renderer takes them all, then goes away.
import * as THREE from 'three';
export interface Sitter { geo: THREE.BufferGeometry; a?: number; b?: number; glow?: number; from?: [number, number, number]; fill?: number; cut?: number }
export function portraits(list: Sitter[], size = 112): string[] {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = size; const r = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true }); r.setSize(size, size, false); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 0.85; r.localClippingEnabled = true;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, 1, 0.01, 200), sun = new THREE.DirectionalLight(0xfff0d8, 3.4), rim = new THREE.DirectionalLight(0x8fc0ff, 1.6); sun.position.set(-2, 3, 2.5); rim.position.set(2, 1.5, -2.5); scene.add(sun, rim, new THREE.HemisphereLight(0xdcebff, 0x6b5a48, 1.5));
  const out = list.map(({ geo, a = 0xffffff, b = 0xffffff, glow = 0, from = [0.75, 0.62, 1], fill = 1, cut }) => {
    const g = geo.clone(), col = g.attributes.color as THREE.BufferAttribute, mask = g.attributes.aMask as THREE.BufferAttribute, A = new THREE.Color(a), B = new THREE.Color(b), c = new THREE.Color(), one = new THREE.Color(1, 1, 1), t = new THREE.Color(), arr = new Float32Array(col.count * 3);
    for (let i = 0; i < col.count; i++) { c.setRGB(col.getX(i), col.getY(i), col.getZ(i)); c.multiply(t.copy(one).lerp(A, mask.getX(i))).multiply(t.copy(one).lerp(B, mask.getY(i))); if (glow) c.multiplyScalar(1 + mask.getZ(i) * glow); arr.set([c.r, c.g, c.b], i * 3); } g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, metalness: 0.05, side: THREE.DoubleSide, clippingPlanes: cut === undefined ? null : [new THREE.Plane(new THREE.Vector3(0, 1, 0), -cut)] })); scene.add(m); g.computeBoundingBox(); if (cut !== undefined) g.boundingBox!.min.y = cut; const s = g.boundingBox!.getBoundingSphere(new THREE.Sphere()); cam.position.set(...from).normalize().multiplyScalar(s.radius / Math.sin(0.21) / fill).add(s.center); cam.lookAt(s.center); r.render(scene, cam); const url = canvas.toDataURL(); scene.remove(m); g.dispose(); m.material.dispose(); return url;
  });
  r.dispose(); r.forceContextLoss(); return out;
}
