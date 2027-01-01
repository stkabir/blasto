// Las 6 naves del jugador. Unidad = radio de colisión; +Y = proa.
import { Model, glass, glow, metal, paint, type Pt } from './kit.js';

export interface ShipModel {
  model: Model;
  /** Toberas y puntas en coordenadas del juego (y hacia abajo), para llamas y luces. */
  engines: Pt[];
  tips: Pt[];
}

const mats = () => ({
  hull: metal('#7f8b9d', { rough: 0.34, metal: 0.8 }),
  light: metal('#c3ccd8', { rough: 0.36, metal: 0.6 }),
  dark: metal('#2a313d', { rough: 0.42, metal: 0.85 }),
  deep: metal('#12161d', { rough: 0.6, metal: 0.6, panels: false }),
  steel: metal('#7d899b', { rough: 0.25, metal: 1, panels: false }),
  paint: paint(),
  glass: glass(),
  glow: glow('#ffffff'),
  dim: glow('#9a9a9a'),
});

function interceptor(): ShipModel {
  const M = new Model();
  const m = mats();
  // Alas en flecha: larguero oscuro, placa de casco y panel pintado encima.
  M.plates([[0.1, 0.3], [0.94, -0.3], [0.94, -0.56], [0.52, -0.6], [0.1, -0.52]], -0.07, 0.09, m.dark, 0.03, 0.06, 0.1);
  M.plates([[0.12, 0.2], [0.9, -0.33], [0.9, -0.48], [0.5, -0.5], [0.12, -0.42]], 0.0, 0.07, m.hull, 0.025, 0.06, 0.1);
  M.plates([[0.3, 0.07], [0.8, -0.28], [0.8, -0.4], [0.5, -0.42], [0.3, -0.3]], 0.05, 0.045, m.paint, 0.018, 0.06, 0.1);
  // Alerones.
  M.plates([[0.2, -0.46], [0.5, -0.56], [0.5, -0.66], [0.22, -0.62]], 0.0, 0.05, m.steel, 0.015);
  // Cañones en las puntas.
  M.lofts([[0.16, 0.03, 0.03, 0.03, 2], [0.06, 0.075, 0.08, 0.07, 3], [-0.5, 0.085, 0.09, 0.08, 3], [-0.72, 0.05, 0.05, 0.05, 2]], m.hull, 0.9, 0.02);
  M.tubes(0.9, 0.03, 0.1, 0.5, 0.032, 0.026, m.steel);
  M.tubes(0.9, 0.03, 0.44, 0.54, 0.044, 0.044, m.deep);
  M.boxes(0.9, -0.3, 0.115, 0.045, 0.22, 0.02, m.glow);
  // Fuselaje de aguja.
  M.loft([[1.16, 0.012, 0.015, 0.015, 2], [0.95, 0.055, 0.05, 0.04, 2.2], [0.55, 0.12, 0.115, 0.08, 2.4], [0.1, 0.19, 0.19, 0.12, 2.8], [-0.35, 0.215, 0.2, 0.13, 3], [-0.72, 0.17, 0.15, 0.11, 3]], m.light, 0, 0.03);
  // Franja pintada en la proa y lomo.
  M.plate([[0, 0.93], [0.045, 0.78], [0.07, 0.56], [0, 0.5], [-0.07, 0.56], [-0.045, 0.78]], 0.085, 0.06, m.paint, 0.015);
  M.plate([[0.06, -0.05], [0.085, -0.3], [0.05, -0.66], [-0.05, -0.66], [-0.085, -0.3], [-0.06, -0.05]], 0.19, 0.06, m.dark, 0.02);
  M.box(0, -0.42, 0.26, 0.03, 0.26, 0.02, m.glow);
  // Tomas de aire y motores.
  M.lofts([[0.16, 0.05, 0.08, 0.06, 4], [0.02, 0.08, 0.13, 0.08, 4], [-0.4, 0.105, 0.14, 0.1, 3], [-0.74, 0.095, 0.11, 0.1, 2.4]], m.hull, 0.235, 0.03);
  M.boxes(0.235, 0.155, 0.045, 0.08, 0.03, 0.09, m.deep);
  M.plates([[0.19, -0.04], [0.28, -0.1], [0.28, -0.36], [0.19, -0.36]], 0.155, 0.035, m.paint, 0.012);
  M.tubes(0.235, 0.03, -0.86, -0.7, 0.075, 0.098, m.steel);
  M.tubes(0.235, 0.03, -0.875, -0.85, 0.062, 0.062, m.glow);
  M.boxes(0.235, -0.56, 0.155, 0.07, 0.025, 0.02, m.dim);
  M.boxes(0.235, -0.62, 0.15, 0.07, 0.025, 0.02, m.dim);
  // Derivas inclinadas.
  M.plates([[0.35, -0.36], [0.4, -0.5], [0.4, -0.84], [0.35, -0.76]], 0.04, 0.2, m.hull, 0.015);
  // Cabina.
  M.ellipsoid(0, 0.24, 0.17, 0.088, 0.25, 0.085, m.deep);
  M.ellipsoid(0, 0.25, 0.185, 0.072, 0.22, 0.09, m.glass);
  return { model: M, engines: [[-0.235, 0.86], [0.235, 0.86]], tips: [[-0.9, -0.5], [0.9, -0.5]] };
}

