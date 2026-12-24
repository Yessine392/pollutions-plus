// Les feux et leur fumée, dessinés en direct (WebGL2). Deux couches, pour glisser les stations entre elles :
//   FumeeLayer : la fumée calculée, un volume traversé du haut vers le sol (épaisseur et volutes sont du dessin,
//                seule l'opacité porte la concentration) ; à plat, une simple teinte ;
//   AllumettesLayer : un feu, une allumette dressée vers le haut de l'écran, et de près une pour 100 hectares.
import type { CustomLayerInterface, CustomRenderMethodInput, Map as MLMap } from "maplibre-gl";
import { type Allumette, type FeuxData, allumettes, eclate, longueur, longueurBosquet, parRacine } from "./feux.ts";
import { compileProgram, mercX, mercY } from "./flowLayer.ts";

const FONDU_MS = 550;
const calme = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
type Prog = { p: WebGLProgram; loc: Record<string, WebGLUniformLocation | null> };
function programme(gl: WebGL2RenderingContext, vs: string, fs: string): Prog | null {
  const p = compileProgram(gl, vs, fs);
  if (!p) return null;
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
  const noms = Array.from({ length: n }, (_, i) => gl.getActiveUniform(p, i)!.name);
  return { p, loc: Object.fromEntries(noms.map((k) => [k, gl.getUniformLocation(p, k)])) };
}

/** Bruit en nuages, sans couture : deux tirages dans une texture de 256 px. */
function textureBruit(gl: WebGL2RenderingContext): WebGLTexture {
  const N = 256;
  const t = new Uint8Array(N * N * 2);
  let g = 7;
  const hasard = () => (g = (g * 48271) % 2147483647) / 2147483647;
  for (const canal of [0, 1]) {
    const v = new Float32Array(N * N);
    for (let o = 0, n = 6, a = 1; o < 5; o++, n *= 2, a *= 0.52) {
      const r = Float32Array.from({ length: n * n }, hasard);
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++) {
          const [fx, fy] = [(x / N) * n, (y / N) * n];
          const [i, j] = [Math.floor(fx), Math.floor(fy)];
          const s = (u: number) => u * u * (3 - 2 * u);
          const [u, w] = [s(fx - i), s(fy - j)];
          const c = (p: number, q: number) => r[(q % n) * n + (p % n)];
          v[y * N + x] += a * ((c(i, j) * (1 - u) + c(i + 1, j) * u) * (1 - w) + (c(i, j + 1) * (1 - u) + c(i + 1, j + 1) * u) * w);
        }
    }
    let [bas, haut] = [Infinity, -Infinity];
    for (const x of v) [bas, haut] = [Math.min(bas, x), Math.max(haut, x)];
    v.forEach((x, k) => (t[k * 2 + canal] = (255 * (x - bas)) / (haut - bas)));
  }
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  envoyer(gl, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, N, N, 0, gl.RG, gl.UNSIGNED_BYTE, t));
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  return tex;
}
/** MapLibre laisse ses propres réglages de lecture des pixels : on les remet à plat le temps d'un envoi. */
function envoyer(gl: WebGL2RenderingContext, f: () => void) {
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  f();
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
}

abstract class Couche implements CustomLayerInterface {
  readonly type = "custom" as const;
  readonly renderingMode = "2d" as const;
  readonly id: string;
  visible = false;
  drawn = false;
  protected map: MLMap | null = null;
  protected readonly sombre: boolean;
  private etat: "new" | "ok" | "failed" = "new";
  private readonly onFail?: () => void;
  constructor(id: string, sombre: boolean, onFail?: () => void) {
    this.id = id;
    this.sombre = sombre;
    this.onFail = onFail;
  }
  onAdd(map: MLMap) {
    this.map = map;
  }
  setVisible(v: boolean) {
    if (v === this.visible) return;
    this.visible = v;
    this.drawn = false;
    this.map?.triggerRepaint();
  }
  protected abstract init(gl: WebGL2RenderingContext): boolean;
  protected abstract pret(): boolean;
  protected abstract dessiner(gl: WebGL2RenderingContext, mat: Float32Array, map: MLMap): void;
  render(gl: WebGL2RenderingContext, args: CustomRenderMethodInput) {
    const { map } = this;
    if (!this.visible || !map || !this.pret() || this.etat === "failed") return;
    if (this.etat === "new") {
      this.etat = this.init(gl) ? "ok" : "failed";
      if (this.etat === "failed") {
        this.onFail?.();
        return;
      }
    }
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.STENCIL_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.dessiner(gl, new Float32Array(args.defaultProjectionData.mainMatrix as ArrayLike<number>), map);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
    this.drawn = true;
  }
}

