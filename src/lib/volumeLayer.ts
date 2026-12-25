// Colonnes, blocs, perles, éprouvettes, bassins, plaquettes, cristaux, buttes, cheminées, maisons, ballons, feuilles d'ulve, objets flottants, gerbes, briques, trous et gouttes d'encre dessinés en direct sur la carte graphique (WebGL2). Même regard que les
// rendus Blender : le pied reste à sa place sur la carte, le volume monte vers le haut de l'écran, la lumière
// vient du nord-ouest. Chaque volume est une forme exacte calculée au pixel, donc nette à tout zoom ; seule la
// maison, trop détaillée, vient d'une planche d'images (maison.ts).
import type { CustomLayerInterface, CustomRenderMethodInput, Map as MLMap } from "maplibre-gl";
import { compileProgram, mercX, mercY } from "./flowLayer.ts";
import { CADRE, MAISON, planche } from "./maison.ts";
import { FS_ULVE } from "./ulve.ts";
import { FS_BRIQUE, FS_ENCRE, FS_TROU } from "./briqueTrouEncre.ts";

export type Forme = "prisme" | "boule" | "tube" | "bassin" | "puits" | "plaquette" | "maison" | "cristal" | "butte" | "cheminee" | "ballon" | "fil" | "ulve" | "image" | "lien" | "gerbe" | "brique" | "trou" | "encre" | "objet";
/** Quatorze nombres par volume : place (Mercator), écart (px), rayon, angle, hauteur avant et après, couleurs avant et après.
 * Maison : la hauteur est sa taille avant et après (0 à 1) ; à la place des couleurs, son numéro sur la planche et son
 * retard dans la vague d'apparition (0 à 1). */
export const FLOTTANTS = 14;
/** Une « image » est une case d'une planche dessinée d'avance (son numéro remplace l'angle, elle déborde le rayon de
 *  MARGE_IMAGE pour son ombre) ; un « lien » est le cordage qui la retient. Leur place glisse, selon `passage`, de
 *  leur point de la carte (écart en Mercator, à la place de la première couleur) à leur écart en pixels. */
export const MARGE_IMAGE = 1.6;
/** Un « objet » est aussi une case de planche, posée debout sur la carte : la hauteur est sa taille avant et après (0 à 1), son
 *  écart en pixels passe de la première couleur (x, y) à l'écart, et la deuxième couleur porte en x ce qui sépare son pied
 *  du centre de la case, en rayons. */
export type Lot = {
  forme: Forme;
  /** faces d'un prisme (4 ou 6) */
  faces?: 4 | 6;
  donnees: Float64Array;
  /** ce que l'on renvoie au survol, un par volume */
  cles?: unknown[];
  /** taille à l'écran à ce zoom : pixels par unité de rayon, puis de hauteur ; hauteur d'un étage (0 : lisse) */
  echelle: (zoom: number) => { rayon: number; haut: number; etage?: number; passage?: number };
  /** planche des images : adresse, colonnes, lignes */
  planche?: { url: string; colonnes: number; lignes: number };
  /** objet : ce qui répond au pointeur, en rayons depuis le centre de sa case : demi-largeur, bas, haut */
  prise?: [number, number, number];
};

const VS = `#version 300 es
precision highp float;
layout(location=0) in vec4 a_place;  // place depuis l'origine, écart en pixels
layout(location=1) in vec4 a_forme;  // rayon, angle, hauteur avant, après
layout(location=2) in vec3 a_c0;
layout(location=3) in vec3 a_c1;
uniform mat4 u_matrix;
uniform vec2 u_ecran;
uniform vec3 u_ech;    // pixels par unité de rayon, de hauteur, part de la transition
uniform int u_forme;   // 0 : prisme, 1 : boule, 2 : tube, 3 : bassin, 4 : puits, 5 : maison, 6 : image, 7 : lien, 8 : plaquette, 9 : cristal, 10 : ulve, 12 : butte, 13 : cheminée, 14 : ballon, 15 : fil, 11 : gerbe, 16 : brique, 17 : trou, 18 : encre, 19 : objet
uniform float u_ombre;
uniform int u_vise;
uniform float u_passage;
uniform vec4 u_cadre;  // maison : cadre de son image, en rayons
uniform vec2 u_tour;   // angle d'une face à la suivante : cosinus, sinus
out vec2 v_p;
out vec2 v_uv;         // maison : place dans son image
flat out vec3 v_teinte;
flat out vec3 v_c0;    // plaquette : six de ses huit bulles, les deux autres dans l'angle
flat out vec4 v_f;     // rayon, angle, hauteur, éclairci
flat out vec2 v_d;     // écart à la place, en pixels
flat out vec3 v_face;  // prisme : direction de la première face, demi-largeur
void main() {
  float r = a_forme.x * u_ech.x;
  float h = mix(a_forme.z, a_forme.w, u_ech.z) * u_ech.y;
  vec2 ecart = a_place.zw * u_ech.x;
  // ballons et ficelles : la hauteur dit le gonflement (0 à 1), ils montent depuis leur attache en se gonflant
  if (u_forme == 14 || u_forme == 15) { r *= h; ecart *= h; }
  v_teinte = u_forme == 8 || u_forme >= 17 ? a_c1 : mix(a_c0, a_c1, u_ech.z);
  v_c0 = a_c0;
  v_f = vec4(r, a_forme.y, h, gl_InstanceID == u_vise ? 1.0 : 0.0);
  v_d = ecart;
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  v_uv = q;
  if ((r < 0.3 && u_forme != 15) || (u_forme == 15 && u_ombre > 0.5) || (u_forme == 0 && h <= 0.0) || (u_forme == 16 && u_ombre > 0.5 && a_forme.y <= 0.0) || (u_forme >= 17 && u_ombre > 0.5)) { gl_Position = vec4(2.0, 2.0, 0.0, 1.0); return; }
  gl_Position = u_matrix * vec4(a_place.xy, 0.0, 1.0);
  // un trou serré par ses voisins s'est écarté ; il revient à sa place en approchant
  if (u_forme == 17) gl_Position = u_matrix * vec4(a_place.xy + a_c0.xy * (1.0 - u_passage), 0.0, 1.0);
  if (u_forme == 6 || u_forme == 7) {
    vec4 bout = u_matrix * vec4(a_place.xy + a_c0.xy * (1.0 - u_passage), 0.0, 1.0);
    bout.xy += a_place.zw * u_ech.x * u_passage * 2.0 / u_ecran * bout.w;
    if (u_forme == 6) {
      v_p = (q * 2.0 - 1.0) * ${MARGE_IMAGE};
      gl_Position = bout + vec4(v_p * r * 2.0 / u_ecran * bout.w, 0.0, 0.0);
      return;
    }
    vec2 axe = (bout.xy / bout.w - gl_Position.xy / gl_Position.w) * u_ecran;
    vec2 cote = vec2(-axe.y, axe.x) / max(length(axe), 1e-3);
    v_teinte = a_c1;
    v_f.w = 1.0 - u_passage; // une fois les objets devant leur plage, plus rien à relier
    v_p = vec2(q.x, q.y * 2.0 - 1.0) * vec2(1.0, r + 1.0);
    if (q.x > 0.5) gl_Position = bout;
    gl_Position.xy += cote * v_p.y * 2.0 / u_ecran * gl_Position.w;
    return;
  }
  if (u_forme == 19) {
    r *= mix(a_forme.z, a_forme.w, u_ech.z);
    v_p = (q * 2.0 - 1.0) * ${MARGE_IMAGE};
    vec2 e = mix(a_c0.xy, a_place.zw, u_ech.z) * u_ech.x;
    gl_Position.xy += (v_p * r + vec2(e.x, e.y + a_c1.x * r)) * 2.0 / u_ecran * gl_Position.w;
    return;
  }
  v_face = vec3(0.0);
  if (u_forme == 5) {
    // chaque maison pousse depuis son pied, à son tour
    float t = clamp(u_ech.z * (1.0 + a_c0.y * 2.0) - a_c0.y * 2.0, 0.0, 1.0);
    vec2 taille = a_forme.z > 0.5 ? vec2(1.0) : vec2(min(1.0, t * 1.6), t);
    if (taille.y <= 0.0) { gl_Position = vec4(2.0, 2.0, 0.0, 1.0); return; }
    v_teinte = a_c0;
    v_p = mix(u_cadre.xy, u_cadre.zw, q) * r * taille;
    gl_Position.xy += v_p * 2.0 / u_ecran * gl_Position.w;
    return;
  }
  if (u_forme == 15) {
    // ficelle : un trait fin de l'attache au nœud du ballon
    float l = max(length(ecart), 1e-3);
    vec2 u = ecart / l;
    v_p = vec2(mix(0.0, l, q.x), mix(-1.5, 1.5, q.y));
    v_f = vec4(1.0, 0.0, l, 0.0);
    gl_Position.xy += (u * v_p.x + vec2(-u.y, u.x) * v_p.y) * 2.0 / u_ecran * gl_Position.w;
    return;
  }
  if (u_forme == 0) {
    vec2 f = vec2(cos(a_forme.y), sin(a_forme.y));
    v_face = vec3(f, 0.0);
    float demi = sqrt(0.5 + 0.5 * u_tour.x);               // cosinus et sinus du demi-angle : un coin
    vec2 coin = mat2(demi, u_tour.y / (2.0 * demi), -u_tour.y / (2.0 * demi), demi) * f;
    for (int i = 0; i < 6; i++) {
      v_face.z = max(v_face.z, abs(coin.x) * r);
      coin = mat2(u_tour.x, u_tour.y, -u_tour.y, u_tour.x) * coin;
    }
  }
  vec2 bas = vec2(-r - 2.0), haut = vec2(r + 2.0);
  if (u_forme == 14) {
    bas = vec2(-r * 1.65 - 2.0); haut = -bas;
    // l'ombre tombe au sol, au sud-est de l'attache
    if (u_ombre > 0.5) ecart = vec2(ecart.x * 0.9 + ecart.y * 0.5, ecart.y * 0.12 + ecart.x * 0.12);
  } else if (u_forme == 9) {
    // cristal : couché de l'angle donné, depuis le haut de l'écran vers la droite
    vec2 t = h * vec2(sin(a_forme.y), cos(a_forme.y));
    if (u_ombre > 0.5) t = vec2(t.x * 0.8 + h * 0.34, -h * 0.26);
    bas = min(vec2(0.0), t) - r - 2.0;
    haut = max(vec2(0.0), t) + r + 2.0;
  } else if (u_forme == 10) {
    // la feuille déborde de son rayon moyen, et son attache la relie à sa place
    bas = min(vec2(-r * 1.6), -v_d - 5.0 - abs(v_d.yx) * 0.13);
    haut = max(vec2(r * 1.6), -v_d + 5.0 + abs(v_d.yx) * 0.13);
  } else if (u_forme == 1) {
    // boule : h est l'altitude de son centre
    if (u_ombre > 0.5) { bas = vec2(-r * 1.6); haut = vec2(r * 1.6 + h * 0.4); bas.y -= h * 0.4; }
    else { bas.y += h * 0.51; haut.y += h * 0.51; }
  } else if (u_forme == 4) {
    // puits : le volume descend sous le sol, seule la margelle déborde (et l'eau, quand il est plein)
    bas = vec2(-r * 1.35 - 2.0, -r * 1.5 - 2.0); haut = vec2(r * 1.35 + 2.0, r * 1.5 + 2.0);
    if (u_ombre > 0.5) { bas.y -= r * 0.4; haut.x += r * 0.5; }
  } else if (u_forme == 16) {
    haut.y += h * 1.4;
    if (u_ombre > 0.5) { bas = vec2(-r * 1.2, -r * 1.2 - 0.36 * h * a_forme.y); haut = vec2(r * 1.2 + 0.6 * h * a_forme.y, r * 1.2); }
  } else if (u_forme == 17) {
    // en foncé, la lumière déborde du trou
    bas = vec2(-r * 1.9 - 5.0); haut = -bas;
  } else if (u_forme == 18) {
    bas = vec2(-r * 1.4 - 2.0); haut = -bas;
  } else if (u_forme == 11) {
    // les traces du sol montent un peu plus haut qu'elles ne descendent, celles du ciel jusqu'à h
    haut.y = max(r * 1.25, h) + 2.0;
    if (u_ombre > 0.5) { haut.x += r * 0.14; bas.y -= r * 0.10; }
  } else haut.y += h;
  v_p = mix(bas, haut, q);
  if (u_ombre > 0.5 && u_forme != 1 && u_forme != 4 && u_forme != 14 && u_forme != 10 && u_forme != 11 && u_forme != 16) {
    // l'ombre est une bande couchée vers le sud-est : un rectangle dans son sens, sans coins vides à peindre
    const vec2 SENS = vec2(0.857493, -0.514496);
    float l = max(r * 1.15 + 1.0, r + 2.0);
    v_p = SENS * mix(-l, l + h * 0.699714, q.x) + vec2(-SENS.y, SENS.x) * mix(-l, l, q.y);
  }
  gl_Position.xy += (v_p + ecart) * 2.0 / u_ecran * gl_Position.w;
}`;