/** Ala volante: una sola masa ancha, motores enterrados y borde de fuga en W. */
function wing(): ShipModel {
  const M = new Model();
  const m = mats();
  M.plates([[0, 0.8], [0.16, 0.66], [1.12, -0.42], [1.06, -0.62], [0.72, -0.5], [0.42, -0.72], [0, -0.5]], -0.08, 0.1, m.dark, 0.035, 0.05, 0);
  M.plates([[0.1, 0.62], [0.2, 0.52], [1.04, -0.42], [1.0, -0.52], [0.72, -0.4], [0.42, -0.6], [0.1, -0.42]], 0.0, 0.075, m.hull, 0.03, 0.05, 0);
  // Borde de ataque pintado, separado del casco por una junta.
  M.plates([[0.34, 0.36], [1.0, -0.38], [0.9, -0.42], [0.62, -0.18], [0.34, 0.1]], 0.06, 0.05, m.paint, 0.02, 0.05, 0);
  M.plates([[0.56, -0.28], [0.78, -0.42], [0.72, -0.48], [0.5, -0.5]], 0.06, 0.04, m.paint, 0.015, 0.05, 0);
  // Cuerpo central muy aplanado.
  M.loft([[1.0, 0.02, 0.02, 0.02, 2], [0.8, 0.1, 0.08, 0.05, 2.2], [0.4, 0.2, 0.19, 0.09, 2.5], [0, 0.26, 0.24, 0.1, 2.8], [-0.4, 0.2, 0.18, 0.1, 3], [-0.62, 0.1, 0.09, 0.07, 3]], m.light, 0, 0.02);
  // Motores enterrados con toma delantera.
  M.lofts([[0.16, 0.08, 0.07, 0.05, 4], [0.02, 0.13, 0.13, 0.06, 4], [-0.4, 0.14, 0.14, 0.08, 3.4], [-0.68, 0.11, 0.1, 0.09, 2.6]], m.hull, 0.38, 0.05);
  M.boxes(0.38, 0.145, 0.07, 0.14, 0.03, 0.07, m.deep);
  M.plates([[0.31, -0.06], [0.45, -0.06], [0.45, -0.3], [0.31, -0.3]], 0.175, 0.035, m.paint, 0.014);
  M.tubes(0.38, 0.05, -0.8, -0.64, 0.085, 0.11, m.steel);
  M.tubes(0.38, 0.05, -0.815, -0.79, 0.07, 0.07, m.glow);
  // Puntas de ala con luz y cañón corto.
  M.tubes(0.72, 0.03, -0.1, 0.2, 0.036, 0.028, m.steel);
  M.tubes(0.72, 0.03, 0.14, 0.23, 0.046, 0.046, m.deep);
  M.boxes(1.03, -0.5, 0.02, 0.03, 0.12, 0.05, m.glow);
  M.boxes(0.24, 0.3, 0.16, 0.02, 0.2, 0.02, m.dim);
  // Lomo y cabina.
  M.plate([[0.07, -0.08], [0.1, -0.3], [0.05, -0.56], [-0.05, -0.56], [-0.1, -0.3], [-0.07, -0.08]], 0.2, 0.07, m.dark, 0.02);
  M.box(0, -0.34, 0.275, 0.035, 0.22, 0.02, m.glow);
  M.ellipsoid(0, 0.3, 0.17, 0.125, 0.25, 0.1, m.deep);
  M.ellipsoid(0, 0.31, 0.185, 0.104, 0.22, 0.11, m.glass);
  return { model: M, engines: [[-0.38, 0.8], [0.38, 0.8]], tips: [[-1.05, 0.5], [1.05, 0.5]] };
}