// ── La fumée ────────────────────────────────────────────────

const VS_FUMEE = `#version 300 es
precision highp float;
uniform mat4 u_matrix;
uniform vec4 u_cadre; // ouest, nord, est, sud (Mercator)
out vec2 v_m;
void main() {
  v_m = mix(u_cadre.xy, u_cadre.zw, vec2(gl_VertexID & 1, gl_VertexID >> 1));
  gl_Position = u_matrix * vec4(v_m, 0.0, 1.0);
}`;
const FS_FUMEE = `#version 300 es
precision highp float;
in vec2 v_m;
uniform sampler2D u_avant, u_apres, u_bruit;
uniform vec4 u_grille;  // lon0, lat0, étendue en degrés
uniform float u_t;      // fondu d'un jour à l'autre
uniform vec2 u_haut;    // un pixel vers le haut de l'écran, en Mercator
uniform float u_epais;  // épaisseur maximale, pixels
uniform vec3 u_trame;   // période du bruit (Mercator) aux deux niveaux de zoom, et passage de l'un à l'autre
uniform float u_sombre, u_plat, u_force;
out vec4 o;
const float PI = 3.141592653589793;
vec2 uv(vec2 m) {
  float lat = degrees(2.0 * atan(exp(PI * (1.0 - 2.0 * m.y))) - PI / 2.0);
  return vec2(m.x * 360.0 - 180.0 - u_grille.x, u_grille.y - lat) / u_grille.zw;
}
float conc(vec2 m) {
  vec2 q = uv(m);
  if (any(lessThan(q, vec2(0.0))) || any(greaterThan(q, vec2(1.0)))) return 0.0;
  float a = exp2(texture(u_avant, q).r * 255.0 / 23.0) - 1.0;
  float b = exp2(texture(u_apres, q).r * 255.0 / 23.0) - 1.0;
  vec2 e = smoothstep(0.0, 0.1, min(q, 1.0 - q));
  e *= e; // la fumée s'efface avant le bord du cadre
  return mix(a, b, u_t) * e.x * e.y;
}
// épaisseur optique : l'opacité vue du dessus suit la concentration
float tau(float c) { return 0.052 * pow(max(c - 0.4, 0.0), 0.84); }
vec2 bruit(vec2 m) {
  return mix(texture(u_bruit, m / u_trame.x).rg, texture(u_bruit, m / u_trame.y + 0.37).rg, u_trame.z);
}
void main() {
  vec3 clair = mix(vec3(0.66, 0.58, 0.51), vec3(0.84, 0.77, 0.70), u_sombre);
  vec3 ombre = mix(vec3(0.21, 0.165, 0.135), vec3(0.30, 0.245, 0.215), u_sombre);
  if (u_plat > 0.5) {
    float a = (1.0 - exp(-tau(conc(v_m)))) * u_force;
    vec3 c = mix(clair, ombre, a * (1.0 - 0.6 * u_sombre));
    o = vec4(c * a, a);
    return;
  }
  const int N = 12;
  vec3 col = vec3(0.0);
  float reste = 1.0;
  // du plus haut vers le sol : un point en hauteur se voit au nord de son pied
  for (int k = 0; k < N; k++) {
    float h = 1.0 - (float(k) + 0.5) / float(N);
    vec2 m = v_m - u_haut * (h * u_epais);
    float c = conc(m);
    if (c < 0.5) continue;
    float H = 0.30 + 0.70 * (1.0 - exp(-c / 40.0));
    vec2 b = bruit(m + u_haut * h * vec2(9.0, 5.0));
    float n = b.r - 0.5;
    float sommet = H * (0.80 + 1.1 * n);
    float d = smoothstep(0.0, 0.22, sommet - h) * (0.55 + 0.9 * b.g);
    float a = 1.0 - exp(-tau(c) * d / (float(N) * max(sommet, 0.12)) * 1.25);
    // éclairée du nord-ouest : claire au sommet et sur la pente tournée vers la lumière
    float pente = n - (bruit(m + vec2(-1.0, -1.0) * length(u_haut) * 9.0).r - 0.5);
    float lum = clamp(0.40 + 0.55 * h / max(sommet, 0.15) + 3.2 * pente - 0.16 * min(tau(c), 3.0), 0.0, 1.0);
    col += reste * a * mix(ombre, clair, lum);
    reste *= 1.0 - a;
  }
  // l'ombre portée sur le sol
  float s = 1.0 - exp(-0.7 * tau(conc(v_m + vec2(-1.0, -1.0) * length(u_haut) * u_epais * 0.7)));
  float sol = s * mix(0.20, 0.30, u_sombre) * reste;
  o = vec4(col, 1.0 - reste + sol) * u_force;
}`;

