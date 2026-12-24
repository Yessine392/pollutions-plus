// Forme d'une feuille d'ulve (algues vertes) : le même contour que dans scripts/rendus/algues.py, pour que la vue de
// près prenne la suite du rendu sans saut. La graine fixe la forme ; elle n'est pas une donnée.

/** Un nombre par phase du contour ; mêmes valeurs que G dans algues.py */
export const PHASES_ULVE = [0.618034, 0.7548777, 0.5698403, 0.8191725, 0.4503, 0.324718, 0.9057];

function lobes(graine: number, t: number) {
  const p = PHASES_ULVE.map((g) => 2 * Math.PI * ((graine * g) % 1));
  const { sin } = Math;
  return (
    1 +
    0.13 * sin(2 * t + p[0]) +
    0.13 * sin(3 * t + p[1]) +
    0.08 * sin(5 * t + p[2]) +
    0.055 * sin(8 * t + p[3] + sin(3 * t)) +
    0.035 * sin(14 * t + p[4] + 1.5 * sin(4 * t + p[5])) +
    0.018 * sin(31 * t + 2 * sin(5 * t + p[6]))
  );
}
/** Ce qui ramène l'aire du contour à π */
export const normeUlve = (graine: number) => Math.sqrt(Array.from({ length: 720 }, (_, k) => lobes(graine, (k * Math.PI) / 360) ** 2).reduce((a, b) => a + b, 0) / 720);
/** Rayon du contour dans la direction t, pour une aire de π */
export const contourUlve = (graine: number, t: number) => lobes(graine, t) / normeUlve(graine);