/** Arco de creciente entre dos radios; ángulos medidos desde la popa. */
function arc(r0: number, r1: number, a0: number, a1: number, dy: number, n = 14): Pt[] {
  const out: Pt[] = [], inn: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    out.push([Math.sin(a) * r1, -Math.cos(a) * r1]);
    inn.push([Math.sin(a) * r0, -Math.cos(a) * r0 + dy]);
  }
  return [...out, ...inn.reverse()];
}

/** Creciente con los cuernos hacia adelante y la cabina suspendida en el centro. */
function crescent(): ShipModel {
  const M = new Model();
  const m = mats();
  M.plates(arc(0.74, 1.02, 0, 2.62, 0.2), -0.1, 0.12, m.dark, 0.04);
  M.plates(arc(0.73, 0.97, 0.1, 2.5, 0.19), 0.0, 0.1, m.light, 0.04);
  M.plates(arc(0.81, 0.93, 0.75, 1.5, 0.1), 0.08, 0.05, m.paint, 0.02);
  M.plates(arc(0.83, 0.93, 1.62, 2.3, 0.1), 0.08, 0.05, m.paint, 0.02);
  // Nervios emisivos por dentro del arco.
  M.plates(arc(0.72, 0.745, 0.7, 2.1, 0.17), 0.04, 0.045, m.glow, 0.008);
  // Cuernos reforzados.
  M.tubes(0.56, 0.02, 0.7, 1.06, 0.034, 0.022, m.steel);
  M.tubes(0.56, 0.02, 0.66, 0.76, 0.055, 0.05, m.deep);
  // Puente y góndola central.
  M.boxes(0.34, -0.3, 0.0, 0.5, 0.1, 0.08, m.hull);
  M.plates([[0.2, -0.02], [0.58, -0.46], [0.5, -0.6], [0.14, -0.3]], -0.02, 0.09, m.hull, 0.025);
  M.loft([[0.66, 0.02, 0.03, 0.03, 2], [0.5, 0.1, 0.09, 0.06, 2.2], [0.1, 0.2, 0.2, 0.12, 2.5], [-0.35, 0.22, 0.2, 0.13, 3], [-0.78, 0.18, 0.15, 0.12, 3.2], [-0.98, 0.13, 0.11, 0.1, 3]], m.hull, 0, 0.03);
  M.plate([[0.09, -0.24], [0.13, -0.4], [0.1, -0.74], [-0.1, -0.74], [-0.13, -0.4], [-0.09, -0.24]], 0.18, 0.06, m.paint, 0.02);
  M.box(0, -0.84, 0.17, 0.16, 0.035, 0.03, m.dim);
  // Tobera única, grande, y dos auxiliares.
  M.tube(0, 0.03, -1.1, -0.94, 0.12, 0.15, m.steel);
  M.tube(0, 0.03, -1.115, -1.09, 0.1, 0.1, m.glow);
  M.tubes(0.5, 0.0, -0.98, -0.82, 0.055, 0.075, m.steel);
  M.tubes(0.5, 0.0, -0.995, -0.97, 0.045, 0.045, m.glow);
  M.ellipsoid(0, 0.16, 0.16, 0.13, 0.23, 0.11, m.deep);
  M.ellipsoid(0, 0.17, 0.175, 0.108, 0.2, 0.12, m.glass);
  return { model: M, engines: [[-0.5, 0.98], [0, 1.1], [0.5, 0.98]], tips: [[-0.56, -1.05], [0.56, -1.05]] };
}

