// Fondos: capa lejana repetible en ambos ejes (ruido periódico) y cuerpos celestes sueltos.
import * as THREE from 'three';

const NOISE = `
float h(vec2 p, float s){ p = fract(p * vec2(0.1031, 0.1030) + s * 0.1379); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13 + p.y); }
float vn(vec2 p, vec2 per, float s){
  vec2 i = floor(p), f = fract(p); f = f*f*f*(f*(f*6.-15.)+10.);
  vec2 a = mod(i, per), b = mod(i + 1., per);
  return mix(mix(h(a, s), h(vec2(b.x, a.y), s), f.x), mix(h(vec2(a.x, b.y), s), h(b, s), f.x), f.y);
}
float fbm(vec2 uv, vec2 per, float s){
  float v = 0., a = .5;
  for (int i = 0; i < 7; i++) { v += a * vn(uv * per, per, s + float(i) * 3.1); per *= 2.; a *= .52; }
  return v;
}
float ridge(vec2 uv, vec2 per, float s){
  float v = 0., a = .5;
  for (int i = 0; i < 6; i++) { float n = 1. - abs(vn(uv * per, per, s + float(i) * 5.7) * 2. - 1.); v += a * n * n; per *= 2.; a *= .5; }
  return v;
}`;

export interface SkySpec {
  base: string;
  a: string;
  b: string;
  c: string;
  seed: number;
  /** Cobertura y contraste de las nubes. */
  cover: number;
  dust: number;
  level: number;
  /** Cortinas verticales de aurora. */
  curtain?: number;
  /** Retícula de circuitos. */
  grid?: number;
}

export const SKIES: Record<string, SkySpec> = {
  nebula: { base: '#07040f', a: '#3b1a6e', b: '#a02a78', c: '#3f7fc4', seed: 11, cover: 0.5, dust: 0.9, level: 0.66 },
  starfield: { base: '#060a12', a: '#122036', b: '#1d2f4a', c: '#35506e', seed: 23, cover: 0.58, dust: 0.9, level: 0.8 },
  deep: { base: '#04050c', a: '#142a6b', b: '#4a2a80', c: '#3a78c8', seed: 37, cover: 0.52, dust: 1, level: 0.72 },
  grid: { base: '#03060c', a: '#0a2a34', b: '#3a1050', c: '#0f5a5a', seed: 41, cover: 0.56, dust: 0.6, level: 0.8, grid: 1 },
  aurora: { base: '#02090f', a: '#073036', b: '#0e5a4a', c: '#2b6f9a', seed: 53, cover: 0.55, dust: 0.5, level: 0.75, curtain: 1 },
  crimson: { base: '#0b0304', a: '#4a0d14', b: '#8f2a20', c: '#a8553a', seed: 61, cover: 0.5, dust: 1, level: 0.68 },
  inferno: { base: '#0d0402', a: '#5a1c06', b: '#b84a0c', c: '#d98a2a', seed: 79, cover: 0.53, dust: 1, level: 0.62 },
  abyss: { base: '#01030b', a: '#0a1a4a', b: '#2a1560', c: '#1f5aa0', seed: 83, cover: 0.57, dust: 1, level: 0.7 },
  paradise: { base: '#020d09', a: '#0a3d2c', b: '#1d6a4a', c: '#b09a4a', seed: 97, cover: 0.52, dust: 0.8, level: 0.66 },
};

/** Ejecuta un shader de pantalla completa (con las funciones de ruido) y lo devuelve como canvas. */
export function shade(w: number, h: number, frag: string, uniforms: Record<string, THREE.IUniform>): HTMLCanvasElement {
  const r = new THREE.WebGLRenderer({ alpha: true, preserveDrawingBuffer: true, premultipliedAlpha: false });
  r.setSize(w, h, false);
  const s = new THREE.Scene();
  const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms, transparent: true, blending: THREE.NoBlending,
    vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `precision highp float; varying vec2 v; ${NOISE} ${frag}`,
  }));
  q.frustumCulled = false;
  s.add(q);
  r.render(s, new THREE.Camera());
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.getContext('2d')!.drawImage(r.domElement, 0, 0);
  r.dispose();
  r.forceContextLoss();
  return c;
}

