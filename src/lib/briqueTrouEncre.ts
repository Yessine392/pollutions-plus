// Dessin de trois volumes de VolumeLayer : la brique à emboîter (plastique), le trou percé dans le carton
// (extinction des lumières) et la goutte d'encre bue par un buvard (sols pollués).
import { CARTON, ENCRES } from "./cinqTeintes.ts";
import { rgb } from "./volumes.ts";

const vec = (h: string) => `vec3(${rgb(h).map((v) => v.toFixed(4)).join(", ")})`;

/** Hauteur à l'écran d'une brique, en demi-largeurs (scripts/rendus/briques.py : 0,42 de côté, vue à 26°) */
export const HAUT_BRIQUE = 2 * 0.42 * Math.tan((26 * Math.PI) / 180);

// Brique : une face avant, un dessus carré, un tenon. L'angle porte le nombre de briques de la pile, sur la
// première seulement : elle seule jette l'ombre, celle de toute la pile.
export const FS_BRIQUE = `
void main() {
  float r = v_f.x, h = v_f.z;
  if (u_ombre > 0.5) {
    vec2 b = vec2(0.6, -0.36) * h * v_f.y;
    vec2 q = v_p - b * clamp(dot(v_p, b) / max(dot(b, b), 1e-4), 0.0, 1.0);
    ombre((1.0 - smoothstep(r * 0.72, r * 1.16, max(abs(q.x), abs(q.y)))) * mix(0.30, 0.5, u_sombre));
    return;
  }
  float w = r - 0.35;
  float cote = abs(v_p.x) - w;
  float a = clamp(0.5 - max(cote, abs(v_p.y - h * 0.5) - (w + h * 0.5)), 0.0, 1.0);
  vec2 t = (v_p - vec2(0.0, h)) / r;
  // tenon : son flanc, puis son dessus, un peu plus haut
  const float RT = 0.56;
  float ht = 0.34 * h / r;
  float dessusT = (length(t - vec2(0.0, ht)) - RT) * r;
  float flancT = (length(t - vec2(0.0, clamp(t.y, 0.0, ht))) - RT) * r;
  float tenon = clamp(0.5 - flancT, 0.0, 1.0);
  a = max(a, tenon);
  if (a <= 0.0) discard;
  const vec2 LUM = vec2(-0.86, 0.5);
  float pied = v_p.y + w;
  // face avant, à l'ombre ; un joint sombre la sépare de la brique du dessous
  vec3 c = v_teinte * (0.70 - 0.05 * v_p.x / r) * mix(0.62, 1.0, smoothstep(0.0, 1.8, pied));
  float haut = clamp(pied - h + 0.5, 0.0, 1.0);
  vec3 plat = v_teinte * (0.95 + 0.05 * dot(t, LUM));
  // arêtes du dessus : claires au nord-ouest, éteintes au sud-est
  float e = max(1.0, r * 0.07);
  float no = max(smoothstep(e, 0.0, w + v_p.x), smoothstep(e, 0.0, w + h - v_p.y));
  float se = smoothstep(e, 0.0, w - v_p.x);
  plat = mix(plat, plat + 0.34 * (1.0 - plat), no);
  plat *= 1.0 - 0.16 * se;
  // ombre du tenon sur le dessus
  plat *= 1.0 - 0.30 * (1.0 - smoothstep(RT * 0.85, RT * 1.22, length(t - vec2(0.13, -0.10))));
  c = mix(c, plat, haut);
  vec2 n = t / max(length(t), 1e-3);
  vec3 ct = v_teinte * (0.78 + 0.20 * dot(n, LUM));
  vec3 rond = v_teinte * 1.03 + 0.07;
  rond += 0.20 * smoothstep(0.72, 1.0, length(t - vec2(0.0, ht)) / RT) * max(0.0, dot(n, LUM)) * (1.0 - v_teinte);
  c = mix(c, mix(ct, rond, clamp(0.5 - dessusT, 0.0, 1.0)), tenon);
  c = mix(c, vec3(1.0), 0.22 * v_f.w);
  a *= u_opacite;
  o = vec4(clamp(c, 0.0, 1.0) * a, a);
}`;

