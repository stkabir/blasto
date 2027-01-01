// Power-ups: cristales tallados que giran, y el misil.
import * as THREE from 'three';
import { Model, glow, metal } from './kit.js';
import { rng } from './rng.js';

/** Cada cara con su propio tono, como una gema tallada que refracta distinto en cada faceta. */
function facet(geo: THREE.BufferGeometry, seed: number): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const r = rng(seed), n = g.attributes.position.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i += 3) {
    const k = r() < 0.22 ? 1.9 : 0.35 + r() * 0.85;
    col.fill(k, i * 3, i * 3 + 9);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

const mat = (hex: string) => {
  const tint = new THREE.Color(hex);
  const m = new THREE.MeshPhysicalMaterial({
    color: tint.clone().multiplyScalar(0.6), roughness: 0.12, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.03,
    flatShading: true, vertexColors: true, emissive: tint, emissiveIntensity: 0.03,
  });
  m.userData.kind = 'solid';
  m.userData.glowMat = new THREE.MeshBasicMaterial({ color: tint.clone().multiplyScalar(0.012) });
  return m;
};

type Xf = { x?: number; y?: number; rot?: number; k?: number };

/** Prisma de seis caras con dos puntas desiguales. */
function shard(g: THREE.Group, m: THREE.Material, { x = 0, y = 0, rot = 0, k = 1 }: Xf): void {
  const p = [[0, -1.0], [0.3, -0.72], [0.36, 0.45], [0, 1.2]].map(([a, b]) => new THREE.Vector2(a, b));
  const mesh = new THREE.Mesh(facet(new THREE.LatheGeometry(p, 6), 3 + Math.round(x * 10)), m);
  mesh.scale.setScalar(k);
  mesh.position.set(x, y, 0);
  mesh.rotation.z = -rot;
  mesh.castShadow = mesh.receiveShadow = true;
  g.add(mesh);
}

const add = (g: THREE.Group, geo: THREE.BufferGeometry, m: THREE.Material) => {
  const mesh = new THREE.Mesh(facet(geo, 7 + g.children.length), m);
  mesh.castShadow = mesh.receiveShadow = true;
  g.add(mesh);
};

/** `swing`: se mece en vez de dar la vuelta, para que la forma plana siempre se reconozca. */
export const GEMS: Record<string, { swing: boolean; build: () => THREE.Group }> = {
  triple: {
    swing: false,
    build: () => {
      const g = new THREE.Group(), m = mat('#22d3ee');
      shard(g, m, { k: 0.95 });
      shard(g, m, { x: -0.52, y: -0.3, rot: -0.42, k: 0.66 });
      shard(g, m, { x: 0.52, y: -0.3, rot: 0.42, k: 0.66 });
      return g;
    },
  },
  rocket: {
    swing: false,
    build: () => {
      const g = new THREE.Group(), m = mat('#ffa51f');
      shard(g, m, { rot: 0.35, k: 1.05 });
      const ring = new THREE.TorusGeometry(0.62, 0.09, 4, 6);
      ring.rotateX(Math.PI / 2);
      ring.rotateZ(-0.35);
      add(g, ring, m);
      return g;
    },
  },
  shield: {
    swing: true,
    build: () => {
      const g = new THREE.Group(), m = mat('#2fe0a0');
      const p = [[0, -0.42], [0.55, -0.36], [1.05, -0.1], [1.05, 0.1], [0.55, 0.36], [0, 0.42]].map(([a, b]) => new THREE.Vector2(a, b));
      const geo = new THREE.LatheGeometry(p, 6);
      geo.rotateX(Math.PI / 2);
      geo.rotateZ(Math.PI / 6);
      add(g, geo, m);
      return g;
    },
  },
  freeze: {
    swing: true,
    build: () => {
      const g = new THREE.Group(), m = mat('#a78bfa');
      for (let i = 0; i < 3; i++) {
        const p = [[0, -1.15], [0.2, -0.62], [0.15, 0], [0.2, 0.62], [0, 1.15]].map(([a, b]) => new THREE.Vector2(a, b));
        const geo = new THREE.LatheGeometry(p, 4);
        geo.rotateZ((i / 3) * Math.PI);
        add(g, geo, m);
      }
      add(g, new THREE.OctahedronGeometry(0.46, 0), m);
      return g;
    },
  },
  life: {
    swing: true,
    build: () => {
      const g = new THREE.Group(), m = mat('#ff3b46');
      const pts = [[0, 0.48], [0.34, 0.86], [0.78, 0.8], [1.0, 0.36], [0.82, -0.14], [0, -0.98], [-0.82, -0.14], [-1.0, 0.36], [-0.78, 0.8], [-0.34, 0.86]];
      const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x * 0.72, y * 0.72)));
      const geo = new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: true, bevelSize: 0.3, bevelThickness: 0.26, bevelSegments: 1, steps: 1 });
      geo.translate(0, 0, -0.08);
      add(g, geo, m);
      return g;
    },
  },
};

/** Misil teledirigido, punta hacia +Y. */
export function missile(): THREE.Object3D {
  const M = new Model();
  const white = metal('#dfe5ec', { panels: false, rough: 0.35, metal: 0.3 }), dark = metal('#3a414d', { panels: false, rough: 0.4, metal: 0.6 });
  const red = metal('#e23b32', { panels: false, rough: 0.35, metal: 0.1 }), orange = metal('#f59e0b', { panels: false, rough: 0.4, metal: 0.1 });
  M.loft([[1.1, 0.01, 0.01, 0.01, 2], [0.92, 0.12, 0.12, 0.12, 2], [0.62, 0.22, 0.22, 0.22, 2]], red);
  M.tube(0, 0, -0.72, 0.62, 0.22, 0.22, white);
  M.tube(0, 0, 0.3, 0.42, 0.228, 0.228, dark);
  M.tube(0, 0, -0.34, -0.16, 0.23, 0.23, orange);
  M.plates([[0.2, 0.2], [0.44, 0.02], [0.42, -0.08], [0.2, 0.0]], -0.03, 0.06, orange, 0.015);
  M.plates([[0.2, -0.28], [0.62, -0.66], [0.6, -0.88], [0.2, -0.66]], -0.04, 0.08, red, 0.02);
  M.plate([[0.04, -0.28], [0.04, -0.84], [-0.04, -0.84], [-0.04, -0.28]], 0.15, 0.3, red, 0.02);
  M.tube(0, 0, -0.9, -0.7, 0.15, 0.2, dark);
  M.box(0, 0.06, 0.225, 0.05, 0.2, 0.02, glow('#ffc24a'));
  return M.root;
}