/** La grille de 10 km adoucie trois fois plus fin (spline cubique) : sans cela, ses mailles se liraient en losanges. */
const FIN = 3;
function adoucir(f: Uint8Array, nc: number, nl: number): Uint8Array {
  const poids = Array.from({ length: FIN }, (_, k) => {
    const t = (k + 0.5) / FIN - 0.5;
    const u = t < 0 ? t + 1 : t;
    return { de: t < 0 ? -2 : -1, w: [(1 - u) ** 3, 3 * u ** 3 - 6 * u ** 2 + 4, -3 * u ** 3 + 3 * u ** 2 + 3 * u + 1, u ** 3].map((x) => x / 6) };
  });
  const L = nc * FIN;
  const ligne = new Float32Array(L * nl);
  for (let j = 0; j < nl; j++)
    for (let i = 0; i < L; i++) {
      const { de, w } = poids[i % FIN];
      const c = Math.floor(i / FIN) + de;
      let s = 0;
      for (let k = 0; k < 4; k++) s += w[k] * f[j * nc + Math.max(0, Math.min(nc - 1, c + k))];
      ligne[j * L + i] = s;
    }
  const out = new Uint8Array(L * nl * FIN);
  for (let j = 0; j < nl * FIN; j++) {
    const { de, w } = poids[j % FIN];
    const c = Math.floor(j / FIN) + de;
    for (let i = 0; i < L; i++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += w[k] * ligne[Math.max(0, Math.min(nl - 1, c + k)) * L + i];
      out[j * L + i] = Math.round(s);
    }
  }
  return out;
}