// Trou : l'anneau laisse passer la lumière d'aujourd'hui, le cache du milieu bouche celle qui a disparu. L'angle est
// le rayon du cache, en rayons du trou ; négatif : une commune trop sombre pour être mesurée, une piqûre d'épingle.
export const FS_TROU = `
void main() {
  if (u_ombre > 0.5) discard;
  float r = v_f.x, l = length(v_p);
  vec2 n = v_p / max(l, 1e-3);
  const vec2 LUM = vec2(-0.86, 0.5);
  vec3 carton = mix(${vec(CARTON.papier)}, ${vec(CARTON.sombre)}, u_sombre);
  if (v_f.y < 0.0) {
    float a = clamp(r - l + 0.5, 0.0, 1.0) * mix(0.42, 0.85, u_sombre) * u_opacite;
    o = vec4(mix(vec3(0.36, 0.31, 0.25), vec3(0.03, 0.04, 0.08), u_sombre) * a, a);
    return;
  }
  float cache = v_f.y * r;
  float trou = clamp(r - l + 0.5, 0.0, 1.0);
  float anneau = trou * (cache > 0.6 ? clamp(l - cache + 0.5, 0.0, 1.0) : 1.0);
  float part = 1.0 - v_f.y * v_f.y; // lumière qui reste
  vec3 c;
  float a;
  if (u_sombre > 0.5) {
    c = mix(carton * 0.55, v_teinte * 1.02, anneau);
    // la lampe déborde du trou et éclaire la tranche du carton
    float halo = exp(-max(l - r, 0.0) / max(2.0, r * 0.32)) * 0.42 * sqrt(part) * (1.0 - trou);
    float dedans = exp(-max(cache - l, 0.0) / max(1.5, r * 0.10)) * 0.34 * trou * (1.0 - anneau);
    c += v_teinte * dedans;
    a = trou;
    o = vec4((c * a + v_teinte * halo) * u_opacite, (a + halo * 0.25) * u_opacite);
    o.rgb = mix(o.rgb, vec3(o.a), 0.22 * v_f.w * trou);
    return;
  }
  // de jour : la lampe derrière, l'ombre du bord nord-ouest sur elle, le cache posé en retrait
  vec3 vif = v_teinte * (1.0 - 0.22 * (1.0 - smoothstep(0.0, max(1.5, r * 0.13), r - l)) * max(0.0, dot(n, LUM)));
  vec3 disque = carton * (0.90 + 0.05 * dot(n, LUM) * smoothstep(cache * 0.7, cache, l));
  c = mix(disque, vif, anneau);
  // ombre du cache sur la lampe, au sud-est
  if (cache > 1.5) c *= 1.0 - 0.18 * anneau * smoothstep(max(2.0, r * 0.10), 0.0, l - cache) * max(0.0, -dot(n, LUM));
  // lèvre du carton, éclairée au sud-est
  float levre = clamp(1.6 - abs(l - r - 0.8), 0.0, 1.0) * (1.0 - trou);
  c = mix(c, vec3(1.0), 0.22 * v_f.w);
  a = max(trou, levre * 0.5);
  if (a <= 0.0) discard;
  c = mix(c, mix(vec3(0.42, 0.36, 0.28), vec3(1.0), step(0.0, -dot(n, LUM))), levre * (1.0 - trou));
  a *= u_opacite;
  o = vec4(clamp(c, 0.0, 1.0) * a, a);
}`;

