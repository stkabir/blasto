// Kit de modelado: materiales, cascos por secciones (loft), placas biseladas y tubos.
// Espacio del modelo: +Y = frente de la nave, +Z = hacia la cámara, 1 unidad = radio de colisión.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from './rng.js';

/** metal/vidrio = capa base · paint = se tiñe con el color del jugador · glow = capa emisiva aditiva. */
export type Kind = 'solid' | 'paint' | 'glow';

const UV_SPAN = 4;

let panels: { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } | null = null;

/** Textura de paneles proyectada desde arriba: subdivisión recursiva con juntas oscuras, remaches y desgaste. */
function panelTextures(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  if (panels) return panels;
  const S = 2048;
  const make = () => {
    const c = document.createElement('canvas');
    c.width = c.height = S;
    return c;
  };
  const a = make(), b = make();
  const g = a.getContext('2d')!, h = b.getContext('2d')!;
  const r = rng(77);
  g.fillStyle = '#e6e6e6';
  g.fillRect(0, 0, S, S);
  h.fillStyle = '#808080';
  h.fillRect(0, 0, S, S);
  const split = (x: number, y: number, w: number, d: number, depth: number) => {
    if (depth > 0 && (w > 120 || d > 120) && !(depth < 6 && r() < 0.22)) {
      const k = 0.32 + r() * 0.36;
      if (w > d * 0.8) { split(x, y, w * k, d, depth - 1); split(x + w * k, y, w * (1 - k), d, depth - 1); }
      else { split(x, y, w, d * k, depth - 1); split(x, y + d * k, w, d * (1 - k), depth - 1); }
      return;
    }
    const v = Math.round(r() < 0.14 ? 120 + r() * 40 : 205 + r() * 45);
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(x, y, w, d);
    const e = Math.round(112 + r() * 34);
    h.fillStyle = `rgb(${e},${e},${e})`;
    h.fillRect(x, y, w, d);
    g.strokeStyle = 'rgba(0,0,0,0.5)';
    h.strokeStyle = '#000';
    g.lineWidth = h.lineWidth = 5;
    g.strokeRect(x, y, w, d);
    h.strokeRect(x, y, w, d);
    g.strokeStyle = 'rgba(255,255,255,0.3)';
    g.lineWidth = 3;
    g.beginPath(); g.moveTo(x + 5, y + d - 6); g.lineTo(x + 5, y + 5); g.lineTo(x + w - 6, y + 5); g.stroke();
    if (w > 50 && d > 50 && r() < 0.4) {
      g.fillStyle = 'rgba(0,0,0,0.45)';
      for (const [px, py] of [[10, 10], [w - 14, 10], [10, d - 14], [w - 14, d - 14]]) g.fillRect(x + px, y + py, 5, 5);
    }
    if (w > 40 && d > 40 && r() < 0.16) {
      // Rejilla de ventilación.
      g.fillStyle = 'rgba(0,0,0,0.6)';
      h.fillStyle = '#202020';
      for (let i = 0; i < 4; i++) {
        g.fillRect(x + w * 0.22, y + d * (0.24 + i * 0.15), w * 0.56, d * 0.07);
        h.fillRect(x + w * 0.22, y + d * (0.24 + i * 0.15), w * 0.56, d * 0.07);
      }
    }
  };
  // Simétrica respecto al eje central, como una nave de verdad.
  split(S / 2, 0, S / 2, S, 10);
  for (const [c, k] of [[a, g], [b, h]] as const) {
    k.save();
    k.translate(S, 0);
    k.scale(-1, 1);
    k.drawImage(c, S / 2, 0, S / 2, S, S / 2, 0, S / 2, S);
    k.restore();
  }
  const tex = (c: HTMLCanvasElement, srgb: boolean) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  panels = { map: tex(a, true), bump: tex(b, false) };
  return panels;
}

function tag<T extends THREE.Material>(m: T, kind: Kind): T {
  m.userData.kind = kind;
  return m;
}