// Voiles froissés et superposés, l'attache qui les relie à l'embouchure, la lumière du nord-ouest.
// v_teinte : crêtes ; v_f.y : graine ; v_d : écart entre l'embouchure et la feuille, en pixels.
export const FS_ULVE = `
const float TAU = 6.2831853;
float phase(float g, float k) { return TAU * fract(g * k); }
float lobes(float g, float t) {
  return 1.0
    + 0.13 * sin(2.0 * t + phase(g, ${PHASES_ULVE[0]}))
    + 0.13 * sin(3.0 * t + phase(g, ${PHASES_ULVE[1]}))
    + 0.08 * sin(5.0 * t + phase(g, ${PHASES_ULVE[2]}))
    + 0.055 * sin(8.0 * t + phase(g, ${PHASES_ULVE[3]}) + sin(3.0 * t))
    + 0.035 * sin(14.0 * t + phase(g, ${PHASES_ULVE[4]}) + 1.5 * sin(4.0 * t + phase(g, ${PHASES_ULVE[5]})))
    + 0.018 * sin(31.0 * t + 2.0 * sin(5.0 * t + phase(g, ${PHASES_ULVE[6]})));
}
float alea(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float bruit(vec2 p) {
  p = mat2(0.80, 0.60, -0.60, 0.80) * p; // les mailles du bruit ne suivent pas l'écran
  vec2 i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(alea(i), alea(i + vec2(1, 0)), f.x), mix(alea(i + vec2(0, 1)), alea(i + vec2(1, 1)), f.x), f.y) * 2.0 - 1.0;
}
// distance au bord, négative dedans, en part du rayon
float bord(vec2 q, float g) { return length(q) - lobes(g, atan(q.y, q.x)); }
// altitude (x) et clarté (y) des voiles en un point
vec2 voiles(vec2 q, float g) {
  vec2 s = vec2(0.0);
  float dedans = bord(q, g);
  for (int v = 0; v < 4; v++) {
    float fv = float(v);
    float t = v == 0 ? 1.0 : v == 1 ? 0.66 : v == 2 ? 0.50 : 0.34;
    float e = v == 0 ? 0.0 : v == 1 ? 0.20 : v == 2 ? 0.26 : 0.22;
    float a = phase(g, ${PHASES_ULVE[4]}) + fv * 2.1;
    vec2 p = (q - e * vec2(cos(a), sin(a))) / t;
    float gv = g + 31.0 * fv;
    float an = atan(p.y, p.x);
    float r = length(p) / lobes(gv, an);
    if (r > 1.0 || (v > 0 && dedans > -0.03)) continue;
    vec2 b = p * t + vec2(gv * 7.3, fv * 3.1);
    float ourlet = pow(clamp((r - 0.74) / 0.26, 0.0, 1.0), 1.6);
    float onde = sin(floor(26.0 * t) * an + 2.4 * sin(3.0 * an + a) + 1.5 * sin(7.0 * an + 2.0 * a));
    float plis = 0.62 * (1.0 - 1.5 * abs(bruit(b * 3.2 + 0.35 * bruit(b * 2.3)))) + 0.26 * (1.0 - 1.5 * abs(bruit(mat2(0.6, -0.8, 0.8, 0.6) * b * 6.5 + 5.0))) + 0.85 * ourlet * (0.6 * onde + 0.3 * bruit(b * 9.0));
    s = vec2(0.085 * fv + 0.15 * (0.8 + 0.2 * t) * plis, clamp(0.12 + 0.15 * fv + 0.34 * plis + 0.22 * r * r * r, 0.0, 1.0));
  }
  return s;
}
// attache : le même arc que dans le rendu, en douze segments
float attache(vec2 p, float r) {
  vec2 a = -v_d, u = v_d / max(length(v_d), 1e-3);
  vec2 e = -0.55 * r * u - a;
  float d = 1e4;
  vec2 avant = a;
  for (int k = 1; k <= 12; k++) {
    float s = float(k) / 12.0;
    float c = 0.12 * sin(3.14159 * s);
    vec2 ici = a + e * s + vec2(e.y, -e.x) * c;
    vec2 pa = p - avant, ba = ici - avant;
    d = min(d, length(pa - ba * clamp(dot(pa, ba) / max(dot(ba, ba), 1e-4), 0.0, 1.0)));
    avant = ici;
  }
  return d - max(1.0, 1.1 + r * 0.012);
}
void main() {
  float r = v_f.x, g = floor(v_f.y + 0.5);
  if (u_ombre > 0.5) {
    vec2 q = v_p - vec2(0.09, -0.06) * r;
    float a = 1.0 - smoothstep(-0.10, 0.07, bord(q / r, g));
    float tige = 1.0 - smoothstep(-0.5, 2.0, attache(v_p - vec2(1.5, -1.2), r));
    ombre(max(a, tige * 0.7) * mix(0.34, 0.55, u_sombre));
    return;
  }
  vec2 q = v_p / r;
  float feuille = clamp(0.5 - bord(q, g) * r * 0.8, 0.0, 1.0);
  float tige = clamp(0.5 - attache(v_p, r), 0.0, 1.0);
  float a = max(feuille, tige);
  if (a <= 0.0) discard;
  vec3 c = v_teinte * 0.72;
  if (feuille > 0.0) {
    float e = max(0.9 / r, 0.010);
    vec2 ici = voiles(q, g);
    vec2 pente = (vec2(voiles(q + vec2(e, 0.0), g).x, voiles(q + vec2(0.0, e), g).x) - ici.x) / e;
    vec3 n = normalize(vec3(-clamp(pente, -2.2, 2.2), 1.0));
    float jour = max(0.0, dot(n, normalize(vec3(-0.60, 0.55, 0.58))));
    vec3 vert = mix(v_teinte * vec3(0.42, 0.62, 0.48), v_teinte, ici.y);
    vert *= mix(0.40, 0.44, u_sombre) + 0.72 * jour;
    vert += v_teinte * 0.10 * (1.0 - jour); // la lumière passe un peu au travers
    c = mix(c, vert, feuille);
  }
  c = mix(c, vec3(1.0), 0.18 * v_f.w);
  a *= u_opacite;
  o = vec4(clamp(c, 0.0, 1.0) * a, a);
}`;
