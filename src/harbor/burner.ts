// The fire behind a jet at full power. It is a small cloud of hot gas worked out along each line of sight, so it looks right from the side and from straight behind. It only draws.
import * as THREE from 'three';

const CAP = 12, VERT = `attribute vec3 iP; varying vec3 vP, vC; varying vec3 vI;
void main() { vec3 p = position * vec3(1.0, 1.0, 8.0); vP = p; vI = iP; vC = (inverse(modelMatrix * instanceMatrix) * vec4(cameraPosition, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(p, 1.0); }`;
const FRAG = `uniform sampler2D uNoise; uniform float uTime; uniform int uSteps; varying vec3 vP, vC; varying vec3 vI;
void main() {
  vec3 d = normalize(vP - vC), a = (vec3(-1.0, -1.0, -8.0) - vC) / d, b = (vec3(1.0, 1.0, 0.0) - vC) / d, hi = max(a, b), lo = min(a, b); float near = max(0.0, max(lo.x, max(lo.y, lo.z))), far = min(hi.x, min(hi.y, hi.z)); if (far <= near) discard;
  float on = vI.x, len = mix(2.6, 7.4, on) * (0.94 + 0.06 * sin(uTime * 57.0 + vI.y * 9.0)), h = (far - near) / float(uSteps), s = near + h * fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453), thick = 0.0; vec3 sum = vec3(0.0);
  for (int k = 0; k < 40; k++) { if (k >= uSteps) break; vec3 p = vC + d * s; s += h; float t = -p.z / len; if (t > 1.0 || t < 0.0) continue;
    // Torn edges that stream backward: hardly any at the nozzle, long ragged tongues at the tail.
    float n1 = texture2D(uNoise, vec2(p.x * 0.23 + p.y * 0.17 + vI.y * 0.37, p.z * 0.07 + uTime * 1.7)).r - 0.5, n2 = texture2D(uNoise, vec2(p.y * 0.41 - p.x * 0.29 + vI.y * 0.71, p.z * 0.17 + uTime * 2.9)).r - 0.5;
    vec2 q = p.xy + vec2(n1, n2) * 0.34 * t; float r = length(q), w = 0.42 * (1.0 + 0.25 * t - 0.75 * t * t), torn = clamp(1.0 + (n1 * 2.4 + n2 * 1.8) * (0.25 + 1.7 * t), 0.0, 2.2), fade = (1.0 - t) * (1.0 - t * 0.55);
    float body = exp(-pow(r / w, 2.0) * 1.9) * fade * torn, core = exp(-pow(r / (0.27 * (1.0 - 0.8 * t)), 2.0) * 1.6) * smoothstep(0.62, 0.0, t);
    // The row of bright knots where the exhaust squeezes itself together.
    float c = -p.z / 0.92, f = fract(c) - 0.5, knot = exp(-f * f * 26.0 - pow(r / (0.19 * (1.0 - 0.7 * t)), 2.0) * 1.5) * smoothstep(0.72, 0.05, t);
    sum += (mix(vec3(1.0, 0.36, 0.07), vec3(0.95, 0.13, 0.025), smoothstep(0.1, 0.85, t)) * body * 2.3 + vec3(0.42, 0.4, 1.0) * core * 1.5 + vec3(1.0, 0.8, 0.56) * knot * 7.0) * h; thick += (body * 0.75 + core * 0.8 + knot) * h; }
  sum *= on * 0.75 + 0.25; vec3 c = sum * 2.6 / (1.0 + 0.16 * max(sum.r, sum.b)); float live = smoothstep(0.0, 0.18, on); gl_FragColor = vec4(c * live, (1.0 - exp(-thick * 0.9)) * live);
}`;

export class Burner {
  mesh: THREE.InstancedMesh; private n = 0; private info = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 3), 3);
  constructor(noise: THREE.Texture, time: { value: number }, low: boolean) {
    const g = new THREE.BoxGeometry(2, 2, 1).translate(0, 0, -0.5); g.setAttribute('iP', this.info.setUsage(THREE.DynamicDrawUsage));
    this.mesh = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uNoise: { value: noise }, uTime: time, uSteps: { value: low ? 18 : 36 } }, vertexShader: VERT, fragmentShader: FRAG }), CAP); this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; this.mesh.count = 0; this.mesh.visible = false;
  }
  /** One flame, rooted at the nozzle and pointing backward. `on` goes from 0 (just lit) to 1 (everything it has). */
  add(m: THREE.Matrix4, on: number, seed: number): void { if (this.n >= CAP) return; this.mesh.setMatrixAt(this.n, m); this.info.setXYZ(this.n++, on, seed, 0); }
  /** Call once a frame, after all the planes. */
  end(): void { this.mesh.count = this.n; this.mesh.visible = this.n > 0; if (this.n) this.mesh.instanceMatrix.needsUpdate = this.info.needsUpdate = true; this.n = 0; }
}