export function metal(color: string, opts: { rough?: number; metal?: number; panels?: boolean; bump?: number } = {}): THREE.MeshStandardMaterial {
  const p = opts.panels === false ? null : panelTextures();
  return tag(new THREE.MeshStandardMaterial({
    color, roughness: opts.rough ?? 0.42, metalness: opts.metal ?? 0.75,
    map: p?.map ?? null, bumpMap: p?.bump ?? null, bumpScale: opts.bump ?? 1.2,
  }), 'solid');
}

/** Pintura: blanca aquí; el juego la multiplica por el color elegido. */
export function paint(level = 0.82): THREE.MeshPhysicalMaterial {
  const p = panelTextures();
  return tag(new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(level, level, level), roughness: 0.5, metalness: 0,
    clearcoat: 0.7, clearcoatRoughness: 0.25, map: p.map, bumpMap: p.bump, bumpScale: 0.8,
  }), 'paint');
}

export function glass(color = '#0b2036'): THREE.MeshPhysicalMaterial {
  return tag(new THREE.MeshPhysicalMaterial({
    color, roughness: 0.06, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.03,
  }), 'solid');
}

export function glow(color = '#ffffff', power = 1): THREE.MeshBasicMaterial {
  const m = tag(new THREE.MeshBasicMaterial({ color }), 'glow');
  m.color.multiplyScalar(power);
  return m;
}

