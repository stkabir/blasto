// Disparos: un solo shader dibuja la hoja completa (8 cuadros × 8 estilos).
// Canal R = cuerpo que se tiñe, canal G = núcleo blanco. Unidades en px de CSS, con la punta en y = 0.
import { shade } from './space.js';

export const SHOT_W = 80, SHOT_H = 160, SHOT_FRAMES = 8;
/** El orden define la fila; `enemy` es la bala de los jefes. */
export const SHOT_STYLES = ['glow', 'elongated', 'dual', 'beam', 'spark', 'vortex', 'plasma', 'enemy'];

export function shots(): HTMLCanvasElement {
  const n = SHOT_STYLES.length;
  return shade(SHOT_W * SHOT_FRAMES, SHOT_H * n, `
    const float TAU = 6.28318;
    float g(float x, float s){ return exp(-x * x / (s * s)); }
    float blade(float x, float y, float y0, float y1, float w){
      float t = clamp((y - y0) / (y1 - y0), 0., 1.);
      return abs(x) / max(.02, w * pow(t, .55) * pow(1. - t, .6) * 1.9);
    }
    void main(){
      vec2 c = v * vec2(${SHOT_FRAMES}., ${n}.);
      float f = floor(c.x), id = ${n - 1}. - floor(c.y), ph = f / ${SHOT_FRAMES}.;
      float x = (fract(c.x) - .5) * 40., y = (1. - fract(c.y)) * 80. - 16.;
      vec2 p = vec2(x, y);
      float body = 0., core = 0.;
      float flow = vn(vec2(x * .35 + 16., y * .25 - ph * 16.), vec2(32., 16.), 3.);
      if (id < .5) {
        float k = y < 0. ? 1. : max(.04, 1. - y / 34.);
        float d = y < 0. ? length(p) : abs(x) / k;
        float fade = 1. - smoothstep(0., 36., y);
        body = (g(d, 5.2) + .3 * g(d, 10.)) * fade * (.7 + .5 * flow) + .5 * g(d - 5.2, 1.1) * fade * fade;
        core = (1. - smoothstep(2., 3.6, d)) * (1. - smoothstep(4., 15., y));
      } else if (id < 1.5) {
        float d = blade(x, y, -12., 34., 3.3);
        body = (1. - smoothstep(.55, 1.15, d)) + .4 * g(x, 6.) * smoothstep(-13., -2., y) * (1. - smoothstep(4., 36., y));
        core = (1. - smoothstep(.15, .62, d)) * (1. - smoothstep(8., 26., y));
      } else if (id < 2.5) {
        for (int s = -1; s <= 1; s += 2) {
          float xs = x - float(s) * 5.5, d = blade(xs, y, -9., 20., 2.3);
          body += (1. - smoothstep(.5, 1.2, d)) + .35 * g(xs, 4.) * smoothstep(-10., 0., y) * (1. - smoothstep(2., 22., y));
          core += (1. - smoothstep(.15, .7, d)) * (1. - smoothstep(4., 15., y));
        }
        float arcY = 1. + 1.8 * sin(x * .9 + ph * TAU);
        body += .8 * g(y - arcY, .9) * step(abs(x), 5.);
      } else if (id < 3.5) {
        float fade = smoothstep(-9., -4., y) * (1. - smoothstep(18., 60., y));
        body = (.5 * g(x, 3.4) + .55 * g(abs(x) - 3.8, .7)) * fade;
        float ry = mod(y - ph * 14., 14.) - 7.;
        body += .7 * g(length(vec2(x / 6.5, ry / 2.4)) - 1., .28) * fade;
        core = g(x, 1.25) * fade;
      } else if (id < 4.5) {
        float fade = 1. - smoothstep(6., 34., y);
        for (int i = 0; i < 3; i++) {
          float s = float(i) * 7.3 + f * 3.7;
          float wob = (vn(vec2(y * .22 + 20., s), vec2(64.), 9.) - .5) * 15. + (vn(vec2(y * .7 + 20., s + 2.), vec2(64.), 5.) - .5) * 5.;
          float e = abs(x - wob * smoothstep(-2., 8., y));
          body += (.9 * exp(-e * 1.3) + .25 * exp(-e * .35)) * fade * step(-1., y);
          core += exp(-e * 3.2) * fade * step(-1., y) * .7;
        }
        float a = atan(y, x), r = length(p);
        float spike = 4. + 8. * pow(vn(vec2((a / TAU + .5) * 12., f * 1.7), vec2(12., 64.), 21.), 2.);
        body += 1. - smoothstep(spike * .5, spike, r);
        core += 1. - smoothstep(2., 3.4, r);
      } else if (id < 5.5) {
        float fade = smoothstep(-6., 2., y) * (1. - smoothstep(16., 46., y));
        float amp = 7.5 * smoothstep(-6., 6., y) * (1. - .45 * smoothstep(10., 46., y));
        for (int i = 0; i < 2; i++) {
          float q = y * .27 - ph * TAU + float(i) * 3.14159;
          float e = abs(x - amp * sin(q)), z = .55 + .45 * cos(q);
          body += g(e, 1.9) * fade * z + .25 * g(e, 4.) * fade * z;
          core += g(e, .8) * fade * z * z * .8;
        }
        float r = length(p);
        body += .8 * g(r, 5.5);
        core += 1. - smoothstep(2., 3.6, r);
      } else if (id < 6.5) {
        float n1 = fbm(vec2(x / 40. + .5, y / 40. - ph), vec2(6., 6.), 31.);
        float n2 = ridge(vec2(x / 40. + .5, y / 40. + ph), vec2(5., 5.), 41.);
        float k = y < 0. ? 1. : max(.05, 1. - y / 44.);
        float r = (y < 0. ? length(p) : length(vec2(x / k, y * .32))) + (n1 - .5) * 9.;
        body = (1. - smoothstep(7., 11.5, r)) * (.5 + .8 * n2) + .3 * g(length(p), 14.);
        core = (1. - smoothstep(2.5, 6.2, r + (n2 - .5) * 4.)) * .95;
      } else {
        float a = atan(y, x), r = length(p);
        float e = 8.2 + 1.7 * sin(a * 6. + ph * TAU);
        body = (1. - smoothstep(e - 1., e + .4, r)) * (.45 + .55 * smoothstep(3., 8., r)) + .5 * g(r, 12.);
        core = 1. - smoothstep(3., 4.6, r);
      }
      float m = (1. - smoothstep(14., 20., abs(x))) * smoothstep(-16., -11., y) * (1. - smoothstep(54., 64., y));
      gl_FragColor = vec4(clamp(vec2(body, core) * m, 0., 1.), 0., 1.);
    }`, {});
}