const COMMUN = `#version 300 es
precision highp float;
in vec2 v_p;
flat in vec3 v_teinte;
flat in vec4 v_f;
flat in vec2 v_d;
uniform float u_ombre;
uniform float u_sombre;
uniform float u_opacite;
uniform float u_etage;
out vec4 o;
void ombre(float a) { a *= u_opacite; o = vec4(vec3(0.10, 0.07, 0.06) * (1.0 - u_sombre) * a, a); }
float balaye(vec2 p, vec2 b) { return length(p - b * clamp(dot(p, b) / max(dot(b, b), 1e-4), 0.0, 1.0)); }
`;

const FS_PRISME = `${COMMUN}
uniform int u_faces;
uniform vec2 u_tour;
flat in vec3 v_face;
void main() {
  float r = v_f.x, h = v_f.z;
  if (u_ombre > 0.5) {
    ombre((1.0 - smoothstep(r * 0.6, r * 1.1, balaye(v_p, vec2(0.6, -0.36) * h))) * mix(0.22, 0.42, u_sombre));
    return;
  }
  float d = r * sqrt(0.5 + 0.5 * u_tour.x);
  // le volume vu de biais est la base balayée vers le haut : ses faces du sud gardent leur place, celles du
  // nord montent avec le sommet, et deux verticales le ferment à l'est et à l'ouest
  float dessus = -1e4, bord = -1e4, sol = -1e4;
  vec2 nd = vec2(0.0, 1.0), nm = vec2(0.0, -1.0);
  vec2 t = v_p - vec2(0.0, h);
  vec2 n = v_face.xy;
  for (int i = 0; i < u_faces; i++) {
    float e = dot(n, t) - d;
    if (e > dessus) { dessus = e; nd = n; }
    if (n.y < -0.02) {
      bord = max(bord, dot(n, v_p) - d);
      float y = (d - n.x * v_p.x) / n.y; // bas de cette face, à cette abscisse
      if (y > sol) { sol = y; nm = n; }
    } else if (n.y > 0.02) bord = max(bord, e);
    n = mat2(u_tour.x, u_tour.y, -u_tour.y, u_tour.x) * n;
  }
  bord = max(bord, abs(v_p.x) - v_face.z);
  float a = clamp(0.5 - bord, 0.0, 1.0);
  if (a <= 0.0) discard;
  float haut = clamp(0.5 - dessus, 0.0, 1.0);
  float pied = max(0.0, v_p.y - sol);
  const vec2 LUM = vec2(-0.86, 0.5);
  // flanc : plus sombre à l'est, au pied, et à la jonction de deux blocs
  float jour = 0.62 + 0.26 * dot(nm, LUM);
  vec3 flanc = v_teinte * mix(jour, jour * 0.86, u_sombre) * mix(0.66, 1.0, smoothstep(0.0, r * 0.9 + 1.0, pied));
  if (u_etage > 0.0) {
    float j = mod(pied, u_etage);
    float net = smoothstep(4.0, 9.0, u_etage);
    flanc *= 1.0 - 0.34 * net * (1.0 - smoothstep(0.4, 1.6, min(j, u_etage - j)));
    flanc *= 1.0 + 0.16 * net * smoothstep(u_etage * 0.55, u_etage, j);
  }
  // dessus : une arête chanfreinée, claire au nord-ouest, éteinte au sud-est
  float arete = smoothstep(-0.13 * r - 1.6, -0.4, dessus);
  vec3 c = v_teinte * (1.03 + 0.05 * dot(t / r, LUM));
  float f = dot(nd, LUM);
  c = mix(c, c + 0.34 * (1.0 - c), arete * max(f, 0.0));
  c *= 1.0 - 0.20 * arete * max(-f, 0.0);
  c = mix(flanc, c, haut);
  c = mix(c, vec3(1.0), 0.22 * v_f.w);
  a *= u_opacite;
  o = vec4(clamp(c, 0.0, 1.0) * a, a);
}`;