export class FumeeLayer extends Couche {
  private prog: Prog | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private tex: (WebGLTexture | null)[] = [];
  private bruit: WebGLTexture | null = null;
  private grille: FeuxData["grille"] | null = null;
  private attente: Uint8Array | null = null; // à envoyer à la carte graphique
  private debut = -1e9;
  private plat = false;
  onRemove(_m: MLMap, gl: WebGL2RenderingContext) {
    for (const t of [...this.tex, this.bruit]) gl.deleteTexture(t);
    gl.deleteVertexArray(this.vao);
    if (this.prog) gl.deleteProgram(this.prog.p);
  }
  /** Fumée d'un jour ; null (pas de calcul) : la carte se vide. */
  setFumee(g: FeuxData["grille"], f: Uint8Array | null, plat: boolean) {
    this.grille = g;
    this.plat = plat;
    const n = g.nc * g.nl;
    this.attente = f && f.length === n ? adoucir(f, g.nc, g.nl) : new Uint8Array(n * FIN * FIN);
    this.map?.triggerRepaint();
  }
  protected pret() {
    return !!this.grille;
  }
  protected init(gl: WebGL2RenderingContext) {
    this.prog = programme(gl, VS_FUMEE, FS_FUMEE);
    if (!this.prog) return false;
    this.vao = gl.createVertexArray();
    this.bruit = textureBruit(gl);
    const { nc, nl } = this.grille!;
    this.tex = [0, 1].map(() => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      envoyer(gl, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, nc * FIN, nl * FIN, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(nc * nl * FIN * FIN)));
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      return t;
    });
    return true;
  }
  protected dessiner(gl: WebGL2RenderingContext, mat: Float32Array, map: MLMap) {
    const g = this.grille!;
    if (this.attente) {
      this.tex.reverse(); // le jour affiché devient le jour d'avant
      gl.bindTexture(gl.TEXTURE_2D, this.tex[1]);
      const { attente: f } = this;
      envoyer(gl, () => gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, g.nc * FIN, g.nl * FIN, gl.RED, gl.UNSIGNED_BYTE, f));
      this.attente = null;
      this.debut = performance.now();
    }
    const t = calme() ? 1 : Math.min(1, (performance.now() - this.debut) / FONDU_MS);
    const z = map.getZoom();
    const px = 1 / (512 * 2 ** z);
    const cap = (map.getBearing() * Math.PI) / 180;
    const { p, loc } = this.prog!;
    gl.useProgram(p);
    gl.bindVertexArray(this.vao);
    [this.tex[0], this.tex[1], this.bruit].forEach((x, k) => {
      gl.activeTexture(gl.TEXTURE0 + k);
      gl.bindTexture(gl.TEXTURE_2D, x);
      gl.bindSampler(k, null);
    });
    gl.uniform1i(loc.u_avant, 0);
    gl.uniform1i(loc.u_apres, 1);
    gl.uniform1i(loc.u_bruit, 2);
    const demi = g.pas / 2;
    const [ouest, nord, larg, haut] = [g.lon0 - demi, g.lat0 + demi, g.nc * g.pas, g.nl * g.pas];
    gl.uniform4f(loc.u_grille, ouest, nord, larg, haut);
    gl.uniform4f(loc.u_cadre, mercX(ouest), mercY(nord), mercX(ouest + larg), mercY(nord - haut));
    gl.uniformMatrix4fv(loc.u_matrix, false, mat);
    gl.uniform1f(loc.u_t, t);
    gl.uniform2f(loc.u_haut, Math.sin(cap) * px, -Math.cos(cap) * px);
    // de près, la nappe s'aplatit : à cette échelle le volume ne ferait que des coulées verticales
    const pres = Math.max(0, Math.min(1, (z - 7.5) / 2.5));
    gl.uniform1f(loc.u_epais, 30 * 1.28 ** (Math.min(z, 7.5) - 5) * (1 - 0.8 * pres));
    const e = Math.floor(z);
    const periode = 430 / (512 * 2 ** e);
    gl.uniform3f(loc.u_trame, periode, periode / 2, z - e);
    gl.uniform1f(loc.u_sombre, this.sombre ? 1 : 0);
    gl.uniform1f(loc.u_plat, this.plat ? 1 : 0);
    // de près, la fumée laisse lire les rues et le contour du feu
    gl.uniform1f(loc.u_force, 1 - 0.45 * Math.max(0, Math.min(1, (z - 9) / 2)));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (t < 1) map.triggerRepaint();
  }
}

// ── Les allumettes ──────────────────────────────────────────