function planarUv(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.attributes.position;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    uv[i * 2] = p.getX(i) / UV_SPAN + 0.5;
    uv[i * 2 + 1] = p.getY(i) / UV_SPAN + 0.5;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

export type Pt = [number, number];
export const mirror = (pts: Pt[]): Pt[] => pts.map(([x, y]) => [-x, y] as Pt).reverse();

export class Model {
  root = new THREE.Group();

  add(g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D = this.root): THREE.Mesh {
    const mesh = new THREE.Mesh(planarUv(g), m);
    mesh.castShadow = mesh.receiveShadow = m.userData.kind !== 'glow';
    parent.add(mesh);
    return mesh;
  }

  /** Placa biselada a partir de un contorno. z = cara inferior. */
  plate(pts: Pt[], z: number, h: number, m: THREE.Material, bevel = 0.03, tf?: THREE.Matrix4): this {
    const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
    const b = Math.min(bevel, h * 0.49);
    const g = new THREE.ExtrudeGeometry(s, {
      depth: Math.max(0.001, h - b * 2), bevelEnabled: b > 0, bevelSize: b, bevelOffset: -b, bevelThickness: b, bevelSegments: 2, steps: 1, curveSegments: 24,
    });
    g.translate(0, 0, z + b);
    if (tf) g.applyMatrix4(tf);
    this.add(g, m);
    return this;
  }

  /** Placa a ambos lados del eje. `tilt`: diedro en radianes alrededor del eje Y en x = pivot. */
  plates(pts: Pt[], z: number, h: number, m: THREE.Material, bevel = 0.03, tilt = 0, pivot = 0): this {
    const mk = (side: number) => {
      const t = new THREE.Matrix4().makeTranslation(side * pivot, 0, 0);
      t.multiply(new THREE.Matrix4().makeRotationY(-side * tilt));
      return t.multiply(new THREE.Matrix4().makeTranslation(-side * pivot, 0, 0));
    };
    this.plate(pts, z, h, m, bevel, tilt ? mk(1) : undefined);
    this.plate(mirror(pts), z, h, m, bevel, tilt ? mk(-1) : undefined);
    return this;
  }

  /**
   * Casco por secciones a lo largo de Y: [y, semiancho, alto superior, alto inferior, exponente].
   * Exponente 2 = elipse; 4+ = caja redondeada.
   */
  loft(secs: [number, number, number, number, number][], m: THREE.Material, x = 0, z = 0, smooth = true): this {
    const R = 40, sub = smooth ? 7 : 1;
    const rows: number[][] = [];
    const cr = (a: number, b: number, c: number, d: number, t: number) =>
      0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
    for (let i = 0; i < secs.length - 1; i++) {
      const p0 = secs[Math.max(0, i - 1)], p1 = secs[i], p2 = secs[i + 1], p3 = secs[Math.min(secs.length - 1, i + 2)];
      for (let s = 0; s < sub; s++) {
        const t = s / sub;
        rows.push(p1.map((_, k) => (smooth ? Math.max(k === 0 ? -99 : 0.0005, cr(p0[k], p1[k], p2[k], p3[k], t)) : p1[k])));
      }
    }
    rows.push([...secs[secs.length - 1]]);
    const pos: number[] = [], idx: number[] = [];
    for (const [y, w, top, bot, e] of rows) {
      for (let j = 0; j < R; j++) {
        const a = (j / R) * Math.PI * 2;
        const c = Math.cos(a), s = Math.sin(a);
        const px = Math.sign(c) * Math.pow(Math.abs(c), 2 / e) * w;
        const pz = Math.sign(s) * Math.pow(Math.abs(s), 2 / e) * (s >= 0 ? top : bot);
        pos.push(x + px, y, z + pz);
      }
    }
    // Orientación de caras según la dirección en la que avanzan las secciones.
    const up = rows[rows.length - 1][0] > rows[0][0];
    const tri = (a: number, b: number, c: number) => (up ? idx.push(a, c, b) : idx.push(a, b, c));
    for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < R; j++) {
      const a = i * R + j, b = i * R + ((j + 1) % R), c = a + R, d = b + R;
      tri(a, b, c);
      tri(b, d, c);
    }
    for (const [row, flip] of [[0, false], [rows.length - 1, true]] as [number, boolean][]) {
      const center = pos.length / 3;
      pos.push(x, rows[row][0], z);
      for (let j = 0; j < R; j++) {
        const a = row * R + j, b = row * R + ((j + 1) % R);
        flip ? tri(center, a, b) : tri(center, b, a);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    this.add(g, m);
    return this;
  }

  lofts(secs: [number, number, number, number, number][], m: THREE.Material, x: number, z = 0, smooth = true): this {
    return this.loft(secs, m, x, z, smooth).loft(secs, m, -x, z, smooth);
  }

  /** Tubo a lo largo de Y (cañones, toberas). */
  tube(x: number, z: number, y0: number, y1: number, r0: number, r1: number, m: THREE.Material): this {
    const g = new THREE.CylinderGeometry(r1, r0, y1 - y0, 20, 1);
    g.translate(x, (y0 + y1) / 2, z);
    this.add(g, m);
    return this;
  }

  tubes(x: number, z: number, y0: number, y1: number, r0: number, r1: number, m: THREE.Material): this {
    return this.tube(x, z, y0, y1, r0, r1, m).tube(-x, z, y0, y1, r0, r1, m);
  }

  ellipsoid(x: number, y: number, z: number, rx: number, ry: number, rz: number, m: THREE.Material): this {
    const g = new THREE.SphereGeometry(1, 32, 20);
    g.scale(rx, ry, rz);
    g.translate(x, y, z);
    this.add(g, m);
    return this;
  }

  /** Púa que apunta en el plano XY. `angle` desde +Y hacia +X. */
  spike(x: number, y: number, z: number, angle: number, len: number, r: number, m: THREE.Material): this {
    const g = new THREE.ConeGeometry(r, len, 7);
    g.translate(0, len / 2, 0);
    g.rotateZ(-angle);
    g.translate(x, y, z);
    this.add(g, m);
    return this;
  }

  box(x: number, y: number, z: number, w: number, d: number, h: number, m: THREE.Material): this {
    const g = new THREE.BoxGeometry(w, d, h);
    g.translate(x, y, z);
    this.add(g, m);
    return this;
  }

  boxes(x: number, y: number, z: number, w: number, d: number, h: number, m: THREE.Material): this {
    return this.box(x, y, z, w, d, h, m).box(-x, y, z, w, d, h, m);
  }

  ring(x: number, y: number, z: number, r: number, t: number, m: THREE.Material, flat = true): this {
    const g = new THREE.TorusGeometry(r, t, 12, 48);
    if (!flat) g.rotateX(Math.PI / 2);
    g.translate(x, y, z);
    this.add(g, m);
    return this;
  }
}

export { mergeVertices };
