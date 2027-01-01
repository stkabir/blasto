// Jefes. Cada uno se entrega como una lista de piezas (cuadros) que el juego combina y anima.
// Miran hacia el jugador (abajo), salvo la Serpiente: sus piezas apuntan a +Y y el juego las gira.
import * as THREE from 'three';
import { Model, glow, metal, type Pt } from './kit.js';
import { rock, type RockSpec } from './rocks.js';

export interface BossSheet {
  size: number;
  half: number;
  tilt?: number;
  /** Luz cenital para piezas que giran en el juego. */
  flat?: boolean;
  bloom?: number;
  frames: (() => THREE.Object3D)[];
}

const dark = (c: string, rough = 0.42) => metal(c, { rough, metal: 0.82 });

/** Jefe Alien: platillo de placas con anillo giratorio, garras al frente y un solo ojo. */
function saucer(): BossSheet {
  const RING = 12;
  const build = (turn: number) => {
    const M = new Model();
    const hull = dark('#33242c'), plate = dark('#553a42', 0.36), deep = metal('#150d12', { panels: false, rough: 0.6 });
    const red = glow('#ff3b30'), amber = glow('#ffb020');
    M.ellipsoid(0, 0, -0.05, 0.86, 0.86, 0.2, hull);
    // Garras delanteras: dan la silueta y señalan hacia dónde dispara.
    M.plates([[0.14, -0.72], [0.46, -0.82], [0.5, -1.02], [0.3, -1.3], [0.34, -1.02], [0.12, -0.9]], -0.08, 0.14, plate, 0.035);
    M.plates([[0.9, -0.1], [1.06, -0.4], [0.92, -0.86], [0.9, -0.5], [0.76, -0.4]], -0.06, 0.12, plate, 0.03);
    // Anillo giratorio (simetría de 60°: bastan los cuadros de un sexto de vuelta).
    const ring = new Model();
    const arc = (r0: number, r1: number, a0: number, a1: number): Pt[] => {
      const p: Pt[] = [];
      for (let i = 0; i <= 6; i++) { const a = a0 + ((a1 - a0) * i) / 6; p.push([Math.cos(a) * r1, Math.sin(a) * r1]); }
      for (let i = 6; i >= 0; i--) { const a = a0 + ((a1 - a0) * i) / 6; p.push([Math.cos(a) * r0, Math.sin(a) * r0]); }
      return p;
    };
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2, w = Math.PI / 6;
      ring.plate(arc(0.74, 1.02, a - w * 0.86, a + w * 0.86), -0.02, 0.13, plate, 0.035);
      ring.ellipsoid(Math.cos(a) * 0.88, Math.sin(a) * 0.88, 0.11, 0.055, 0.055, 0.03, red);
      const b = a + w;
      ring.ellipsoid(Math.cos(b) * 0.88, Math.sin(b) * 0.88, 0.05, 0.045, 0.045, 0.03, amber);
    }
    ring.root.rotation.z = turn;
    M.root.add(ring.root);
    M.ring(0, 0, 0.06, 0.72, 0.03, deep);
    // Cubierta superior con costillas.
    M.ellipsoid(0, 0, 0.05, 0.64, 0.64, 0.2, plate);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const g = new THREE.BoxGeometry(0.26, 0.06, 0.06);
      g.translate(0.45, 0, 0.2);
      g.rotateZ(a);
      M.add(g, hull);
    }
    M.ring(0, 0, 0.2, 0.56, 0.014, red);
    // Cuenca del ojo.
    M.ring(0, 0, 0.27, 0.27, 0.06, plate);
    M.ellipsoid(0, 0, 0.24, 0.25, 0.25, 0.06, deep);
    return M.root;
  };
  const eye = () => {
    const M = new Model();
    M.ellipsoid(0, 0, 0, 0.19, 0.19, 0.1, glow('#ff2a1a', 0.8));
    M.ellipsoid(0, 0, 0.06, 0.12, 0.12, 0.08, glow('#ffc24a'));
    M.ellipsoid(0, 0, 0.13, 0.035, 0.1, 0.06, metal('#050203', { panels: false }));
    return M.root;
  };
  return { size: 256, half: 1.4, tilt: 0.6, frames: [...Array.from({ length: RING }, (_, i) => () => build((i / RING) * (Math.PI / 3))), eye] };
}

