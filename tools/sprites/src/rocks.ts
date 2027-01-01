// Asteroides: roca tallada por planos + ruido, con vetas emisivas y cristales del color del tipo.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm3, noise3, rng, voronoiEdge } from './rng.js';

export interface RockSpec {
  color: string;
  rock: string;
  seed: number;
  /** Cortes planos: más bajo = más anguloso. */
  cut: number;
  cuts: number;
  rough: number;
  stretch: [number, number];
  veins: number;
  veinScale: number;
  crystals: number;
  crystalLen: number;
  /** Cráteres lisos. */
  craters: number;
  /** Boca de magma mirando a la cámara: radio angular. */
  maw?: number;
}

const glowShader = () => new THREE.ShaderMaterial({
  vertexShader: 'attribute vec3 emis; varying vec3 e; void main(){ e = emis; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: 'varying vec3 e; void main(){ gl_FragColor = vec4(e, 1.); }',
});

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** damage: 0..1. Abre grietas incandescentes y arranca trozos del borde. */
export function rock(spec: RockSpec, damage: number, detail = 110): THREE.Group {
  const group = new THREE.Group();
  const r = rng(spec.seed);
  const dirs: [THREE.Vector3, number][] = [];
  for (let i = 0; i < spec.cuts; i++) {
    const z = r() * 2 - 1, a = r() * Math.PI * 2, s = Math.sqrt(1 - z * z);
    dirs.push([new THREE.Vector3(Math.cos(a) * s, Math.sin(a) * s, z), spec.cut + r() * (1 - spec.cut)]);
  }
  const craters: [THREE.Vector3, number][] = [];
  for (let i = 0; i < spec.craters; i++) {
    const a = r() * Math.PI * 2, rad = 0.25 + r() * 0.6;
    craters.push([new THREE.Vector3(Math.cos(a) * rad, Math.sin(a) * rad, Math.sqrt(Math.max(0.05, 1 - rad * rad))).normalize(), 0.16 + r() * 0.16]);
  }

  const ico = new THREE.IcosahedronGeometry(1, detail);
  ico.deleteAttribute('uv');
  ico.deleteAttribute('normal');
  const geo = mergeVertices(ico, 1e-5);
  const p = geo.attributes.position;
  const col = new Float32Array(p.count * 3), emis = new Float32Array(p.count * 3);
  const base = new THREE.Color(spec.rock), tint = new THREE.Color(spec.color);
  const hot = new THREE.Color(Math.pow(tint.r, 1.25), Math.pow(tint.g, 1.25), Math.pow(tint.b, 1.25));
  const core = tint.clone().lerp(new THREE.Color('#ffffff'), 0.35);
  const c = new THREE.Color();
  const v = new THREE.Vector3();
  const sd = spec.seed;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    let rad = 1.05;
    for (const [n, d] of dirs) {
      const k = v.dot(n);
      if (k > 0.01) rad = Math.min(rad, d / k);
    }
    const big = fbm3(v.x * 1.6, v.y * 1.6, v.z * 1.6, sd, 3);
    const fine = fbm3(v.x * 7, v.y * 7, v.z * 7, sd + 9, 4);
    rad += big * 0.07 * spec.rough + fine * 0.045 * spec.rough;
    let crater = 0;
    for (const [n, size] of craters) {
      const d = Math.acos(Math.min(1, v.dot(n))) / size;
      if (d < 1.35) {
        rad += d < 1 ? -0.11 * (1 - d * d) * (size / 0.25) : 0.03 * (1 - (d - 1) / 0.35);
        crater = Math.max(crater, 1 - smooth(0.6, 1.05, d));
      }
    }
    // Vetas: bordes de celdas voronoi, moduladas por ruido para que no cubran todo.
    const w = 0.18;
    const q = [v.x + noise3(v.x * 3, v.y * 3, v.z * 3, sd + 3) * w, v.y + noise3(v.x * 3, v.y * 3, v.z * 3, sd + 4) * w, v.z + noise3(v.x * 3, v.y * 3, v.z * 3, sd + 5) * w];
    const vor = voronoiEdge(q[0] * spec.veinScale, q[1] * spec.veinScale, q[2] * spec.veinScale, sd);
    const mask = smooth(-0.1, 0.25, noise3(v.x * 1.7, v.y * 1.7, v.z * 1.7, sd + 7) + spec.veins - 0.5);
    let vein = (1 - smooth(0.005, 0.05, vor.edge)) * mask;
    rad -= (1 - smooth(0, 0.13, vor.edge)) * 0.05 * Math.max(mask, damage);
    if (damage > 0) {
      const dv = voronoiEdge(q[0] * 2.3 + 11, q[1] * 2.3, q[2] * 2.3, sd + 50);
      const open = 0.045 + damage * 0.05;
      const crack = 1 - smooth(open * 0.35, open, dv.edge);
      const reach = smooth(0.75 - damage * 0.55, 0.95 - damage * 0.55, 0.5 + 0.5 * noise3(v.x * 1.3, v.y * 1.3, v.z * 1.3, sd + 60));
      rad -= crack * 0.09 * reach;
      vein = Math.max(vein, crack * reach);
      if (dv.id < damage * 0.2) rad -= 0.08 * damage * smooth(0.02, 0.2, dv.edge);
    }
    if (spec.maw) {
      const d = Math.acos(Math.min(1, v.z)) / spec.maw + noise3(v.x * 4, v.y * 4, v.z * 4, sd + 90) * 0.28;
      rad += d < 1 ? -0.3 * (1 - d * d) : 0.06 * Math.max(0, 1 - (d - 1) / 0.4);
      vein = Math.max(vein, (1 - smooth(0.3, 0.95, d)) * 0.9);
    }
    const x = v.x * rad * spec.stretch[0], y = v.y * rad * spec.stretch[1];
    p.setXYZ(i, x, y, v.z * rad * 0.9);
    const shade = 0.62 + big * 0.45 + fine * 1.1 - crater * 0.3;
    c.copy(base).multiplyScalar(Math.max(0.12, shade)).lerp(tint, 0.05 + vein * 0.3);
    col.set([c.r, c.g, c.b], i * 3);
    const e = Math.pow(vein, 1.5) * (0.6 + damage * 0.3);
    c.copy(hot).lerp(core, smooth(0.75, 1, vein) * (0.25 + damage * 0.35)).multiplyScalar(e);
    emis.set([c.r, c.g, c.b], i * 3);
  }
  geo.computeVertexNormals();
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('emis', new THREE.BufferAttribute(emis, 3));
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.12 });
  mat.userData.kind = 'solid';
  mat.userData.glowMat = glowShader();
  const body = new THREE.Mesh(geo, mat);
  body.castShadow = body.receiveShadow = true;
  group.add(body);

  // Cristales: racimos de prismas que salen de la roca.
  const cm = new THREE.MeshPhysicalMaterial({
    color: tint.clone().multiplyScalar(0.5), roughness: 0.22, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.08, flatShading: true,
    emissive: tint, emissiveIntensity: 0.05,
  });
  cm.userData.kind = 'solid';
  cm.userData.glowMat = new THREE.MeshBasicMaterial({ color: tint.clone().multiplyScalar(0.03) });
  for (let i = 0; i < spec.crystals; i++) {
    const a = (i / spec.crystals) * Math.PI * 2 + r() * 0.9, tiltK = 0.5 + r() * 0.42;
    const dir = new THREE.Vector3(Math.cos(a) * tiltK, Math.sin(a) * tiltK, Math.sqrt(1 - tiltK * tiltK));
    const shards = 2 + Math.floor(r() * 3);
    for (let s = 0; s < shards; s++) {
      const len = spec.crystalLen * (s === 0 ? 1 : 0.45 + r() * 0.35), w = len * (0.19 + r() * 0.08);
      const pts = [new THREE.Vector2(0, 0), new THREE.Vector2(w * 0.9, 0), new THREE.Vector2(w, len * 0.68), new THREE.Vector2(0, len)];
      const g = new THREE.LatheGeometry(pts, 6);
      const mesh = new THREE.Mesh(g, cm);
      const d = dir.clone().add(new THREE.Vector3((r() - 0.5) * 0.75, (r() - 0.5) * 0.75, (r() - 0.5) * 0.4).multiplyScalar(s === 0 ? 0.2 : 1)).normalize();
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
      mesh.position.set(dir.x * 0.68 * spec.stretch[0], dir.y * 0.68 * spec.stretch[1], dir.z * 0.66);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    }
  }
  return group;
}