const FS_BOULE = `${COMMUN}
void main() {
  float r = v_f.x, z = v_f.z;
  if (u_ombre > 0.5) {
    // plus la boule est haute, plus son ombre s'éloigne et s'adoucit
    float d = length((v_p - vec2(0.40, -0.26) * (z * 0.8 + r * 0.2)) * vec2(0.92, 1.1));
    ombre((1.0 - smoothstep(r * 0.55, r * 1.25, d)) * mix(0.34, 0.6, u_sombre) * (1.0 - smoothstep(r * 1.5, r * 7.0, z)));
    return;
  }
  vec2 q = (v_p - vec2(0.0, z * 0.51)) / r;
  float l = length(q);
  float a = clamp((1.0 - l) * r + 0.5, 0.0, 1.0);
  if (a <= 0.0) discard;
  vec3 n = vec3(q, sqrt(max(0.0, 1.0 - l * l)));
  const vec3 LUM = normalize(vec3(-0.58, 0.55, 0.62));
  float jour = max(0.0, dot(n, LUM));
  float ciel = 0.5 + 0.5 * n.y;
  vec3 c = v_teinte * (0.44 + 0.62 * jour + 0.10 * ciel);
  // lumière rasante renvoyée par le sol, au bas de l'ombre
  c += v_teinte * 0.14 * smoothstep(0.55, 1.0, l) * max(0.0, -dot(n.xy, LUM.xy));
  float eclat = pow(max(0.0, dot(reflect(-LUM, n), vec3(0.0, 0.0, 1.0))), 38.0);
  c = mix(c, vec3(1.0), 0.72 * eclat * smoothstep(3.0, 7.0, r));
  c = mix(c, vec3(1.0), 0.20 * v_f.w);
  a *= u_opacite;
  o = vec4(clamp(c, 0.0, 1.0) * a, a);
}`;

// Éprouvette : sa hauteur est le maximum autorisé, le liquide monte à la mesure (portée par l'angle)
const FS_TUBE = `${COMMUN}
const float K = 0.62; // aplatissement des cercles vus de biais
float ell(vec2 p, float r) { return (length(vec2(p.x, p.y / K)) - r) * mix(1.0, K, smoothstep(0.0, r, abs(p.y))); }
void main() {
  float r = v_f.x, h = v_f.z, part = v_f.y;
  if (u_ombre > 0.5) {
    ombre((1.0 - smoothstep(r * 0.5, r * 1.15, balaye(v_p, vec2(0.6, -0.36) * h))) * mix(0.16, 0.34, u_sombre));
    return;
  }
  vec2 p = v_p;
  float corps = ell(vec2(p.x, p.y - clamp(p.y, 0.0, h)), r);
  float verre = clamp(0.5 - corps, 0.0, 1.0);
  if (verre <= 0.0) discard;
  float x = clamp(p.x / r, -1.0, 1.0);
  float bordV = smoothstep(0.62, 1.0, abs(x));
  vec3 teinteV = mix(vec3(0.72, 0.82, 0.88), vec3(0.62, 0.74, 0.92), u_sombre);
  float aV = verre * (0.16 + 0.34 * bordV);
  vec3 c = teinteV * (1.0 - 0.35 * bordV * step(0.0, x));
  // liquide
  float rl = r * 0.86, niv = max(part * h, rl * 0.10);
  float yl = clamp(p.y, 0.0, niv);
  float liq = clamp(0.5 - ell(vec2(p.x, p.y - yl), rl), 0.0, 1.0);
  float surf = clamp(0.5 - ell(vec2(p.x, p.y - niv), rl), 0.0, 1.0);
  float xl = clamp(p.x / rl, -1.0, 1.0);
  vec3 cl = v_teinte * (0.80 - 0.26 * xl - 0.20 * xl * xl) * mix(0.74, 1.0, smoothstep(-rl * K, rl * 1.2, p.y));
  cl = mix(cl, v_teinte + 0.20 * (1.0 - v_teinte), surf);
  c = mix(c, cl, liq);
  float a = max(aV, liq * 0.97);
  // reflet vertical du verre, puis l'anneau du haut
  float reflet = (1.0 - smoothstep(0.05, 0.12, abs(x + 0.60))) * smoothstep(0.0, r, p.y) * (1.0 - smoothstep(h - r, h, p.y));
  c = mix(c, vec3(1.0), 0.55 * reflet);
  a = max(a, verre * reflet * 0.5);
  float an = abs(ell(vec2(p.x, p.y - h), r * 0.93)) - max(1.0, r * 0.055);
  float anneau = clamp(0.5 - an, 0.0, 1.0) * verre;
  vec3 ca = mix(vec3(0.24, 0.30, 0.35), vec3(0.79, 0.84, 0.92), u_sombre) * (1.0 - 0.22 * x);
  c = mix(c, ca, anneau);
  a = max(a, anneau);
  c = mix(c, vec3(1.0), 0.18 * v_f.w);
  a *= u_opacite;
  o = vec4(clamp(c, 0.0, 1.0) * a, a);
}`;