/** Nave de Asalto: fortaleza de alas hacia adelante; las torretas van aparte porque apuntan. */
function assault(): BossSheet {
  const ship = () => {
    const M = new Model();
    const hull = dark('#43365e'), plate = dark('#6f5c94', 0.36), deep = metal('#120e1a', { panels: false, rough: 0.6 });
    const steel = metal('#8d84a6', { panels: false, rough: 0.25, metal: 1 });
    const violet = glow('#b44dff'), cyan = glow('#22d3ee');
    M.plates([[0.1, 0.36], [0.5, 0.16], [0.86, 0.5], [1.18, 0.74], [1.26, 0.2], [1.08, -0.4], [0.72, -0.62], [0.1, -0.5]], -0.08, 0.12, hull, 0.04);
    M.plates([[0.2, 0.22], [0.5, 0.05], [0.84, 0.34], [1.12, 0.52], [1.16, 0.18], [1.0, -0.32], [0.7, -0.5], [0.2, -0.38]], 0.02, 0.09, plate, 0.03);
    M.plates([[0.92, 0.36], [1.08, 0.46], [1.1, 0.16], [0.98, -0.16], [0.9, 0.0]], 0.1, 0.05, hull, 0.02);
    // Filo luminoso del ala.
    M.plates([[0.56, 0.06], [0.86, 0.33], [0.85, 0.28], [0.58, 0.01]], 0.105, 0.03, violet, 0.006);
    // Fuselaje blindado, nariz de ariete.
    M.loft([[1.02, 0.05, 0.06, 0.06, 5], [0.84, 0.15, 0.12, 0.1, 5], [0.4, 0.24, 0.2, 0.12, 5], [-0.3, 0.3, 0.26, 0.14, 5], [-0.72, 0.2, 0.18, 0.12, 5]], plate, 0, 0.02, false);
    M.plate([[0.1, 0.86], [0.17, 0.5], [0.08, 0.42], [-0.08, 0.42], [-0.17, 0.5], [-0.1, 0.86]], 0.16, 0.06, hull, 0.02);
    M.plates([[0.1, -0.12], [0.24, -0.16], [0.22, -0.54], [0.1, -0.5]], 0.24, 0.06, hull, 0.02);
    M.box(0, -0.34, 0.285, 0.05, 0.34, 0.02, violet);
    // Cañón de proa.
    M.tube(0, 0.02, 0.9, 1.14, 0.075, 0.06, steel);
    M.tube(0, 0.02, 1.1, 1.18, 0.085, 0.085, deep);
    // Motores.
    M.lofts([[0.1, 0.1, 0.12, 0.08, 4], [-0.1, 0.16, 0.18, 0.1, 4], [-0.62, 0.15, 0.17, 0.1, 4]], hull, 0.5, 0.04, false);
    M.boxes(0.5, 0.1, 0.05, 0.16, 0.03, 0.1, deep);
    M.tubes(0.5, 0.04, -0.78, -0.58, 0.1, 0.13, steel);
    M.tubes(0.5, 0.04, -0.795, -0.77, 0.085, 0.085, violet);
    for (let i = 0; i < 3; i++) M.boxes(0.5, -0.16 - i * 0.12, 0.215, 0.18, 0.035, 0.02, violet);
    // Bases de torreta.
    M.ellipsoid(0.82, -0.08, 0.1, 0.17, 0.17, 0.05, deep).ellipsoid(-0.82, -0.08, 0.1, 0.17, 0.17, 0.05, deep);
    // Puente.
    M.ellipsoid(0, 0.16, 0.2, 0.12, 0.2, 0.09, deep);
    M.ellipsoid(0, 0.17, 0.215, 0.095, 0.17, 0.09, cyan);
    M.box(0, 0.17, 0.3, 0.02, 0.34, 0.03, deep);
    M.root.rotation.z = Math.PI;
    return M.root;
  };
  const turret = () => {
    const M = new Model();
    const plate = dark('#85719f', 0.34), steel = metal('#9a92b4', { panels: false, rough: 0.25, metal: 1 }), deep = metal('#120e1a', { panels: false });
    M.tubes(0.05, 0.04, 0.05, 0.36, 0.034, 0.028, steel).tubes(0.05, 0.04, 0.32, 0.4, 0.042, 0.042, deep);
    M.plate([[0.13, 0.06], [0.14, -0.1], [0.08, -0.17], [-0.08, -0.17], [-0.14, -0.1], [-0.13, 0.06], [-0.06, 0.13], [0.06, 0.13]], 0, 0.12, plate, 0.03);
    M.ellipsoid(0, -0.02, 0.12, 0.045, 0.045, 0.03, glow('#22d3ee'));
    return M.root;
  };
  return { size: 288, half: 1.45, frames: [ship, turret] };
}