// Los colores se trabajan directo en sRGB: aquí mandan el tono y el contraste, no la física.
const raw = (c: string) => { const n = parseInt(c.slice(1), 16); return new THREE.Vector3((n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };

export function sky(s: SkySpec, w = 1024, h = 2048): HTMLCanvasElement {
  return shade(w, h, `
    uniform vec3 base, a, b, c; uniform float seed, cover, dust, level, curtain, grid;
    void main(){
      vec2 per = vec2(2., 4.);
      vec2 warp = vec2(fbm(v, per, seed), fbm(v, per, seed + 20.)) - .5;
      vec2 u = v + warp * vec2(.34, .17);
      float n = fbm(u, per, seed + 40.);
      float n2 = fbm(u + warp * .1, per * 2., seed + 60.);
      float fil = ridge(u, per * 2., seed + 80.);
      float cloud = smoothstep(cover - .12, cover + .34, n);
      float core = smoothstep(.46, .8, n * .55 + n2 * .5);
      vec3 col = base;
      col += a * cloud * (.35 + .65 * n2) * 1.1;
      col += b * core * cloud * (.3 + fil * .75);
      col += c * pow(fil, 3.) * smoothstep(.45, .7, n2) * .75;
      float dark = smoothstep(.5, .78, fbm(u * 1., per * vec2(3., 3.), seed + 100.)) * dust;
      col *= 1. - dark * .72;
      col *= .55 + .6 * smoothstep(.2, .8, fbm(v, per, seed + 120.));
      if (curtain > 0.) {
        // Cortinas: columnas finas que ondulan y se desvanecen hacia arriba.
        for (int i = 0; i < 2; i++) {
          float k = float(i);
          float cx = v.x + (fbm(vec2(v.y * 1., .3 + k * .4), vec2(3., 4.), seed + 7. + k) - .5) * .5;
          float line = vn(vec2(cx * 6., 1.5), vec2(6., 8.), seed + 11. + k);
          float ray = vn(vec2(cx * 90., v.y * 3.), vec2(90., 3.), seed + 13. + k);
          float band = smoothstep(.52, .8, line) * smoothstep(.35, .75, fbm(v, vec2(2., 3.), seed + 17. + k));
          col += mix(vec3(.08, .75, .5), vec3(.35, .3, .85), k * .7 + .3 * v.y * (1. - v.y)) * band * (.25 + .5 * ray) * .6;
        }
      }
      if (grid > 0.) {
        // Circuitos: tramos de una retícula encendidos al azar, con nodos.
        vec2 gp = v * vec2(16., 32.), gi = floor(gp), gf = fract(gp) - .5;
        vec2 wr = vec2(16., 32.);
        float on = step(.52, h(mod(gi, wr), seed + 1.)), on2 = step(.6, h(mod(gi, wr), seed + 2.));
        float lx = exp(-abs(gf.y) * 34.) * on, ly = exp(-abs(gf.x) * 34.) * on2;
        float node = smoothstep(.13, .07, length(gf)) * step(.8, h(mod(gi, wr), seed + 3.));
        float zone = smoothstep(.35, .7, fbm(v, vec2(3., 5.), seed + 5.));
        vec3 tone = mix(vec3(.05, .75, .7), vec3(.75, .2, .85), step(.72, h(mod(gi, wr), seed + 4.)));
        col += tone * (max(lx, ly) * .3 + node * .6) * zone;
      }
      // Polvo estelar fino.
      float st = pow(h(floor(v * vec2(1024., 2048.) / 1.), seed), 900.);
      col += st * .55;
      gl_FragColor = vec4(clamp(col * level, 0., 1.), 1.);
    }`, {
    base: { value: raw(s.base) }, a: { value: raw(s.a) }, b: { value: raw(s.b) }, c: { value: raw(s.c) },
    seed: { value: s.seed }, cover: { value: s.cover }, dust: { value: s.dust }, level: { value: s.level },
    curtain: { value: s.curtain ?? 0 }, grid: { value: s.grid ?? 0 },
  });
}

export interface PlanetSpec {
  a: string;
  b: string;
  rim: string;
  seed: number;
  /** Bandas horizontales (gigante gaseoso) frente a continentes. */
  bands: number;
  ring: number;
  lava?: number;
  /** Malla luminosa de meridianos y paralelos. */
  wire?: number;
}

export function planet(s: PlanetSpec, size = 640): HTMLCanvasElement {
  return shade(size, size, `
    uniform vec3 a, b, rim; uniform float seed, bands, ring, lava, wire;
    vec4 ringAt(vec2 p){
      vec2 q = vec2(p.x * .94 + p.y * .34, (p.y * .94 - p.x * .34) / .26);
      float d = length(q);
      float k = smoothstep(.74, .78, d) * (1. - smoothstep(.93, .96, d));
      float t = vn(vec2(d * 60., 1.), vec2(999.), seed) * .6 + vn(vec2(d * 17., 4.), vec2(999.), seed) * .5;
      return vec4(mix(a, rim, .45) * (.4 + t * .6), k * t * ring);
    }
    void main(){
      vec2 p = v * 2. - 1.;
      float R = ring > 0. ? .56 : .9;
      float d = length(p) / R;
      vec3 n = vec3(p / R, sqrt(max(0., 1. - d * d)));
      vec3 L = normalize(vec3(-.55, .62, .5));
      float lam = max(0., dot(n, L));
      vec2 q = vec2(n.x * .94 + n.y * .34, n.y * .94 - n.x * .34);
      vec2 sph = vec2(atan(q.x, n.z) / 6.283 + .5, asin(clamp(q.y, -1., 1.)) / 3.1416 + .5);
      float w = fbm(sph, vec2(6.), seed) - .5;
      float bnd = fbm(vec2(sph.x * .25 + w * .06, sph.y + w * .07), vec2(3., 14.), seed + 9.);
      float land = fbm(sph + w * .12, vec2(7.), seed + 30.);
      float t = mix(smoothstep(.4, .62, land), smoothstep(.3, .7, bnd), bands);
      vec3 col = mix(a, b, t) * (.62 + .6 * fbm(sph, vec2(24.), seed + 50.));
      float li = pow(lam, .8);
      vec3 lit = col * li * 1.25;
      float cr = pow(ridge(sph + w * .05, vec2(8.), seed + 70.), 5.) * lava;
      lit += rim * cr * 2.2;
      vec2 wq = abs(fract(sph * vec2(24., 14.)) - .5);
      lit += rim * wire * (exp(-min(wq.x * cos((sph.y - .5) * 3.1), wq.y) * 26.) * .8);
      float fr = pow(1. - n.z, 3.);
      lit += rim * fr * (.15 + lam * 1.3);
      float aa = fwidth(d) * 1.2;
      float body = 1. - smoothstep(1. - aa, 1. + aa, d);
      float halo = exp(-max(0., d - 1.) * 13.) * .5 * smoothstep(-.6, .7, dot(normalize(vec3(p, .2)), L));
      vec4 o = vec4(rim, halo * (1. - body) * (1. - smoothstep(R, .99, length(p))));
      o = mix(o, vec4(lit, 1.), body);
      if (ring > 0.) {
        vec4 rg = ringAt(p);
        float front = step(0., -(p.y * .94 - p.x * .34));
        float show = max(front, 1. - body);
        rg.a *= show; rg.rgb *= mix(1., .25, smoothstep(0., .5, dot(p, vec2(.6, -.6))) * (1. - front));
        o = vec4(mix(o.rgb * o.a, rg.rgb, rg.a), o.a + rg.a * (1. - o.a));
        o.rgb /= max(o.a, .001);
      }
      gl_FragColor = clamp(o, 0., 1.);
    }`, {
    a: { value: raw(s.a) }, b: { value: raw(s.b) }, rim: { value: raw(s.rim) }, seed: { value: s.seed },
    bands: { value: s.bands }, ring: { value: s.ring }, lava: { value: s.lava ?? 0 }, wire: { value: s.wire ?? 0 },
  });
}

export const PLANETS: Record<string, PlanetSpec> = {
  nebula: { a: '#3a2a5c', b: '#8a5a8c', rim: '#c9a0ff', seed: 4, bands: 1, ring: 1 },
  starfield: { a: '#4b5260', b: '#8d95a3', rim: '#b9cbe6', seed: 8, bands: 0, ring: 0 },
  deep: { a: '#173a86', b: '#4f8fd6', rim: '#8fc2ff', seed: 15, bands: 1, ring: 0 },
  grid: { a: '#06121a', b: '#0a2430', rim: '#2ee6d6', seed: 19, bands: 0, ring: 0, wire: 1 },
  aurora: { a: '#3d6f80', b: '#c9e6ea', rim: '#6fffd0', seed: 27, bands: 0, ring: 0 },
  crimson: { a: '#4a1512', b: '#a04a38', rim: '#ff8a70', seed: 33, bands: 1, ring: 1 },
  inferno: { a: '#1c0d08', b: '#3d1c10', rim: '#ff7a1a', seed: 45, bands: 0, ring: 0, lava: 1 },
  abyss: { a: '#02040a', b: '#060c1c', rim: '#4f7dff', seed: 51, bands: 1, ring: 1 },
  paradise: { a: '#1c6a78', b: '#4f9a4a', rim: '#bff5d0', seed: 66, bands: 0, ring: 0 },
};