/** Bord extérieur de la margelle, en rayons du puits (scripts/rendus/puits.py) */
export const MARGELLE = 1.22;
// Puits : un cylindre creusé, vu de biais. La hauteur est sa profondeur à l'écran ; l'eau (part portée par l'angle)
// monte du fond, 0, jusqu'au bord, 1 : le repère. Au-delà, elle déborde en dôme.
const FS_PUITS = `${COMMUN}
const float M = ${MARGELLE};
const vec2 LUM = vec2(-0.72, 0.69);
void main() {
  float r = v_f.x, prof = v_f.z, part = v_f.y;
  float R = r * M;
  float plein = step(1.0, part);
  if (u_ombre > 0.5) {
    vec2 q = v_p - vec2(0.30, -0.26) * r * (1.0 + 0.5 * plein);
    ombre((1.0 - smoothstep(R * 0.82, R * 1.22, length(q))) * mix(0.34, 0.62, u_sombre));
    return;
  }
  vec3 pierre = mix(vec3(0.985, 0.970, 0.935), vec3(0.545, 0.615, 0.735), u_sombre);
  float l = length(v_p);
  vec3 c; float a;
  if (plein > 0.5) {
    // l'eau couvre la margelle et bombe
    vec2 q = (v_p - vec2(0.0, 0.10 * R)) / (R * vec2(1.05, 1.12));
    float d = length(q);
    a = clamp((1.0 - d) * R + 0.5, 0.0, 1.0);
    if (a <= 0.0) discard;
    vec3 n = normalize(vec3(q * 1.25, sqrt(max(0.05, 1.0 - d * d))));
    vec3 lum = normalize(vec3(LUM * 0.8, 0.75));
    c = v_teinte * (0.62 + 0.52 * max(0.0, dot(n, lum)) + 0.12 * u_sombre);
    c += 0.10 * smoothstep(0.75, 1.0, d) * max(0.0, dot(q, LUM));
    c = mix(c, vec3(1.0), 0.75 * smoothstep(0.17, 0.05, length((q - vec2(-0.30, 0.38)) * vec2(1.0, 1.5))));
  } else {
    // margelle : le tour extérieur, plus bas, puis le dessus
    float bas = length(v_p + vec2(0.0, 0.16 * r));
    a = clamp(R - min(l, bas) + 0.5, 0.0, 1.0);
    if (a <= 0.0) discard;
    c = pierre * mix(0.70, 0.52, u_sombre);
    float dessus = clamp(R - l + 0.5, 0.0, 1.0);
    float bord = (l - r) / (R - r);
    vec2 n = v_p / max(l, 1e-3);
    float biseau = smoothstep(0.62, 1.0, bord) - smoothstep(0.38, 0.0, bord);
    c = mix(c, clamp(pierre * (0.97 + 0.13 * biseau * dot(n, LUM)), 0.0, 1.0), dessus);
    float trou = clamp(r - l + 0.5, 0.0, 1.0);
    if (trou > 0.0) {
      // la paroi du nord, de plus en plus sombre, avec ses assises de pierre
      float vide = prof * (1.0 - part);
      float haut = sqrt(max(0.0, r * r - v_p.x * v_p.x));
      float d = clamp((haut - v_p.y) / max(prof, 1.0), 0.0, 1.0);
      vec3 mur = pierre * mix(0.78, 0.30, sqrt(d)) * (0.92 + 0.16 * dot(vec2(v_p.x / r, 0.0), -LUM));
      float assise = abs(fract(d * 6.0) - 0.5);
      mur *= 1.0 - 0.16 * smoothstep(0.38, 0.5, assise) * smoothstep(13.0, 26.0, r);
      // l'eau, au fond ; l'ombre de la margelle y tombe du nord-ouest
      vec2 e = v_p + vec2(0.0, vide);
      float surf = clamp(r - length(e) + 0.5, 0.0, 1.0);
      float ombree = smoothstep(r * 0.92, r * 1.08, length(v_p - vec2(0.34, -0.20) * (vide + 0.25 * r)));
      vec3 eau = v_teinte * mix(1.04, 0.74, ombree) * mix(1.0, 0.86, 1.0 - part);
      eau += 0.12 * smoothstep(r * 0.80, r * 0.97, length(e)) * (1.0 - v_teinte);
      vec2 k = (e - vec2(0.20, -0.42) * r) / (r * vec2(0.34, 0.10));
      eau = mix(eau, vec3(1.0), 0.42 * smoothstep(1.0, 0.3, length(k)));
      c = mix(c, mix(mur, eau, surf), trou);
    }
  }
  c = mix(c, vec3(1.0), 0.20 * v_f.w);
  a *= u_opacite;
  o = vec4(clamp(c, 0.0, 1.0) * a, a);
}`;
// Ballon de baudruche, penché vers son attache : la moitié du haut est ronde, celle du bas s'effile jusqu'au nœud
const FS_BALLON = `${COMMUN}
void main() {
  float r = v_f.x;
  if (u_ombre > 0.5) {
    ombre((1.0 - smoothstep(r * 0.35, r * 1.5, length(v_p * vec2(0.9, 1.3)))) * mix(0.13, 0.3, u_sombre));
    return;
  }
  float c0 = cos(v_f.y), s0 = sin(v_f.y);
  vec2 q = vec2(c0 * v_p.x - s0 * v_p.y, s0 * v_p.x + c0 * v_p.y) / r;
  float ry = q.y > 0.0 ? 1.08 : 1.26;
  float t = clamp(q.y / ry, -1.0, 1.0);
  float bas = max(0.0, -t);
  float large = sqrt(max(0.0, 1.0 - t * t)) * (1.0 - 0.20 * bas * bas);
  float corps = clamp((large - abs(q.x)) * r * mix(1.0, 0.75, abs(t)) + 0.5, 0.0, 1.0) * step(abs(q.y), ry);
  // nœud : un petit cône sous la pointe
  float k = (-1.20 - q.y) / 0.22;
  float noeud = step(0.0, k) * step(k, 1.0) * clamp((0.05 + 0.10 * k - abs(q.x)) * r + 0.5, 0.0, 1.0);
  float a = max(corps, noeud);
  if (a <= 0.0) discard;
  float nx = clamp(q.x / max(large, 0.05), -1.0, 1.0) * sqrt(max(0.0, 1.0 - t * t));
  vec3 n = vec3(c0 * nx + s0 * t, -s0 * nx + c0 * t, sqrt(max(0.0, 1.0 - nx * nx - t * t)));
  const vec3 LUM = normalize(vec3(-0.50, 0.58, 0.64));
  float jour = max(0.0, dot(n, LUM));
  // latex : la couleur se renforce au bord, où l'on regarde à travers plus de matière
  float bord = 1.0 - n.z;
  vec3 c = v_teinte * (0.60 + 0.46 * jour);
  c = mix(c, v_teinte * v_teinte * (0.55 + 0.4 * jour), 0.55 * bord * bord);
  c += v_teinte * 0.20 * smoothstep(0.35, 0.95, dot(n, normalize(vec3(0.6, -0.5, 0.35)))); // jour qui traverse
  c = mix(c, vec3(1.0), 0.05 * mix(1.0, 0.4, u_sombre));
  float eclat = pow(max(0.0, dot(reflect(-LUM, n), vec3(0.0, 0.0, 1.0))), 46.0);
  c = mix(c, vec3(1.0), 0.85 * eclat * smoothstep(2.5, 6.0, r));
  if (corps < noeud) c = v_teinte * 0.62;
  c = mix(c, vec3(1.0), 0.25 * v_f.w);
  a *= u_opacite;
  o = vec4(clamp(c, 0.0, 1.0) * a, a);
}`;
const FS_FIL = `${COMMUN}
void main() {
  float a = clamp(1.05 - abs(v_p.y), 0.0, 1.0) * mix(0.62, 0.5, u_sombre) * u_opacite;
  a *= mix(0.4, 1.0, clamp(v_p.x / v_f.z, 0.0, 1.0)); // les ficelles d'un gros bouquet se rejoignent sans faire un cône plein
  o = vec4(v_teinte * a, a);
}`;

// Bassin de station d'épuration : un muret blanc, l'eau en contrebas, la passerelle tournante (son sens est l'angle)
const FS_BASSIN = `${COMMUN}
void main() {
  float r = v_f.x, h = v_f.z;
  if (u_ombre > 0.5) {
    ombre((1.0 - smoothstep(r * 0.84, r + 1.5, balaye(v_p, vec2(0.6, -0.36) * h))) * mix(0.34, 0.5, u_sombre));
    return;
  }
  const vec2 LUM = vec2(-0.86, 0.5);
  vec2 p = v_p - vec2(0.0, h);
  float a = clamp(0.5 - (balaye(v_p, vec2(0.0, h)) - r), 0.0, 1.0);
  if (a <= 0.0) discard;
  float l = length(p);
  vec2 n = p / max(l, 1e-3);
  vec3 blanc = mix(vec3(0.985, 0.972, 0.945), vec3(0.80, 0.835, 0.89), u_sombre);
  // flanc du muret, puis sa margelle, plus claire vers la lumière
  vec3 c = blanc * (0.60 + 0.16 * dot(vec2(clamp(v_p.x / r, -1.0, 1.0), 0.0), LUM));
  c = mix(c, blanc * (0.95 + 0.07 * dot(n, LUM)), clamp(0.5 - (l - r), 0.0, 1.0));
  // l'eau : l'ombre du muret au nord-ouest, un éclat au sud-est, un rond à peine plus clair
  float re = r - max(1.1, r * 0.11);
  float w = l / re;
  vec3 eau = v_teinte * (0.97 + 0.05 * dot(p / re, -LUM));
  eau *= 1.0 - 0.34 * smoothstep(re - 1.0 - r * 0.10, re, length(p - LUM * r * 0.05)) * max(0.0, dot(n, LUM));
  eau = mix(eau, eau + 0.16 * (1.0 - eau), smoothstep(0.09, 0.0, abs(w - 0.62)) * 0.5 * smoothstep(9.0, 20.0, r));
  c = mix(c, eau, clamp(0.5 - (l - re), 0.0, 1.0));
  // passerelle et son ombre, puis le pivot
  vec2 u = vec2(cos(v_f.y), sin(v_f.y));
  float e = max(0.55, r * 0.045);
  vec2 q = p - vec2(0.05, -0.05) * r;
  float ombreP = max(abs(dot(q, vec2(-u.y, u.x))) - e, max(-dot(q, u), dot(q, u) - re));
  c = mix(c, c * 0.72, clamp(0.5 - ombreP, 0.0, 1.0) * clamp(0.5 - (l - re), 0.0, 1.0));
  float pont = max(abs(dot(p, vec2(-u.y, u.x))) - e, max(-dot(p, u), dot(p, u) - r * 0.96));
  c = mix(c, blanc, clamp(0.5 - pont, 0.0, 1.0));
  c = mix(c, blanc, clamp(0.5 - (l - max(1.0, r * 0.11)), 0.0, 1.0));
  c = mix(c, vec3(1.0), 0.20 * v_f.w);
  a *= u_opacite;
  o = vec4(clamp(c, 0.0, 1.0) * a, a);
}`;

// Objet flottant : une case de la planche (couleur prémultipliée par la transparence)
const FS_IMAGE = `${COMMUN}
uniform sampler2D u_planche;
uniform vec2 u_cases;
void main() {
  vec2 q = vec2(v_p.x, -v_p.y) / ${2 * MARGE_IMAGE} + 0.5;
  vec2 c = vec2(mod(v_f.y, u_cases.x), floor(v_f.y / u_cases.x));
  vec4 t = texture(u_planche, (c + clamp(q, 0.01, 0.99)) / u_cases);
  t.rgb = mix(t.rgb, vec3(t.a), 0.16 * v_f.w * step(length(v_p), 1.15));
  o = t * u_opacite;
}`;
const FS_LIEN = `${COMMUN}
void main() {
  float a = clamp(v_f.x + 0.5 - abs(v_p.y), 0.0, 1.0) * u_opacite * 0.9 * v_f.w;
  o = vec4(v_teinte * a, a);
}`;