/** Delta agresiva: canards, tomas laterales y doble deriva inclinada. */
function raptor(): ShipModel {
  const M = new Model();
  const m = mats();
  M.plates([[0.08, 0.42], [0.3, 0.12], [1.06, -0.52], [1.0, -0.72], [0.62, -0.64], [0.46, -0.78], [0.08, -0.6]], -0.06, 0.09, m.dark, 0.03, 0.07, 0.1);
  M.plates([[0.1, 0.34], [0.3, 0.02], [0.98, -0.54], [0.95, -0.64], [0.6, -0.56], [0.44, -0.68], [0.1, -0.5]], 0.01, 0.07, m.hull, 0.025, 0.07, 0.1);
  // Zarpazos pintados, paralelos al borde de ataque.
  M.plates([[0.42, -0.04], [0.93, -0.5], [0.88, -0.56], [0.42, -0.18]], 0.06, 0.045, m.paint, 0.016, 0.07, 0.1);
  M.plates([[0.42, -0.24], [0.78, -0.54], [0.62, -0.52], [0.42, -0.4]], 0.06, 0.045, m.paint, 0.016, 0.07, 0.1);
  // Canards.
  M.plates([[0.1, 0.62], [0.46, 0.34], [0.44, 0.26], [0.12, 0.36]], 0.04, 0.05, m.paint, 0.016);
  // Fuselaje facetado.
  M.loft([[1.14, 0.015, 0.02, 0.02, 2.5], [0.9, 0.075, 0.07, 0.05, 2.8], [0.5, 0.14, 0.13, 0.08, 3], [0.1, 0.18, 0.18, 0.1, 3.4], [-0.4, 0.17, 0.17, 0.11, 3.6], [-0.78, 0.1, 0.1, 0.08, 3]], m.light, 0, 0.04);
  M.plate([[0, 1.0], [0.05, 0.8], [0.03, 0.62], [-0.03, 0.62], [-0.05, 0.8]], 0.1, 0.045, m.dark, 0.014);
  // Tomas de aire en cuña y motores pegados al cuerpo.
  M.lofts([[0.3, 0.05, 0.07, 0.06, 5], [0.16, 0.1, 0.12, 0.09, 5], [-0.3, 0.13, 0.15, 0.1, 4], [-0.76, 0.11, 0.11, 0.1, 2.6]], m.hull, 0.24, 0.03);
  M.boxes(0.25, 0.3, 0.05, 0.1, 0.03, 0.1, m.deep);
  M.tubes(0.24, 0.03, -0.92, -0.72, 0.08, 0.108, m.steel);
  M.tubes(0.24, 0.03, -0.935, -0.91, 0.066, 0.066, m.glow);
  // Derivas.
  M.plates([[0.4, -0.18], [0.44, -0.34], [0.44, -0.86], [0.39, -0.72]], 0.05, 0.26, m.paint, 0.016, -0.35, 0.4);
  // Cañones bajo el ala y luces.
  M.tubes(0.62, 0.0, -0.3, 0.12, 0.034, 0.026, m.steel);
  M.tubes(0.62, 0.0, 0.05, 0.15, 0.045, 0.045, m.deep);
  M.boxes(1.0, -0.6, 0.01, 0.03, 0.12, 0.05, m.glow);
  M.boxes(0.24, 0.02, 0.18, 0.05, 0.16, 0.02, m.glow);
  M.boxes(0.24, -0.52, 0.17, 0.09, 0.025, 0.02, m.dim);
  M.boxes(0.24, -0.58, 0.16, 0.09, 0.025, 0.02, m.dim);
  M.ellipsoid(0, 0.42, 0.15, 0.085, 0.24, 0.09, m.deep);
  M.ellipsoid(0, 0.43, 0.165, 0.07, 0.21, 0.095, m.glass);
  return { model: M, engines: [[-0.24, 0.92], [0.24, 0.92]], tips: [[-1.02, 0.6], [1.02, 0.6]] };
}