export const ROCKS: Record<string, RockSpec> = {
  // Guijarro redondo con cráteres; casi sin cristales.
  LIGHT: { color: '#a3e635', rock: '#6f7560', seed: 110, cut: 0.9, cuts: 10, rough: 1, stretch: [1, 0.94], veins: 0.28, veinScale: 1.5, crystals: 2, crystalLen: 0.34, craters: 4 },
  // Bloque anguloso de caras grandes.
  MED: { color: '#22c55e', rock: '#4c5b50', seed: 207, cut: 0.68, cuts: 11, rough: 0.8, stretch: [1.03, 0.95], veins: 0.58, veinScale: 1.5, crystals: 3, crystalLen: 0.42, craters: 1 },
  // Astilla alargada, como hielo sucio.
  BLUE: { color: '#3b9bff', rock: '#4d5a70', seed: 318, cut: 0.64, cuts: 15, rough: 0.75, stretch: [0.92, 1.08], veins: 0.6, veinScale: 1.7, crystals: 4, crystalLen: 0.52, craters: 0 },
  // Geoda: pocas caras y cristales largos en todo el borde.
  PURPLE: { color: '#b45cff', rock: '#4f4560', seed: 405, cut: 0.72, cuts: 16, rough: 0.9, stretch: [0.95, 0.95], veins: 0.7, veinScale: 1.6, crystals: 9, crystalLen: 0.66, craters: 1 },
  RED: { color: '#ef4444', rock: '#57484a', seed: 501, cut: 0.74, cuts: 22, rough: 1.2, stretch: [1, 0.97], veins: 0.85, veinScale: 1.9, crystals: 6, crystalLen: 0.56, craters: 2 },
};