// Plaquette de médicaments : huit bulles en deux rangs, deux par nombre (bulle, medicaments.ts). Chaque gélule a la taille
// de ce qu'on a trouvé ; bulle vide : rien ; bulle pleine et grise : analyse trop peu sensible ; pas de bulle : pas cherchée.
const FS_PLAQUETTE = `${COMMUN}
flat in vec3 v_c0;
float boite(vec2 p, vec2 b, float c) { vec2 q = abs(p) - b + c; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - c; }
float pilule(vec2 p, float l, float r) { return length(vec2(max(abs(p.x) - l, 0.0), p.y)) - r; }
void main() {
  float r = v_f.x, h = v_f.z;
  vec2 dim = vec2(r, r * 0.46);
  if (u_ombre > 0.5) {
    ombre((1.0 - smoothstep(-r * 0.05, r * 0.07 + 1.5, boite(v_p - vec2(0.5, -0.5) * (h + r * 0.03), dim, r * 0.1))) * mix(0.34, 0.6, u_sombre));
    return;
  }
  vec2 p = v_p - vec2(0.0, h);
  float dessus = boite(p, dim, r * 0.1);
  float a = clamp(0.5 - boite(v_p - vec2(0.0, h * 0.5), dim + vec2(0.0, h * 0.5), r * 0.1), 0.0, 1.0);
  if (a <= 0.0) discard;
  const vec2 LUM = vec2(-0.86, 0.5);
  float net = smoothstep(20.0, 40.0, r);
  vec3 alu = mix(vec3(0.75, 0.79, 0.825), vec3(0.33, 0.39, 0.50), u_sombre);
  // l'aluminium : un reflet en travers, un gaufrage en losanges quand il se voit
  vec3 c = alu * (1.0 + 0.10 * sin(dot(p, vec2(0.8, 0.6)) / r * 3.1 + 0.8));
  vec2 g = fract(vec2(p.x + p.y, p.x - p.y) / (r * 0.075)) - 0.5;
  c *= 1.0 + 0.10 * net * (max(abs(g.x), abs(g.y)) - 0.38);
  c = mix(c, c + 0.35 * (1.0 - c), smoothstep(-1.6, -0.2, dessus) * step(0.0, dot(p, LUM)));
  c = mix(alu * 0.55, c, clamp(0.5 - dessus, 0.0, 1.0));
  // la bulle de cette case
  vec2 pas = vec2(r * 0.475, r * 0.43);
  vec2 k = clamp(floor(vec2(p.x / pas.x + 2.0, 1.0 - p.y / pas.y)), vec2(0.0), vec2(3.0, 1.0));
  vec2 q = p - vec2((k.x - 1.5) * pas.x, (0.5 - k.y) * pas.y);
  float i = k.y * 4.0 + k.x;
  float deux = i < 1.5 ? v_c0.x : i < 3.5 ? v_c0.y : i < 5.5 ? v_c0.z : v_f.y;
  float code = mod(i, 2.0) < 0.5 ? floor(deux / 64.0) : mod(deux, 64.0);
  if (code < 61.5 || code > 62.5) {
    float rb = r * 0.158, l = r * 0.058;
    float b = pilule(q, l, rb);
    float dedans = clamp(0.5 - b, 0.0, 1.0);
    vec2 n = vec2(sign(q.x) * max(abs(q.x) - l, 0.0), q.y) / rb;
    // collerette pressée dans la feuille
    c *= 1.0 - 0.26 * (1.0 - smoothstep(0.0, r * 0.035 + 0.8, b)) * (0.6 - 0.6 * dot(normalize(n + 1e-4), LUM));
    if (code > 62.5) {
      vec3 plein = mix(vec3(0.79, 0.77, 0.73), vec3(0.50, 0.54, 0.62), u_sombre) * (0.93 + 0.20 * dot(n, LUM));
      c = mix(c, plein, dedans);
    } else {
      c = mix(c, alu * (0.80 - 0.10 * dot(n, LUM)), dedans * 0.8);
      if (code > 0.5) {
        float s = code / 61.0;
        float rg = rb * 0.90 * s, lg = (l + rb * 0.10) * s;
        // en dessous d'un pixel et demi, la gélule garde de quoi se voir
        rg = max(rg, 1.1); lg = max(lg, 0.4);
        c *= 1.0 - 0.35 * dedans * (1.0 - smoothstep(-rg * 0.3, rg * 0.5, pilule(q - vec2(0.3, -0.45) * rg, lg, rg)));
        float d = pilule(q, lg, rg);
        vec2 m = vec2(sign(q.x) * max(abs(q.x) - lg, 0.0), q.y) / rg;
        float z = sqrt(max(0.0, 1.0 - dot(m, m)));
        float jour = max(0.0, dot(vec3(m, z), normalize(vec3(-0.58, 0.55, 0.62))));
        vec3 blanc = mix(vec3(0.985, 0.98, 0.96), vec3(0.89, 0.91, 0.95), u_sombre);
        vec3 gel = mix(v_teinte, blanc, clamp(q.x + 0.5, 0.0, 1.0)) * (0.62 + 0.46 * jour);
        gel *= 1.0 - 0.25 * net * (1.0 - smoothstep(0.4, 1.3, abs(q.x)));
        gel = mix(gel, vec3(1.0), 0.75 * pow(jour, 40.0) * smoothstep(3.0, 6.0, rg));
        c = mix(c, gel, clamp(0.5 - d, 0.0, 1.0));
      }
      // le plastique : un liseré et un reflet au nord-ouest
      float bordB = smoothstep(0.72, 1.0, length(n));
      c = mix(c, vec3(1.0), dedans * bordB * (0.16 + 0.34 * max(0.0, dot(n, LUM))) * mix(1.0, 0.6, u_sombre));
      float eclat = 1.0 - smoothstep(0.05, 0.13, abs(length(n - vec2(0.0, -0.18)) - 0.78));
      c = mix(c, vec3(1.0), dedans * net * eclat * smoothstep(0.35, 0.8, n.y) * step(abs(q.x), l + rb * 0.25) * mix(0.55, 0.35, u_sombre));
    }
  }
  c = mix(c, vec3(1.0), 0.18 * v_f.w);
  a *= u_opacite;
  o = vec4(clamp(c, 0.0, 1.0) * a, a);
}`;

// Cristal : un prisme à six pans terminé en pointe, trois pans visibles, une arête vive entre deux pans
const FS_CRISTAL = `${COMMUN}
void main() {
  float r = v_f.x, h = v_f.z;
  if (u_ombre > 0.5) {
    ombre((1.0 - smoothstep(r * 0.35, r * 1.15, balaye(v_p, vec2(sin(v_f.y) * h * 0.8 + h * 0.34, -h * 0.26)))) * mix(0.26, 0.42, u_sombre));
    return;
  }
  vec2 s = vec2(sin(v_f.y), cos(v_f.y)), n = vec2(s.y, -s.x);
  float x = dot(v_p, n), y = dot(v_p, s);
  float hasard = fract(sin(v_f.y * 91.7 + h * 3.1) * 437.5);
  // le cristal s'évase un peu, puis se ferme en pointe décentrée
  float col = 0.72 * h, bout = clamp((y - col) / (h - col), 0.0, 1.0);
  float w = r * mix(mix(0.78, 1.0, clamp(y / col, 0.0, 1.0)), 0.0, bout);
  float u = x - (hasard - 0.5) * 0.5 * r * bout;
  float pente = bout > 0.0 ? cos(atan(r / (h - col))) : 1.0;
  float bord = max((abs(u) - w) * pente, max(-y - r * 0.35 * sqrt(max(0.0, 1.0 - u * u / (r * r))), y - h));
  float a = clamp(0.5 - bord, 0.0, 1.0);
  if (a <= 0.0) discard;
  const vec2 LUM = vec2(-0.86, 0.5);
  float q = u / max(w, 0.5);
  float g = -0.42 + 0.3 * (hasard - 0.5), d = g + 0.86;
  float jourG = dot(-n, LUM), jourD = dot(n, LUM);
  float px = 0.5 / max(w, 0.5);
  float dansG = 1.0 - smoothstep(g - px, g + px, q), dansD = smoothstep(d - px, d + px, q);
  float jour = 0.90 + 0.10 * hasard;
  jour = mix(jour, 0.80 + 0.36 * jourG, dansG);
  jour = mix(jour, 0.80 + 0.36 * jourD, dansD);
  // les pans de la pointe regardent le ciel
  float tete = smoothstep(col - 0.8, col + 0.8, y);
  jour *= mix(1.0, 1.16 + 0.10 * (dansG - dansD), tete);
  vec3 c = v_teinte * mix(jour, jour * 1.06, u_sombre);
  c *= mix(0.52, 1.0, smoothstep(-r * 0.3, r * 1.7, y)); // le pied se perd dans la druse
  float net = smoothstep(2.0, 5.0, r);
  float arete = max(1.0 - smoothstep(0.0, 0.9, abs(q - g) * w), 1.0 - smoothstep(0.0, 0.9, abs(q - d) * w));
  c = mix(c, c + 0.42 * (1.0 - c), arete * net * 0.7);
  c = mix(c, c + 0.35 * (1.0 - c), (1.0 - smoothstep(0.0, 1.0, abs(y - col))) * net * 0.6);
  // reflet du ciel en travers du pan du milieu
  float eclat = (1.0 - smoothstep(0.05, 0.16, abs(q - (g + d) * 0.5 + 0.14))) * smoothstep(0.18, 0.4, y / h) * (1.0 - smoothstep(0.52, 0.7, y / h));
  c = mix(c, vec3(1.0), 0.34 * eclat * net);
  c = mix(c, vec3(1.0), 0.24 * v_f.w);
  a *= u_opacite;
  o = vec4(clamp(c, 0.0, 1.0) * a, a);
}`;