const VS_ALLU = `#version 300 es
precision highp float;
layout(location=0) in vec2 a_pied;
layout(location=1) in vec4 a_feu;   // racine des hectares, largeur du feu (km), part noircie, jour du départ
layout(location=2) in vec2 a_sorte; // graine, 1 : du bosquet
uniform mat4 u_matrix;
uniform vec2 u_ecran;
uniform float u_jour, u_recul, u_ombre;
uniform vec4 u_taille; // pixels par racine d'hectare, longueur du bosquet, pixels par km, rouge en jours
out vec2 v_p;
flat out vec4 v_a; // longueur, rayon, courbure, part noircie
flat out vec2 v_b; // braise, graine
void main() {
  float age = u_jour - a_feu.w;
  float pousse = clamp(age + 1.0, 0.0, 1.0);
  pousse = 1.0 - pow(1.0 - pousse, 3.0);
  float e = smoothstep(80.0, 130.0, a_feu.y * u_taille.z);
  float L = a_sorte.y > 0.5
    ? u_taille.y * (0.85 + 0.3 * a_sorte.x) * smoothstep(0.35, 1.0, e)
    : max(7.0, u_taille.x * a_feu.x) * (1.0 - smoothstep(0.0, 0.65, e));
  gl_Position = u_matrix * vec4(a_pied, 0.0, 1.0);
  L *= pousse * min(1.6, u_recul / gl_Position.w);
  if (L < 1.0) { gl_Position = vec4(2.0, 2.0, 0.0, 1.0); return; }
  float r = max(0.034 * L, 0.85);
  float noir = 0.10 + 0.88 * a_feu.z;
  float sens = fract(a_sorte.x * 7.31) < 0.5 ? -1.0 : 1.0;
  v_a = vec4(L, r, sens * mix(0.05, 0.13, fract(a_sorte.x * 3.7)) * noir, noir);
  v_b = vec2(age < 0.0 ? 1.0 : 1.0 - smoothstep(u_taille.w - 2.0, u_taille.w, age), a_sorte.x);
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  float large = 0.16 * L + 3.0 * r + 2.0;
  v_p = u_ombre > 0.5
    ? mix(vec2(-3.0 * r - 2.0, -0.62 * L - 4.0 * r), vec2(0.86 * L + 4.0 * r, 3.0 * r + 2.0), q)
    : mix(vec2(-large, -r - 2.0), vec2(large, L + 5.6 * r + 3.0), q);
  gl_Position.xy += v_p * 2.0 / u_ecran * gl_Position.w;
}`;
const FS_ALLU = `#version 300 es
precision highp float;
in vec2 v_p;
flat in vec4 v_a;
flat in vec2 v_b;
uniform sampler2D u_bruit;
uniform float u_ombre, u_sombre;
out vec4 o;
void main() {
  float L = v_a.x, r = v_a.y, noir = v_a.w;
  float debut = 1.0 - noir; // le bois carbonisé se tord, à partir de là
  if (u_ombre > 0.5) {
    vec2 b = vec2(0.80, -0.56) * L;
    float t = clamp(dot(v_p, b) / dot(b, b), 0.0, 1.0);
    float ep = r * (t > 0.93 ? 2.0 : 1.0);
    float a = (1.0 - smoothstep(ep * 0.5, ep * 1.3 + 1.2 + 2.0 * t, length(v_p - b * t))) * mix(0.30, 0.10, t) * mix(1.0, 1.5, u_sombre);
    o = vec4(0.0, 0.0, 0.0, a);
    return;
  }
  float t = v_p.y / L;
  float k = max(clamp(t, 0.0, 1.0) - debut, 0.0) / max(noir, 0.05);
  float axe = v_a.z * L * k * k;
  float x = v_p.x - axe;
  // grain : fin en travers, long dans le sens du bois
  vec2 g1 = texture(u_bruit, vec2(v_p.x / (r * 9.0) + v_b.y * 5.0, t * 1.3 + v_b.y * 3.0)).rg;
  vec2 g2 = texture(u_bruit, v_p / (r * 11.0) + v_b.y * 7.0).rg;
  float brule = smoothstep(debut - 0.02, debut + 0.03, t + 0.05 * (g2.r - 0.5));
  float ray = r * (1.0 - 0.16 * brule) * (1.0 + 0.22 * brule * (g2.g - 0.5));
  float d = max(abs(x) - ray, max(-v_p.y, v_p.y - L));
  // la tête : un œuf bosselé
  float bx = v_a.z * L;
  vec2 h = (v_p - vec2(bx, L + 1.9 * r)) / vec2(2.05 * r, 3.1 * r);
  float lh = length(h);
  float dh = (lh - 1.0 - 0.16 * (g2.r - 0.5)) * 2.2 * r;
  float a = clamp(0.5 - min(d, dh), 0.0, 1.0);
  if (a <= 0.0) discard;
  float u = clamp(x / ray, -1.0, 1.0);
  // bâton carré vu de biais : une face claire, une face à l'ombre
  float face = mix(1.06, 0.70, smoothstep(0.18 - 0.6 / r, 0.18 + 0.6 / r, u));
  vec3 bois = mix(vec3(0.90, 0.76, 0.55), vec3(0.76, 0.58, 0.36), g1.r) * face;
  float roux = 1.0 - smoothstep(0.0, 0.055, abs(t - debut + 0.025));
  bois = mix(bois, vec3(0.38, 0.20, 0.10) * face, roux * 0.85 * step(0.0, t));
  vec3 cendre = mix(vec3(0.052, 0.045, 0.042), vec3(0.34, 0.30, 0.27), smoothstep(0.60, 0.95, g2.g) * 0.75);
  cendre += (0.10 + 0.14 * u_sombre) * smoothstep(-0.2, -0.95, u);
  vec3 c = mix(bois, cendre, brule);
  float feu = v_b.x * smoothstep(0.45, 1.0, t);
  float tete = step(dh, d);
  if (tete > 0.5) {
    vec2 n = h / max(lh, 1e-3) * min(lh, 1.0);
    float lum = clamp(0.35 + 0.65 * dot(vec3(n, sqrt(max(0.0, 1.0 - dot(n, n)))), normalize(vec3(-0.6, 0.55, 0.6))), 0.0, 1.0);
    c = mix(vec3(0.035, 0.03, 0.028), vec3(0.36, 0.32, 0.29), lum * (0.35 + 0.75 * g2.g));
    feu = v_b.x;
  }
  // braises : des veines rouges entre les écailles noires ; une petite allumette rougit d'un bloc
  float veine = 1.0 - smoothstep(0.05, 0.16, abs(g2.r - 0.46));
  veine = mix(max(veine, 0.75 * tete), veine, smoothstep(1.6, 4.0, r));
  float b = veine * feu;
  c = mix(c, mix(vec3(0.93, 0.26, 0.05), vec3(1.0, 0.66, 0.22), smoothstep(0.55, 1.0, veine) * 0.7), b);
  o = vec4(clamp(c, 0.0, 1.0) * a, a);
}`;