const MOTHER: RockSpec = {
  color: '#ff6a14', rock: '#4a3d38', seed: 906, cut: 0.82, cuts: 26, rough: 1.25, stretch: [1, 0.98],
  veins: 0.62, veinScale: 2.1, crystals: 0, crystalLen: 0, craters: 5, maw: 0.44,
};

/** Asteroide Madre: roca con una boca de magma. Tres estados de daño. */
function mother(): BossSheet {
  return { size: 352, half: 1.35, flat: true, bloom: 0.3, frames: [0, 0.5, 1].map((d) => () => rock(MOTHER, d, 150)) };
}

/** Serpiente: cabeza, mandíbula (se refleja), vértebra, vértebra dañada y cola. Unidad = radio de la pieza. */
function serpent(): BossSheet {
  // Menos metálico que el resto: con luz cenital el metal puro sale negro.
  const shell = () => metal('#3fae8a', { rough: 0.38, metal: 0.35 }), deepG = () => metal('#1d5a48', { rough: 0.45, metal: 0.35 }), ink = () => metal('#06120e', { panels: false, rough: 0.6 });
  const bone = () => metal('#b9c7b0', { panels: false, rough: 0.4, metal: 0.25 });
  const green = () => glow('#19e39a'), gold = () => glow('#ffc933');

  const head = () => {
    const M = new Model();
    const a = shell(), b = deepG(), g = green();
    M.loft([[1.06, 0.16, 0.1, 0.08, 3], [0.78, 0.34, 0.2, 0.12, 3], [0.3, 0.62, 0.34, 0.16, 2.8], [-0.2, 0.74, 0.4, 0.18, 2.6], [-0.7, 0.5, 0.32, 0.16, 2.6], [-0.98, 0.3, 0.2, 0.14, 2.6]], b, 0, 0);
    // Ceño y hocico: placas superpuestas.
    M.plates([[0.05, 0.96], [0.2, 0.86], [0.34, 0.42], [0.2, 0.3], [0.05, 0.42]], 0.17, 0.12, a, 0.035, -0.18, 0);
    M.plates([[0.06, 0.24], [0.34, 0.2], [0.72, 0.02], [0.66, -0.42], [0.36, -0.66], [0.06, -0.5]], 0.3, 0.1, a, 0.035, 0.28, 0.06);
    M.plate([[0.05, 0.3], [0.09, -0.3], [0, -0.8], [-0.09, -0.3], [-0.05, 0.3]], 0.4, 0.09, a, 0.03);
    // Cuencas de los ojos, hundidas bajo el ceño.
    for (const s of [-1, 1]) {
      M.ellipsoid(s * 0.42, 0.3, 0.24, 0.17, 0.2, 0.1, ink());
      M.ellipsoid(s * 0.42, 0.3, 0.3, 0.11, 0.14, 0.07, gold());
      M.spike(s * 0.52, -0.42, 0.22, s * 2.62, 0.95, 0.13, bone());
      M.spike(s * 0.66, -0.06, 0.12, s * 2.1, 0.6, 0.1, bone());
      M.box(s * 0.34, -0.16, 0.5, 0.03, 0.34, 0.02, g);
    }
    return M.root;
  };
  const jaw = () => {
    const M = new Model();
    M.plate([[0, -0.12], [0.2, 0.05], [0.24, 0.45], [0.02, 0.95], [0.06, 0.5], [-0.04, 0.16]], -0.08, 0.16, deepG(), 0.04);
    for (let i = 0; i < 3; i++) M.spike(0.08 - i * 0.015, 0.24 + i * 0.17, 0.04, -1.25, 0.17, 0.045, bone());
    return M.root;
  };
  const vertebra = (hurt: boolean) => {
    const M = new Model();
    const a = hurt ? deepG() : shell(), b = deepG();
    for (const s of [-1, 1]) {
      M.spike(s * 0.62, 0.02, 0.05, s * 2.25, 0.86, 0.17, bone());
      M.spike(s * 0.6, 0.3, 0.02, s * 1.9, 0.5, 0.12, bone());
    }
    M.ellipsoid(0, 0, 0, 0.84, 0.9, 0.5, b);
    // Escamas dorsales solapadas hacia la cola.
    M.plates([[0.06, 0.78], [0.42, 0.66], [0.74, 0.2], [0.5, 0.06], [0.06, 0.2]], 0.34, 0.1, a, 0.035, 0.35, 0.06);
    if (!hurt) M.plates([[0.06, 0.1], [0.5, -0.02], [0.76, -0.14], [0.52, -0.62], [0.06, -0.7]], 0.36, 0.1, a, 0.035, 0.35, 0.06);
    else M.plates([[0.3, -0.06], [0.62, -0.2], [0.5, -0.5]], 0.3, 0.1, a, 0.03, 0.35, 0.06);
    M.ellipsoid(0, 0.02, 0.42, 0.24, 0.3, 0.1, ink());
    M.ellipsoid(0, 0.02, 0.47, hurt ? 0.2 : 0.14, hurt ? 0.26 : 0.19, 0.08, gold());
    if (hurt) {
      M.plate([[0.05, 0.1], [0.5, -0.34], [0.42, -0.4], [0, 0.0]], 0.4, 0.06, gold(), 0.01);
      M.plate([[-0.05, 0.05], [-0.44, -0.5], [-0.36, -0.54], [0, -0.05]], 0.4, 0.06, gold(), 0.01);
    } else M.boxes(0.36, -0.24, 0.5, 0.04, 0.3, 0.05, green());
    return M.root;
  };
  const tail = () => {
    const M = new Model();
    M.ellipsoid(0, 0.2, 0, 0.6, 0.66, 0.38, deepG());
    M.plates([[0.05, 0.7], [0.34, 0.5], [0.44, 0.1], [0.05, -0.3]], 0.28, 0.1, shell(), 0.03, 0.3, 0.05);
    M.plate([[0.24, -0.1], [0.46, -0.55], [0.2, -0.75], [0, -1.5], [-0.2, -0.75], [-0.46, -0.55], [-0.24, -0.1]], -0.04, 0.14, bone(), 0.05);
    M.ellipsoid(0, 0.18, 0.38, 0.1, 0.15, 0.08, gold());
    return M.root;
  };
  return { size: 176, half: 1.65, flat: true, frames: [head, jaw, () => vertebra(false), () => vertebra(true), tail] };
}

export const BOSSES: Record<string, () => BossSheet> = { horizontal: saucer, pattern: assault, asteroid_spawner: mother, serpent };