// Une couche de décharge : un tas aplati, au contour un peu irrégulier (l'angle n'est qu'une graine, le même pour
// toutes les couches d'une butte)
const FS_BUTTE = `${COMMUN}
float rayon(vec2 d) {
  float a = atan(d.y, d.x), s = v_f.y;
  return v_f.x * (1.0 + 0.035 * cos(2.0 * a + s) + 0.028 * cos(3.0 * a + s * 1.7) + 0.014 * cos(5.0 * a + s * 2.3)) / 1.077;
}
void main() {
  float r = v_f.x, h = v_f.z;
  if (u_ombre > 0.5) {
    ombre((1.0 - smoothstep(r * 0.7, r * 1.08, balaye(v_p, vec2(0.6, -0.36) * h))) * mix(0.26, 0.42, u_sombre));
    return;
  }
  const vec2 LUM = vec2(-0.86, 0.5);
  vec2 q = v_p - vec2(0.0, clamp(v_p.y, 0.0, h));
  float bord = length(q) - rayon(q);
  float a = clamp(0.5 - bord, 0.0, 1.0);
  if (a <= 0.0) discard;
  vec2 p = v_p - vec2(0.0, h);
  float dessus = length(p) - rayon(p);
  vec2 n = p / max(length(p), 1e-3);
  float f = dot(n, LUM);
  vec3 flanc = v_teinte * (0.62 + 0.24 * dot(normalize(q + vec2(0.0, -1e-3)), LUM));
  float arete = smoothstep(-0.16 * r - 1.4, -0.3, dessus);
  vec3 c = v_teinte * (1.02 + 0.05 * dot(p / r, LUM));
  c = mix(c, c + 0.30 * (1.0 - c), arete * max(f, 0.0));
  c *= 1.0 - 0.26 * arete * max(-f, 0.0);
  c = mix(flanc, c, clamp(0.5 - dessus, 0.0, 1.0));
  c = mix(c, vec3(1.0), 0.20 * v_f.w);
  a *= u_opacite;
  o = vec4(clamp(c, 0.0, 1.0) * a, a);
}`;

// Cheminée d'incinérateur : un socle, un fût qui s'affine, sa bande claire, et le foyer qui rougeoie à la bouche
const FS_CHEMINEE = `${COMMUN}
void main() {
  float r = v_f.x, h = v_f.z, g = r * 0.8;
  if (u_ombre > 0.5) {
    vec2 b = vec2(0.6, -0.36) * h;
    float t = clamp(dot(v_p, b) / max(dot(b, b), 1e-4), 0.0, 1.0);
    ombre((1.0 - smoothstep(-r * 0.25, r * 0.2, length(v_p - b * t) - g * (1.0 - 0.36 * t))) * mix(0.26, 0.42, u_sombre));
    return;
  }
  vec2 p = v_p - vec2(0.0, h);
  float t = clamp(v_p.y / h, 0.0, 1.0);
  float rf = g * (1.0 - 0.36 * t), rh = g * 0.64;
  float fut = max(abs(v_p.x) - rf, max(-v_p.y, v_p.y - h));
  float socle = length(v_p) - r;
  float haut = length(p) - rh;
  float a = clamp(0.5 - min(min(fut, haut), socle), 0.0, 1.0);
  if (a <= 0.0) discard;
  float x = clamp(v_p.x / rf, -1.0, 1.0);
  float jour = 0.86 - 0.30 * x - 0.16 * x * x;
  // la bande suit la rondeur du fût, vu d'un peu haut
  float th = clamp((v_p.y + rf * (1.0 - sqrt(1.0 - x * x)) * 0.8 + rf * 0.6) / h, 0.0, 1.2);
  vec3 bande = mix(vec3(0.957, 0.945, 0.918), vec3(0.227, 0.290, 0.388), u_sombre);
  float e = 0.8 / h;
  vec3 c = mix(v_teinte, bande, smoothstep(0.78 - e, 0.78 + e, th) * (1.0 - smoothstep(0.91 - e, 0.91 + e, th))) * jour;
  c = mix(v_teinte * (0.72 - 0.16 * v_p.x / r), c, clamp(0.5 - min(fut, haut), 0.0, 1.0));
  c = mix(c, v_teinte * 1.12, clamp(0.5 - haut, 0.0, 1.0));
  float feu = length(p) - rh * 0.70;
  c = mix(c, mix(vec3(1.0, 0.416, 0.169), vec3(1.0, 0.72, 0.42), smoothstep(0.0, -rh * 0.7, feu)), clamp(0.5 - feu, 0.0, 1.0));
  c = mix(c, vec3(1.0), 0.20 * v_f.w);
  a *= u_opacite;
  o = vec4(clamp(c, 0.0, 1.0) * a, a);
}`;

// Maison : son image dans la planche ; les bords, calculés à une autre taille, sont lissés par les niveaux de détail
const FS_MAISON = `#version 300 es
precision highp float;
in vec2 v_p;
flat in vec3 v_teinte;
flat in vec4 v_f;
in vec2 v_uv;
uniform sampler2D u_planche;
uniform float u_opacite;
out vec4 o;
void main() {
  float n = floor(v_teinte.x + 0.5);
  vec2 c = vec2(mod(n, 5.0) + v_uv.x, 3.0 - floor(n / 5.0) + v_uv.y) / vec2(5.0, 4.0);
  o = texture(u_planche, c, -0.6);
  o.rgb = mix(o.rgb, vec3(o.a), 0.24 * v_f.w);
  o *= u_opacite;
}`;

// Gerbe d'une balise de radioactivité : une trace par nanosievert par heure. L'angle porte les deux nombres : traces
// venues du sol + mille fois celles du ciel, puis une fraction qui sert de graine. Leur direction n'est pas une donnée.
const FS_GERBE = `${COMMUN}
float alea(float n) { return fract(sin(n * 12.9898 + v_f.y * 0.731) * 43758.5453); }
float traceSol(vec2 p, float r, float n, float gras) {
  if (n < 0.5) return 0.0;
  float l = length(p), pas = 6.2831853 / n, a = atan(p.y, p.x), couvert = 0.0;
  float k0 = floor(a / pas);
  // chaque trace part dans son secteur et se courbe d'un secteur ou deux au plus : ses voisines suffisent
  for (float i = -3.0; i <= 3.0; i++) {
    float k = mod(k0 + i, n);
    float t = (k + 0.15 + 0.7 * alea(k)) * pas;
    float court = min(2.0 * pas, 0.5) * (alea(k + 300.0) * 2.0 - 1.0);
    float bout = r * (0.42 + 0.58 * alea(k + 600.0)) * (1.0 + 0.2 * sin(t));
    float e = a - t - court * l / r;
    e = abs(e - 6.2831853 * floor(e / 6.2831853 + 0.5));
    float d = e < 1.5 ? sin(e) * l : l;
    float g = gras * mix(1.15, 0.45, clamp(l / bout, 0.0, 1.0));
    couvert = max(couvert, clamp(0.5 + g - d, 0.0, 1.0) * clamp(0.5 + bout - l, 0.0, 1.0));
  }
  return couvert;
}
void main() {
  float r = v_f.x, h = v_f.z;
  float code = floor(v_f.y), ciel = floor(code / 1000.0), sol = code - 1000.0 * ciel;
  float gras = max(0.55, r * 0.0125);
  if (u_ombre > 0.5) {
    ombre(traceSol(v_p - vec2(0.12, -0.09) * r, r, sol, gras * 1.8) * mix(0.16, 0.34, u_sombre));
    return;
  }
  float a = traceSol(v_p, r, sol, gras);
  vec3 c = v_teinte * (1.0 + 0.12 * dot(normalize(v_p + 1e-3), vec2(-0.86, 0.5)));
  // les rayons cosmiques : des traits presque droits, chacun dans sa colonne
  float large = r * 0.25, pas = 2.0 * large / max(ciel, 1.0), k0 = floor((v_p.x + large) / pas);
  float bleu = 0.0;
  for (float i = -2.0; i <= 2.0; i++) {
    float k = k0 + i;
    if (k < 0.0 || k >= ciel) continue;
    float x = -large + (k + 0.2 + 0.6 * alea(k + 900.0)) * pas;
    float b = h * (0.10 + 0.42 * alea(k + 1200.0)), t = b + (h - b) * (0.45 + 0.55 * alea(k + 1500.0));
    float g = gras * 0.85 * mix(1.0, 0.4, clamp((v_p.y - b) / (t - b), 0.0, 1.0));
    bleu = max(bleu, clamp(0.5 + g - abs(v_p.x - x), 0.0, 1.0) * clamp(0.5 + min(v_p.y - b, t - v_p.y), 0.0, 1.0));
  }
  c = mix(c, mix(vec3(0.173, 0.475, 0.659), vec3(0.435, 0.765, 1.0), u_sombre), bleu);
  a = max(a, bleu);
  // la balise elle-même
  float balise = clamp(0.5 - (length(v_p) - max(1.6, r * 0.055)), 0.0, 1.0);
  c = mix(c, mix(vec3(0.106, 0.165, 0.2), vec3(1.0), u_sombre), balise);
  a = max(a, balise);
  if (a <= 0.0) discard;
  c = mix(c, mix(vec3(0.0), vec3(1.0), u_sombre), 0.28 * v_f.w);
  a *= u_opacite;
  o = vec4(clamp(c, 0.0, 1.0) * a, a);
}`;