const table = (k: "papier" | "sombre") => `vec3[7](${ENCRES.map((e) => vec(e[k])).join(", ")})`;
// Goutte d'encre : sept anneaux, la surface de chacun est sa part des mentions. Les six premières limites (parts
// cumulées) voyagent dans les deux couleurs ; l'angle est un tirage au sort, négatif pour une goutte d'eau : un site sans polluant nommé.
export const FS_ENCRE = `
flat in vec3 v_c0;
const vec3 CLAIR[7] = ${table("papier")};
const vec3 NUIT[7] = ${table("sombre")};
float al(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float br(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(al(i), al(i + vec2(1.0, 0.0)), f.x), mix(al(i + vec2(0.0, 1.0)), al(i + 1.0), f.x), f.y) - 0.5;
}
void main() {
  if (u_ombre > 0.5) discard;
  float r = v_f.x, g = abs(v_f.y);
  vec2 q = v_p / r;
  float dist = length(q);
  // l'encre file le long des fibres : le bord ondule, d'autant moins que la goutte est petite
  float force = smoothstep(4.0, 26.0, r);
  vec2 s = q * 1.7 + g * 17.0;
  float onde = 0.30 * br(s) + 0.14 * br(s * 3.1) + 0.07 * br(s * vec2(11.0, 4.0)) + 0.05 * br(s * 13.0);
  float rho = dist * 1.12 + onde * mix(0.18, 0.75, force) * smoothstep(0.0, 0.5, dist);
  float px = 1.1 / r;
  if (rho > 1.24) discard;
  float grain = 0.10 * br(v_p * 0.55 + g * 90.0) + 0.10 * br(v_p * vec2(0.9, 0.22) + g * 40.0);
  if (v_f.y < 0.0) {
    // eau seule : un cerne gris, presque rien dedans
    float d = clamp((1.0 - rho) / px + 0.5, 0.0, 1.0) * (0.16 + 0.42 * smoothstep(0.62, 0.98, rho));
    d = (d + 0.12 * v_f.w * step(rho, 1.0)) * u_opacite;
    o = vec4(mix(vec3(0.42, 0.42, 0.50), vec3(0.62, 0.68, 0.80), u_sombre) * d, d);
    return;
  }
  float lim[8] = float[8](0.0, v_c0.x, v_c0.y, v_c0.z, v_teinte.x, v_teinte.y, v_teinte.z, 1.0);
  vec3 voile = vec3(1.0), clair = vec3(0.0);
  float couvre = 0.0, avant = 0.0;
  for (int i = 0; i < 7; i++) {
    float fin = sqrt(lim[i + 1]);
    float large = fin - avant;
    if (large > 0.004) {
      float e = max(min(large * 0.5, 0.10), px * 1.2);
      float entre = avant > 0.0 ? smoothstep(0.0, 1.0, (rho - avant) / e + 0.5) : 1.0;
      float sort = smoothstep(0.0, 1.0, (fin - rho) / (fin > 0.9995 ? max(px * 1.3, 0.012) : e) + 0.5);
      float v = clamp((rho - avant) / large, 0.0, 1.0);
      float d = clamp(entre * sort * (0.60 + 0.40 * pow(v, 2.4)) * (1.0 + grain), 0.0, 1.0);
      vec3 encre = u_sombre > 0.5 ? NUIT[i] : CLAIR[i];
      voile *= 1.0 - d * (1.0 - encre);
      clair += d * encre;
      couvre = max(couvre, d);
    }
    avant = max(avant, fin);
  }
  float frange = pow(clamp((1.22 - rho) / 0.22, 0.0, 1.0), 1.5) * clamp((rho - 1.0) / (px * 1.3) + 0.5, 0.0, 1.0) * 0.14;
  if (u_sombre > 0.5) {
    float a = clamp(couvre * 1.15, 0.0, 1.0) * 0.95;
    vec3 c = min(clair / max(couvre, 0.01), 1.0);
    c = mix(c, vec3(1.0), 0.20 * v_f.w);
    o = vec4(c * a, a + frange * (1.0 - a)) * u_opacite;
    return;
  }
  // l'encre assombrit ce qu'elle recouvre : le même effet qu'une multiplication, écrit en transparence
  voile *= 1.0 - frange * (1.0 - vec3(0.52, 0.47, 0.66));
  voile = mix(voile, vec3(1.0), 0.22 * v_f.w * step(rho, 1.0));
  float a = 1.0 - min(voile.r, min(voile.g, voile.b));
  o = vec4(voile - (1.0 - a), a) * u_opacite;
}`;