/** Cañonera: bloque blindado, dos góndolas con cañón pesado y tres motores. */
function titan(): ShipModel {
  const M = new Model();
  const m = mats();
  // Vigas que unen cuerpo y góndolas.
  M.boxes(0.5, 0.1, 0.0, 0.5, 0.14, 0.12, m.dark);
  M.boxes(0.5, -0.38, 0.0, 0.5, 0.18, 0.12, m.dark);
  M.boxes(0.5, -0.14, -0.04, 0.34, 0.3, 0.06, m.deep);
  M.boxes(0.5, -0.38, 0.065, 0.2, 0.06, 0.03, m.dim);
  // Cuerpo central escalonado.
  M.loft([[0.9, 0.1, 0.07, 0.08, 6], [0.72, 0.22, 0.14, 0.12, 6], [0.2, 0.32, 0.22, 0.14, 7], [-0.5, 0.34, 0.22, 0.15, 7], [-0.86, 0.24, 0.17, 0.14, 6]], m.hull, 0, 0.0, false);
  M.plate([[0.2, 0.3], [0.26, 0.1], [0.26, -0.42], [0.18, -0.66], [-0.18, -0.66], [-0.26, -0.42], [-0.26, 0.1], [-0.2, 0.3]], 0.2, 0.07, m.light, 0.03);
  M.plates([[0.08, -0.04], [0.2, -0.04], [0.2, -0.38], [0.08, -0.38]], 0.26, 0.05, m.paint, 0.018);
  M.plate([[0.13, 0.84], [0.17, 0.66], [-0.17, 0.66], [-0.13, 0.84]], 0.1, 0.05, m.paint, 0.018);
  // Blindaje lateral.
  M.plates([[0.3, 0.5], [0.44, 0.34], [0.44, 0.22], [0.3, 0.26]], 0.02, 0.1, m.light, 0.025);
  // Góndolas.
  M.lofts([[0.54, 0.1, 0.1, 0.09, 5], [0.38, 0.2, 0.17, 0.13, 5], [-0.56, 0.21, 0.18, 0.14, 5], [-0.78, 0.15, 0.14, 0.12, 4]], m.hull, 0.84, 0.0, false);
  M.plates([[0.72, 0.3], [0.96, 0.3], [0.98, -0.12], [0.7, -0.12]], 0.165, 0.055, m.paint, 0.022);
  M.plates([[0.72, -0.24], [0.96, -0.24], [0.94, -0.52], [0.74, -0.52]], 0.165, 0.055, m.light, 0.022);
  M.boxes(0.84, -0.18, 0.19, 0.2, 0.035, 0.03, m.glow);
  // Cañones dobles pesados.
  for (const dx of [-0.065, 0.065]) {
    M.tubes(0.84 + dx, 0.03, 0.48, 1.0, 0.04, 0.036, m.steel);
    M.tubes(0.84 + dx, 0.03, 0.94, 1.06, 0.056, 0.056, m.deep);
  }
  M.boxes(0.84, 0.64, 0.03, 0.24, 0.07, 0.13, m.dark);
  // Motores.
  M.tubes(0.84, 0.0, -0.92, -0.74, 0.11, 0.14, m.steel);
  M.tubes(0.84, 0.0, -0.935, -0.91, 0.092, 0.092, m.glow);
  M.tube(0, 0.0, -1.0, -0.82, 0.14, 0.18, m.steel);
  M.tube(0, 0.0, -1.015, -0.99, 0.115, 0.115, m.glow);
  // Cabina tipo puente.
  M.box(0, 0.44, 0.19, 0.24, 0.24, 0.07, m.deep);
  M.ellipsoid(0, 0.45, 0.2, 0.1, 0.13, 0.08, m.glass);
  return { model: M, engines: [[-0.84, 0.92], [0, 1.0], [0.84, 0.92]], tips: [[-1.04, -0.1], [1.04, -0.1]] };
}