const CHAMPS = [2, 4, 2];
export class AllumettesLayer extends Couche {
  private prog: Prog | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private vbo: WebGLBuffer | null = null;
  private bruit: WebGLTexture | null = null;
  private data: FeuxData | null = null;
  private liste: Allumette[] = [];
  private sale = false;
  private cap = 0;
  private de = 0;
  private a = 0;
  private debut = -1e9;
  private rouge = 7;
  onRemove(_m: MLMap, gl: WebGL2RenderingContext) {
    gl.deleteTexture(this.bruit);
    gl.deleteBuffer(this.vbo);
    gl.deleteVertexArray(this.vao);
    if (this.prog) gl.deleteProgram(this.prog.p);
  }
  setJour(d: FeuxData, jour: number, rouge: number) {
    this.rouge = rouge;
    if (d !== this.data) {
      this.data = d;
      this.liste = allumettes(d);
      this.sale = true;
      this.de = jour - 3; // les derniers feux se dressent à l'ouverture
    } else if (jour !== this.a) this.de = this.maintenant();
    else return;
    this.a = jour;
    this.debut = performance.now();
    this.map?.triggerRepaint();
  }
  private avance() {
    return calme() ? 1 : Math.min(1, (performance.now() - this.debut) / FONDU_MS);
  }
  private maintenant() {
    const t = this.avance();
    return this.de + (this.a - this.de) * t * (2 - t);
  }
  /** Le feu dont l'allumette passe sous un point de l'écran : la plus proche de l'avant. */
  sous(p: { x: number; y: number }): number | null {
    const { map, data } = this;
    if (!this.visible || !map || !data) return null;
    const z = map.getZoom();
    let trouve: { id: number; y: number } | null = null;
    for (const m of this.liste) {
      if (m.jour > this.a) continue;
      const e = eclate(m.km, z);
      if (m.bosquet ? e < 0.5 : e >= 0.5) continue;
      const L = m.bosquet ? longueurBosquet(z) : longueur(m.ha, z);
      const r = Math.max(0.034 * L, 0.85);
      const pied = map.project([m.x * 360 - 180, (Math.atan(Math.exp(Math.PI * (1 - 2 * m.y))) * 360) / Math.PI - 90]);
      const t = (pied.y - p.y) / L;
      if (t < -0.05 || t > 1.22) continue;
      const large = Math.max(5, (t > 0.95 ? 2.4 : 1.4) * r) + 0.09 * L * Math.max(0, t) ** 2;
      if (Math.abs(p.x - pied.x) <= large && (!trouve || pied.y > trouve.y)) trouve = { id: data.feux[m.feu].id, y: pied.y };
    }
    return trouve?.id ?? null;
  }
  protected pret() {
    return !!this.data;
  }
  protected init(gl: WebGL2RenderingContext) {
    this.prog = programme(gl, VS_ALLU, FS_ALLU);
    if (!this.prog) return false;
    this.bruit = textureBruit(gl);
    gl.bindTexture(gl.TEXTURE_2D, this.bruit);
    this.vao = gl.createVertexArray();
    this.vbo = gl.createBuffer();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    let de = 0;
    CHAMPS.forEach((n, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, 32, de);
      gl.vertexAttribDivisor(i, 1);
      de += n * 4;
    });
    return true;
  }
  protected dessiner(gl: WebGL2RenderingContext, mat: Float32Array, map: MLMap) {
    const cap = Math.round(map.getBearing() / 15) * 15;
    if (cap !== this.cap || this.sale) {
      this.cap = cap;
      this.sale = false;
      // du fond vers l'avant de l'écran : une allumette cache celles de derrière
      const a = (cap * Math.PI) / 180;
      const [ux, uy] = [-Math.sin(a), Math.cos(a)];
      const tri = [...this.liste].sort((p, q) => (p.x - q.x) * ux + (p.y - q.y) * uy);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(tri.flatMap((m) => [m.x, m.y, Math.sqrt(m.ha), m.km, m.noir, m.jour, m.graine, m.bosquet ? 1 : 0])), gl.STATIC_DRAW);
    }
    const z = map.getZoom();
    const c = map.getCenter();
    const { clientWidth: w, clientHeight: h } = map.getCanvas();
    const { p, loc } = this.prog!;
    gl.useProgram(p);
    gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.bruit);
    gl.bindSampler(0, null);
    gl.uniform1i(loc.u_bruit, 0);
    gl.uniformMatrix4fv(loc.u_matrix, false, mat);
    gl.uniform2f(loc.u_ecran, w, h);
    gl.uniform1f(loc.u_jour, this.maintenant());
    gl.uniform1f(loc.u_recul, mat[3] * mercX(c.lng) + mat[7] * mercY(c.lat) + mat[15]);
    gl.uniform1f(loc.u_sombre, this.sombre ? 1 : 0);
    gl.uniform4f(loc.u_taille, parRacine(z), longueurBosquet(z), (512 * 2 ** z) / (40075.017 * Math.cos((46.5 * Math.PI) / 180)), this.rouge);
    for (const ombre of [1, 0]) {
      gl.uniform1f(loc.u_ombre, ombre);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.liste.length);
    }
    if (this.avance() < 1) map.triggerRepaint();
  }
}