const SOURCES: Record<Forme, string> = { prisme: FS_PRISME, boule: FS_BOULE, tube: FS_TUBE, bassin: FS_BASSIN, puits: FS_PUITS, plaquette: FS_PLAQUETTE, maison: FS_MAISON, image: FS_IMAGE, objet: FS_IMAGE, lien: FS_LIEN, cristal: FS_CRISTAL, butte: FS_BUTTE, cheminee: FS_CHEMINEE, ballon: FS_BALLON, fil: FS_FIL, ulve: COMMUN + FS_ULVE, gerbe: FS_GERBE, brique: COMMUN + FS_BRIQUE, trou: COMMUN + FS_TROU, encre: COMMUN + FS_ENCRE };
const NUMERO: Record<Forme, number> = { prisme: 0, boule: 1, tube: 2, bassin: 3, puits: 4, plaquette: 8, maison: 5, image: 6, lien: 7, cristal: 9, butte: 12, cheminee: 13, ballon: 14, fil: 15, ulve: 10, gerbe: 11, brique: 16, trou: 17, encre: 18, objet: 19 };
const UNIFORMES = ["u_matrix", "u_ecran", "u_ech", "u_forme", "u_ombre", "u_vise", "u_sombre", "u_opacite", "u_etage", "u_faces", "u_tour", "u_cadre", "u_planche", "u_passage", "u_cases"] as const;
type Prog = { p: WebGLProgram; loc: Record<string, WebGLUniformLocation | null> };
type Charge = Lot & { n: number; vao: WebGLVertexArrayObject | null; vbo: WebGLBuffer | null };

export class VolumeLayer implements CustomLayerInterface {
  readonly type = "custom" as const;
  readonly renderingMode = "2d" as const;
  readonly id: string;
  /** volumes dessinés à la dernière image (tests, débogage) */
  dessines = 0;
  private map: MLMap | null = null;
  private progs: Partial<Record<Forme, Prog>> = {};
  private planche: WebGLTexture | null = null;
  private echec = false;
  private lots: Charge[] = [];
  private aJeter: Charge[] = [];
  /** planches demandées ; null : en route */
  private planches = new Map<string, WebGLTexture | HTMLImageElement | null>();
  private origine: [number, number] = [0.5, 0.35];
  private debut = 0;
  private duree = 0;
  private opacite: (zoom: number) => number = () => 1;
  private vise: [number, number] = [-1, -1];
  private readonly sombre: boolean;

  constructor(id: string, sombre: boolean) {
    this.id = id;
    this.sombre = sombre;
  }
  onAdd(map: MLMap) {
    this.map = map;
  }
  onRemove(_map: MLMap, gl: WebGL2RenderingContext) {
    this.jeter(gl, [...this.lots, ...this.aJeter]);
    for (const p of Object.values(this.progs)) gl.deleteProgram(p.p);
    for (const t of this.planches.values()) if (t && !(t instanceof HTMLImageElement)) gl.deleteTexture(t);
    this.planches.clear();
    gl.deleteTexture(this.planche);
    this.planche = null;
  }
  private jeter(gl: WebGL2RenderingContext, l: Charge[]) {
    for (const c of l) {
      gl.deleteBuffer(c.vbo);
      gl.deleteVertexArray(c.vao);
    }
  }
  get vide() {
    return !this.lots.length;
  }
  /** Part écoulée de la transition en cours (1 : finie). */
  avancee() {
    if (!this.duree) return 1;
    const t = Math.min(1, (performance.now() - this.debut) / this.duree);
    return 1 - (1 - t) ** 3;
  }
  /** Remplace les volumes ; `duree` : temps du passage de « avant » à « après » ; sans valeur, celui en cours continue. */
  setLots(lots: Lot[], opacite: (zoom: number) => number, duree?: number) {
    this.aJeter.push(...this.lots);
    this.lots = lots.map((l) => ({ ...l, n: l.donnees.length / FLOTTANTS, vao: null, vbo: null }));
    this.opacite = opacite;
    this.vise = [-1, -1];
    if (duree !== undefined) {
      this.duree = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : duree;
      this.debut = performance.now();
    }
    this.map?.triggerRepaint();
  }