/** Alas hacia adelante como garras, cañón central largo y cabina retrasada. */
function mantis(): ShipModel {
  const M = new Model();
  const m = mats();
  // Brazo interior y garra, con articulación entre ambos.
  M.plates([[0.1, -0.14], [0.68, 0.06], [0.82, -0.12], [0.5, -0.56], [0.12, -0.62]], -0.05, 0.1, m.dark, 0.03, 0.05, 0.1);
  M.plates([[0.14, -0.2], [0.64, -0.01], [0.72, -0.14], [0.46, -0.48], [0.14, -0.54]], 0.03, 0.07, m.hull, 0.025, 0.05, 0.1);
  M.plates([[0.62, -0.02], [0.84, 0.36], [0.86, 0.94], [1.04, 0.5], [1.08, 0.08], [0.86, -0.3], [0.7, -0.26]], -0.03, 0.12, m.light, 0.035);
  M.plates([[0.84, 0.16], [0.92, 0.4], [0.9, 0.74], [1.0, 0.44], [1.02, 0.12], [0.88, -0.14]], 0.08, 0.05, m.paint, 0.018);
  M.plates([[0.3, -0.22], [0.56, -0.12], [0.6, -0.2], [0.42, -0.42], [0.3, -0.42]], 0.085, 0.05, m.paint, 0.018, 0.05, 0.1);
  M.tubes(0.74, 0.06, -0.22, -0.06, 0.085, 0.085, m.steel);
  // Filo interior de la garra.
  M.plates([[0.78, 0.3], [0.83, 0.38], [0.84, 0.8], [0.8, 0.5]], 0.0, 0.05, m.glow, 0.008);
  // Cuerpo segmentado.
  M.loft([[0.62, 0.05, 0.06, 0.05, 3], [0.4, 0.13, 0.13, 0.09, 3], [0, 0.18, 0.2, 0.12, 2.8], [-0.4, 0.22, 0.23, 0.14, 2.6], [-0.8, 0.15, 0.15, 0.12, 2.6], [-0.96, 0.1, 0.1, 0.09, 2.4]], m.hull, 0, 0.02);
  for (let i = 0; i < 3; i++) {
    const y = -0.42 - i * 0.16, w = 0.18 - i * 0.03;
    M.plate([[w, y + 0.05], [w * 0.8, y - 0.08], [-w * 0.8, y - 0.08], [-w, y + 0.05], [0, y + 0.1]], 0.2 - i * 0.03, 0.05, i === 1 ? m.light : m.paint, 0.018);
  }
  // Cañón central.
  M.tube(0, 0.06, 0.4, 1.06, 0.06, 0.045, m.steel);
  M.tube(0, 0.06, 0.94, 1.12, 0.072, 0.072, m.deep);
  M.boxes(0.075, 0.68, 0.06, 0.025, 0.34, 0.06, m.dark);
  M.box(0, 0.68, 0.125, 0.025, 0.26, 0.02, m.glow);
  // Motor único y estabilizadores.
  M.tube(0, 0.02, -1.08, -0.92, 0.1, 0.13, m.steel);
  M.tube(0, 0.02, -1.095, -1.07, 0.084, 0.084, m.glow);
  M.plates([[0.14, -0.62], [0.36, -0.86], [0.34, -1.0], [0.1, -0.86]], 0.0, 0.05, m.hull, 0.018);
  M.boxes(0.3, -0.9, 0.055, 0.03, 0.08, 0.02, m.dim);
  M.ellipsoid(0, 0.02, 0.18, 0.11, 0.22, 0.1, m.deep);
  M.ellipsoid(0, 0.03, 0.195, 0.09, 0.19, 0.11, m.glass);
  return { model: M, engines: [[0, 1.08]], tips: [[-0.87, -0.92], [0.87, -0.92]] };
}

export const SHIPS: Record<string, () => ShipModel> = { wing, crescent, interceptor, raptor, titan, mantis };
