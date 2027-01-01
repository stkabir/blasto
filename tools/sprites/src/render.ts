// Render por acumulación: cada cuadro promedia muchas pasadas con la luz movida
// (foco principal + cúpula), así las sombras salen suaves y hay oclusión ambiental
// real. El mismo promedio desplaza la cámara medio pixel: antialias gratis.
import * as THREE from 'three';
import type { Kind } from './kit.js';
import { rng } from './rng.js';

export type Layer = 'base' | 'paint' | 'glow';

export interface Shot {
  size: number;
  /** Mitad del área visible, en unidades del modelo. */
  half: number;
  samples?: number;
  /** Inclinación de la cámara (0 = cenital). */
  tilt?: number;
  /** Dirección de la luz principal. Los sprites que giran en el juego usan luz cenital. */
  key?: [number, number, number];
  exposure?: number;
  /** Intensidad del halo de la capa emisiva. */
  bloom?: number;
}

const TOP_KEY: [number, number, number] = [-0.35, 0.75, 0.9];

const filmic = (x: number) => (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
const toSrgb = (x: number) => (x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055);

const black = new THREE.MeshBasicMaterial({ color: 0x000000 });

export class Baker {
  renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, preserveDrawingBuffer: false });
  private scene = new THREE.Scene();
  private light = new THREE.DirectionalLight(0xffffff, 1);
  private env: THREE.Texture;
  private quad: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private quadScene = new THREE.Scene();
  private quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  constructor() {
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.setClearColor(0x000000, 0);
    this.light.castShadow = true;
    this.light.shadow.mapSize.set(1024, 1024);
    this.light.shadow.bias = -0.0008;
    this.light.shadow.normalBias = 0.012;
    this.scene.add(this.light, this.light.target);
    this.env = this.buildEnv();
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: { t: { value: null }, k: { value: 1 } },
      vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: 'varying vec2 v; uniform sampler2D t; uniform float k; void main(){ gl_FragColor = min(texture2D(t, v), vec4(12.)) * k; }',
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, depthTest: false, depthWrite: false, transparent: true,
    }));
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);
  }

  /** Estudio: cuarto oscuro con cajas de luz; da reflejos definidos al metal. */
  private buildEnv(): THREE.Texture {
    const s = new THREE.Scene();
    const wall = new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), new THREE.MeshBasicMaterial({ color: 0x0a0f18, side: THREE.BackSide }));
    s.add(wall);
    const card = (x: number, y: number, z: number, w: number, h: number, c: string, p: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(p), side: THREE.DoubleSide }));
      m.position.set(x, y, z);
      m.lookAt(0, 0, 0);
      s.add(m);
    };
    card(-2, 9, 9, 9, 5, '#ffffff', 7);
    card(-11, 1, 5, 3, 12, '#9cc8ff', 4);
    card(11, 0, 4, 2.5, 12, '#ffd9b0', 2.6);
    card(0, -11, 5, 12, 2, '#6f9cff', 2);
    card(3, 1, 14, 2.4, 2.4, '#ffffff', 2.4);
    const pm = new THREE.PMREMGenerator(this.renderer);
    const t = pm.fromScene(s, 0.02).texture;
    return t;
  }

  /** Devuelve RGBA lineal con alfa premultiplicado (flotante), fila inferior primero. */
  private accumulate(root: THREE.Object3D, layer: Layer, shot: Shot): Float32Array {
    const { size, half } = shot;
    const n = layer === 'glow' ? 16 : shot.samples ?? 72;
    const swapped: [THREE.Mesh, THREE.Material][] = [];
    const cache = new Map<THREE.Material, THREE.Material>();
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const src = mesh.material as THREE.MeshStandardMaterial;
      swapped.push([mesh, src]);
      const kind = (src.userData.kind ?? 'solid') as Kind;
      let m: THREE.Material = cache.get(src) ?? src;
      if (!cache.has(src)) {
        if (layer === 'base') {
          if (kind === 'paint') { const c = src.clone(); c.color.setRGB(0.012, 0.012, 0.014); m = c; }
        } else if (layer === 'paint') {
          if (kind === 'paint') m = new THREE.MeshLambertMaterial({ color: src.color, map: src.map });
          else m = black;
        } else if (layer === 'glow') m = kind === 'glow' || src.userData.glowMat ? src.userData.glowMat ?? src : black;
        cache.set(src, m);
      }
      mesh.material = m;
    });

    this.scene.add(root);
    this.scene.environment = layer === 'base' ? this.env : null;
    this.scene.environmentIntensity = 0.55;
    const cam = new THREE.OrthographicCamera(-half, half, half, -half, 0.1, 40);
    const tilt = shot.tilt ?? 0;
    cam.up.set(0, 1, 0);
    cam.position.set(0, -Math.sin(tilt) * 12, Math.cos(tilt) * 12);
    cam.lookAt(0, 0, 0);
    const sc = this.light.shadow.camera;
    const ext = half * 1.25;
    sc.left = sc.bottom = -ext; sc.right = sc.top = ext; sc.near = 0.1; sc.far = 30;
    sc.updateProjectionMatrix();

    const opt = { type: THREE.FloatType, format: THREE.RGBAFormat, depthBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter } as const;
    const one = new THREE.WebGLRenderTarget(size, size, opt);
    const acc = new THREE.WebGLRenderTarget(size, size, { ...opt, depthBuffer: false });
    this.renderer.setRenderTarget(acc);
    this.renderer.clear();
    const r = rng(5);
    const key = new THREE.Vector3(...(shot.key ?? TOP_KEY)).normalize();
    const keyN = Math.round(n * 0.45);
    for (let i = 0; i < n; i++) {
      const j = (i + 0.5) / n;
      cam.setViewOffset(size, size, ((i * 0.754877) % 1) - 0.5, ((i * 0.569840) % 1) - 0.5, size, size);
      const d = new THREE.Vector3();
      if (i < keyN) {
        d.copy(key).add(new THREE.Vector3((r() - 0.5) * 0.35, (r() - 0.5) * 0.35, (r() - 0.5) * 0.35)).normalize();
        this.light.color.set('#fff4e6');
        this.light.intensity = 3.4 * (n / keyN);
      } else {
        // Cúpula con distribución coseno: oclusión suave.
        const u = ((i - keyN) + 0.5) / (n - keyN);
        const a = i * 2.399963;
        const rad = Math.sqrt(u) * 0.96;
        d.set(Math.cos(a) * rad, Math.sin(a) * rad, Math.sqrt(1 - rad * rad));
        this.light.color.set('#a9c6ff');
        this.light.intensity = 1.25 * (n / (n - keyN));
      }
      void j;
      // La cúpula y el foco se orientan con la cámara para que la vista 3/4 quede igual de iluminada.
      d.applyAxisAngle(new THREE.Vector3(1, 0, 0), tilt * 0.6);
      this.light.position.copy(d.multiplyScalar(14));
      this.renderer.setRenderTarget(one);
      this.renderer.clear();
      this.renderer.render(this.scene, cam);
      this.renderer.autoClear = false;
      this.renderer.setRenderTarget(acc);
      this.quad.material.uniforms.t.value = one.texture;
      this.quad.material.uniforms.k.value = 1 / n;
      this.renderer.render(this.quadScene, this.quadCam);
      this.renderer.autoClear = true;
    }
    const out = new Float32Array(size * size * 4);
    this.renderer.readRenderTargetPixels(acc, 0, 0, size, size, out);
    this.renderer.setRenderTarget(null);
    one.dispose();
    acc.dispose();
    this.scene.remove(root);
    for (const [mesh, m] of swapped) mesh.material = m;
    return out;
  }

  shoot(root: THREE.Object3D, layer: Layer, shot: Shot): HTMLCanvasElement {
    const { size } = shot;
    const px = this.accumulate(root, layer, shot);
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d')!;
    const img = g.createImageData(size, size);
    const ex = shot.exposure ?? 1;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const s = ((size - 1 - y) * size + x) * 4, d = (y * size + x) * 4;
      const a = Math.min(1, px[s + 3]);
      const inv = a > 0.001 ? 1 / a : 0;
      for (let k = 0; k < 3; k++) {
        let v = Math.max(0, px[s + k]) * inv;
        if (layer === 'base') v = filmic(v * ex * 0.62);
        else if (layer === 'paint') v *= 0.42;
        else v *= a;
        img.data[d + k] = Math.round(Math.min(1, Math.max(0, toSrgb(v))) * 255);
      }
      img.data[d + 3] = layer === 'glow' ? 255 : Math.round(a * 255);
    }
    g.putImageData(img, 0, 0);
    return layer === 'glow' ? bloom(c, shot.bloom ?? 1) : c;
  }
}

/** Suma halos de varios radios a la capa emisiva (fondo negro opaco). */
export function bloom(src: HTMLCanvasElement, strength = 1): HTMLCanvasElement {
  const s = src.width;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, s, s);
  g.globalCompositeOperation = 'lighter';
  g.drawImage(src, 0, 0);
  for (const [r, k] of [[0.012, 0.8], [0.03, 0.6], [0.07, 0.45]] as const) {
    g.filter = `blur(${(s * r).toFixed(2)}px)`;
    g.globalAlpha = k * strength;
    g.drawImage(src, 0, 0);
  }
  return c;
}