  /** Volume visible en ce point de l'écran (pixels) : le plus au sud passe devant. */
  toucher(px: number, py: number): { cle: unknown; lot: number; i: number; pied: { x: number; y: number } } | null {
    const { map } = this;
    if (!map || this.opacite(map.getZoom()) < 0.5) return null;
    const taille = 512 * 2 ** map.getZoom();
    const c = map.getCenter();
    const { clientWidth: w, clientHeight: h } = map.getCanvas();
    const [cx, cy] = [mercX(c.lng), mercY(c.lat)];
    const t = this.avancee();
    // les gerbes s'entremêlent : la balise la plus proche répond
    let proche: ReturnType<VolumeLayer["toucher"]> = null;
    let ecart = Infinity;
    for (let l = this.lots.length - 1; l >= 0; l--) {
      const lot = this.lots[l];
      if (lot.forme === "fil") continue;
      const e = lot.echelle(map.getZoom());
      if (lot.forme === "lien") continue;
      const d = lot.donnees;
      for (let i = lot.n - 1; i >= 0; i--) {
        const o = i * FLOTTANTS;
        const r = d[o + 4] * e.rayon;
        const haut = (d[o + 6] + (d[o + 7] - d[o + 6]) * t) * e.haut;
        if (lot.forme === "objet") {
          const g = r * (d[o + 6] + (d[o + 7] - d[o + 6]) * t);
          const de = (k: number) => (d[o + 8 + k] * (1 - t) + d[o + 2 + k] * t) * e.rayon;
          const pied = { x: w / 2 + (d[o] - cx) * taille + de(0), y: h / 2 + (d[o + 1] - cy) * taille - de(1) };
          const [large, bas, haut] = lot.prise ?? [1, -1, 1];
          const v = (pied.y - py) / g - d[o + 11];
          if (Math.abs(px - pied.x) <= large * g && v >= bas && v <= haut) return { cle: lot.cles?.[i], lot: l, i, pied };
          continue;
        }
        const image = lot.forme === "image";
        const [ici, px_] = image ? [1 - (e.passage ?? 0), e.passage ?? 0] : lot.forme === "trou" ? [1 - (e.passage ?? 0), 1] : [0, 1];
        const x = w / 2 + (d[o] + d[o + 8] * ici - cx) * taille + d[o + 2] * e.rayon * px_;
        const y = h / 2 + (d[o + 1] + d[o + 9] * ici - cy) * taille - d[o + 3] * e.rayon * px_;
        const dx = px - x;
        const dy = y - py; // vers le haut
        if (lot.forme === "cristal") {
          if (!(haut > 0) || Math.abs(dx) > r + haut || Math.abs(dy) > r + haut) continue;
          const [sx, sy] = [Math.sin(d[o + 5]), Math.cos(d[o + 5])];
          const part = Math.max(0, Math.min(1, (dx * sx + dy * sy) / haut));
          if (Math.hypot(dx - sx * haut * part, dy - sy * haut * part) <= r * (1 - 0.7 * Math.max(0, part - 0.7) / 0.3)) return { cle: lot.cles?.[i], lot: l, i, pied: { x, y } };
          continue;
        }
        if (lot.forme === "trou") {
          // le pied est la vraie place de la commune, pas celle du trou écarté
          if (Math.hypot(dx, dy) <= Math.max(r, 3)) return { cle: lot.cles?.[i], lot: l, i, pied: { x: w / 2 + (d[o] - cx) * taille, y: h / 2 + (d[o + 1] - cy) * taille } };
          continue;
        }
        if (Math.abs(dx) > (lot.forme === "ballon" ? r * 1.1 : lot.forme === "puits" ? r * MARGELLE : r)) continue;
        if (lot.forme === "gerbe") {
          const d = Math.min(Math.hypot(dx, dy), Math.abs(dx) < r * 0.25 && dy > 0 && dy < haut ? Math.abs(dx) : Infinity);
          if (d < Math.min(ecart, r * 0.7)) {
            ecart = d;
            proche = { cle: lot.cles?.[i], lot: l, i, pied: { x, y } };
          }
          continue;
        }
        const pris =
          image ? Math.hypot(dx, dy) <= r : lot.forme === "ballon" ? Math.hypot(dx, dy) <= r * 1.1 : lot.forme === "puits" ? Math.hypot(dx, dy) <= r * MARGELLE : lot.forme === "encre" ? Math.hypot(dx, dy) <= Math.max(r * 0.92, 4) : lot.forme === "brique" ? dy >= -r && dy <= r + haut * 1.3 : lot.forme === "maison" ? dy > -r * 0.9 && dy < r * 1.05 : lot.forme === "boule" ? Math.hypot(dx, dy - haut * 0.51) <= r : lot.forme === "plaquette" ? Math.abs(dy - haut) <= r * 0.46 : haut > 0 && Math.hypot(dx, dy - Math.max(0, Math.min(haut, dy))) <= r * 0.95;
        if (pris) return { cle: lot.cles?.[i], lot: l, i, pied: { x, y } };
      }
    }
    return proche;
  }
  /** Éclaircit un volume, ou aucun. */
  viser(v: { lot: number; i: number } | null) {
    const n: [number, number] = v ? [v.lot, v.i] : [-1, -1];
    if (n[0] === this.vise[0] && n[1] === this.vise[1]) return;
    this.vise = n;
    this.map?.triggerRepaint();
  }

  private programme(gl: WebGL2RenderingContext, f: Forme): Prog | null {
    const deja = this.progs[f];
    if (deja) return deja;
    const p = compileProgram(gl, VS, SOURCES[f]);
    if (!p) return null;
    return (this.progs[f] = { p, loc: Object.fromEntries(UNIFORMES.map((u) => [u, gl.getUniformLocation(p, u)])) });
  }
  /** Texture d'une planche, ou null tant qu'elle n'est pas arrivée. */
  private texture(gl: WebGL2RenderingContext, url: string): WebGLTexture | null {
    const p = this.planches.get(url);
    if (p === undefined) {
      this.planches.set(url, null);
      const img = new Image();
      img.onload = () => {
        this.planches.set(url, img);
        this.map?.triggerRepaint();
      };
      img.onerror = () => void this.planches.delete(url);
      img.src = url;
      return null;
    }
    if (!(p instanceof HTMLImageElement)) return p;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, p);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    this.planches.set(url, t);
    return t;
  }
  /** Planche des vingt maisons, dessinée une fois. */
  private lierPlanche(gl: WebGL2RenderingContext) {
    gl.activeTexture(gl.TEXTURE0);
    if (this.planche) return gl.bindTexture(gl.TEXTURE_2D, this.planche);
    const canvas = document.createElement("canvas");
    planche(canvas, 110, MAISON[this.sombre ? "sombre" : "clair"]);
    this.planche = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.planche);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  private televerser(gl: WebGL2RenderingContext, c: Charge) {
    // places comptées depuis un point voisin : en simple précision, elles trembleraient de près
    const f = new Float32Array(c.donnees);
    const [ox, oy] = this.origine;
    for (let o = 0; o < f.length; o += FLOTTANTS) {
      f[o] = c.donnees[o] - ox;
      f[o + 1] = c.donnees[o + 1] - oy;
    }
    c.vao ??= gl.createVertexArray();
    c.vbo ??= gl.createBuffer();
    gl.bindVertexArray(c.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, c.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, f, gl.STATIC_DRAW);
    [4, 4, 3, 3].reduce((de, n, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, FLOTTANTS * 4, de);
      gl.vertexAttribDivisor(i, 1);
      return de + n * 4;
    }, 0);
  }

  render(gl: WebGL2RenderingContext, args: CustomRenderMethodInput) {
    const { map } = this;
    if (this.aJeter.length) this.jeter(gl, this.aJeter.splice(0));
    this.dessines = 0;
    if (!map || this.echec || !this.lots.length) return;
    const z = map.getZoom();
    const opacite = this.opacite(z);
    if (opacite <= 0) return;
    const c = map.getCenter();
    const [cx, cy] = [mercX(c.lng), mercY(c.lat)];
    if (Math.hypot(cx - this.origine[0], cy - this.origine[1]) * 512 * 2 ** z > 20000) {
      this.origine = [cx, cy];
      for (const l of this.lots) if (l.vbo) this.televerser(gl, l);
    }
    const [ox, oy] = this.origine;
    const m = args.defaultProjectionData.mainMatrix as ArrayLike<number>;
    const mat = new Float32Array(16);
    for (let i = 0; i < 12; i++) mat[i] = m[i];
    for (let i = 0; i < 4; i++) mat[12 + i] = m[i] * ox + m[4 + i] * oy + m[12 + i];
    const { clientWidth: w, clientHeight: h } = map.getCanvas();
    const t = this.avancee();
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.STENCIL_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.lots.forEach((l, k) => {
      if (!l.n) return;
      const prog = this.programme(gl, l.forme);
      if (!prog) {
        this.echec = true;
        return;
      }
      if (!l.vbo) this.televerser(gl, l);
      gl.activeTexture(gl.TEXTURE0);
      const planche = l.planche && this.texture(gl, l.planche.url);
      if (l.planche && !planche) return;
      const { loc } = prog;
      const e = l.echelle(z);
      gl.useProgram(prog.p);
      gl.bindVertexArray(l.vao);
      gl.uniformMatrix4fv(loc.u_matrix, false, mat);
      gl.uniform2f(loc.u_ecran, w, h);
      gl.uniform3f(loc.u_ech, e.rayon, e.haut, t);
      gl.uniform1i(loc.u_forme, NUMERO[l.forme]);
      gl.uniform1i(loc.u_vise, this.vise[0] === k ? this.vise[1] : -1);
      gl.uniform1f(loc.u_sombre, this.sombre ? 1 : 0);
      gl.uniform1f(loc.u_opacite, opacite);
      gl.uniform1f(loc.u_etage, e.etage ?? 0);
      gl.uniform1i(loc.u_faces, l.faces ?? 6);
      if (l.forme === "maison") {
        this.lierPlanche(gl);
        gl.uniform1i(loc.u_planche, 0);
        gl.uniform4f(loc.u_cadre, CADRE.x0, CADRE.y0, CADRE.x1, CADRE.y1);
      }
      const tour = (2 * Math.PI) / (l.faces ?? 6);
      gl.uniform2f(loc.u_tour, Math.cos(tour), Math.sin(tour));
      gl.uniform1f(loc.u_passage, e.passage ?? 0);
      if (l.planche && planche) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, planche);
        gl.uniform1i(loc.u_planche, 0);
        gl.uniform2f(loc.u_cases, l.planche.colonnes, l.planche.lignes);
      }
      // l'ombre d'une image est déjà dans la planche ; un cordage n'en porte pas
      for (const ombre of l.forme === "maison" || l.forme === "image" || l.forme === "objet" || l.forme === "lien" || l.forme === "trou" || l.forme === "encre" ? [0] : [1, 0]) {
        gl.uniform1f(loc.u_ombre, ombre);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, l.n);
      }
      this.dessines += l.n;
    });
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.bindVertexArray(null);
    if (t < 1) map.triggerRepaint();
  }
}
