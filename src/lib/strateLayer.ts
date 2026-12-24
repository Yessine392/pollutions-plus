// L'air en strates de papier découpé, calculé sur la carte graphique (WebGL2).
//
// Chaque niveau franchi ajoute une feuille ; une lumière rasante venue du nord-ouest projette l'ombre de
// chaque feuille sur celles du dessous, et celle du pays sur la mer. Le champ lissé part dans une petite
// texture ; chaque pixel de l'écran refait le découpage et l'ombre, donc les bords restent nets à tout zoom
// et les heures s'enchaînent en direct. Sert au modèle de l'air et au satellite (Sentinel-5P).
import type { CustomLayerInterface, CustomRenderMethodInput, Map as MLMap } from "maplibre-gl";
import { type Blocs, COTE_BLOC, faireBlocs, niveauBlocs } from "./blocs.ts";
import { compileProgram, mercX, mercY } from "./flowLayer.ts";
import { textureMasque, type MasqueFrance } from "./franceMask.ts";

const NMAX = 18;

const VS = `#version 300 es
precision highp float;
uniform mat4 u_matrix;
uniform vec4 u_rect; // x0, y0, x1, y1 Mercator
out vec2 v_m;
void main() {
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  v_m = mix(u_rect.xy, u_rect.zw, c);
  gl_Position = u_matrix * vec4(v_m, 0.0, 1.0);
}`;

const FS = `#version 300 es
precision highp float;
in vec2 v_m;
uniform highp sampler2D u_champ; // rouge : avant, vert : après
uniform sampler2D u_mask;
uniform vec4 u_rect;
uniform vec4 u_maskRect;
uniform float u_clip;
uniform float u_mix;
uniform float u_opacity;
uniform float u_guide;
uniform float u_nuit;   // 1 : feuilles sombres, arêtes et repère clairs
uniform float u_px;     // un pixel d'écran, en Mercator
uniform float u_feuille; // longueur de l'ombre d'une feuille, en Mercator
uniform int u_n;
uniform float u_niv[${NMAX}];
uniform vec3 u_col[${NMAX + 1}];
out vec4 o;
const vec2 LUM = vec2(-0.78, -0.62); // vers la lumière (y va vers le sud)
uniform vec2 u_socle; // hauteur du pays sur la mer, en feuilles, et sens des niveaux (-1 : terrasses creusées)

float champ(vec2 m) {
  vec2 v = texture(u_champ, (m - u_rect.xy) / (u_rect.zw - u_rect.xy)).rg;
  return mix(v.x, v.y, u_mix);
}
float pays(vec2 m) {
  vec2 q = (m - u_maskRect.xy) / (u_maskRect.zw - u_maskRect.xy);
  float d = all(greaterThan(q, vec2(0.0))) && all(lessThan(q, vec2(1.0))) ? textureLod(u_mask, q, 0.0).r : 0.0;
  return mix(1.0, d, u_clip);
}
// ce qui est à portée d'ombre de ce pixel (blocs.ts) : paliers au moins et au plus franchis, terre, mer
uniform highp sampler2D u_blocs;
uniform vec3 u_blocCote; // blocs par unité de champ, en x et en y ; niveau lu
int n0, n1;
bool terre, mer;
float hauteur(vec2 m) {
  if (!terre || (mer && pays(m) < 0.5)) return 0.0;
  float h = u_socle.x + u_socle.y * float(n0);
  if (n1 > n0) {
    float v = champ(m);
    for (int i = n0; i < n1; i++) h += u_socle.y * step(u_niv[i], v);
  }
  return h;
}
void main() {
  vec4 bloc = texelFetch(u_blocs, ivec2((v_m - u_rect.xy) / (u_rect.zw - u_rect.xy) * u_blocCote.xy), int(u_blocCote.z));
  n0 = int(bloc.r * 255.0 + 0.5);
  n1 = int(bloc.g * 255.0 + 0.5);
  terre = u_clip < 0.5 || bloc.b > 0.5;
  mer = u_clip > 0.5 && bloc.a > 0.5;
  // la plus haute et la plus basse feuille à portée
  float cime = terre ? u_socle.x + u_socle.y * float(u_socle.y > 0.0 ? n1 : n0) : 0.0;
  float fond = mer ? 0.0 : u_socle.x + u_socle.y * float(u_socle.y > 0.0 ? n0 : n1);
  float v = champ(v_m);
  float p = pays(v_m);
  float dedans = clamp((p - 0.5) / max(fwidth(p), 1e-4) + 0.5, 0.0, 1.0);
  float pente = max(fwidth(v), 1e-5);
  // couleur : une par feuille, bord lissé sur un pixel ; seuls comptent les paliers à portée, et un de plus
  int i0 = max(0, n0 - 1), i1 = min(u_n, n1 + 1);
  vec3 rgb = u_col[i0];
  float franchis = float(i0);
  for (int i = i0; i < i1; i++) {
    float t = clamp((v - u_niv[i]) / pente + 0.5, 0.0, 1.0);
    rgb = mix(rgb, u_col[i + 1], t);
    franchis += step(u_niv[i], v);
  }
  float h = (u_socle.x + u_socle.y * franchis) * step(0.5, p);

  // ombre : on remonte vers la lumière ; une feuille plus haute que le rayon l'arrête
  float ombre = 0.0, occ = 0.0;
  if (cime > h) {
    const int PAS = 26;
    float portee = u_feuille * 7.0;
    for (int i = 1; i <= PAS; i++) {
      float s = portee * pow(float(i) / float(PAS), 1.35);
      // le rayon passe au-dessus de tout ce qui est à portée, ou l'ombre est déjà pleine
      if (s / u_feuille > cime - h + 0.12 || ombre >= 1.0) break;
      float d = hauteur(v_m + LUM * s) - h - s / u_feuille;
      ombre = max(ombre, smoothstep(-0.12, 0.55 + 0.12 * s / u_feuille, d));
    }
    // occlusion au pied des feuilles
    float r = u_px * 3.0;
    occ += min(1.5, max(0.0, hauteur(v_m + vec2(r, 0.0)) - h));
    occ += min(1.5, max(0.0, hauteur(v_m - vec2(r, 0.0)) - h));
    occ += min(1.5, max(0.0, hauteur(v_m + vec2(0.0, r)) - h));
    occ += min(1.5, max(0.0, hauteur(v_m - vec2(0.0, r)) - h));
  }
  // arête éclairée côté lumière
  float arete = fond < h ? min(1.0, max(0.0, h - hauteur(v_m + LUM * u_px * 1.4))) : 0.0;

  vec3 sombre = vec3(0.10, 0.06, 0.20);
  rgb = mix(rgb, vec3(1.0), arete * mix(0.38, 0.24, u_nuit));
  rgb = mix(rgb, rgb * mix(vec3(0.50, 0.47, 0.58), vec3(1.0), 0.12), ombre * 0.78);
  rgb *= 1.0 - 0.035 * occ;
  if (u_guide > 0.0) {
    float g = 1.0 - smoothstep(0.55, 1.35, abs(v - u_guide) / pente);
    rgb = mix(rgb, mix(vec3(0.13, 0.07, 0.25), vec3(1.0), u_nuit), g * 0.8 * smoothstep(0.0, 0.0005, pente / u_guide));
  }
  float aMer = min(0.34, ombre * 0.30 + occ * 0.03);
  float a = mix(aMer, 1.0, dedans);
  vec3 c = mix(sombre * aMer, rgb, dedans);
  vec2 q = (v_m - u_rect.xy) / (u_rect.zw - u_rect.xy);
  vec2 b = min(q, 1.0 - q);
  float bord = mix(smoothstep(0.0, 0.08, min(b.x, b.y)), 1.0, u_clip);
  o = vec4(c, a) * u_opacity * bord;
}`;

const UNIFORMES = ["u_matrix", "u_rect", "u_champ", "u_mask", "u_maskRect", "u_clip", "u_mix", "u_opacity", "u_guide", "u_nuit", "u_px", "u_feuille", "u_socle", "u_n", "u_niv", "u_col", "u_blocs", "u_blocCote"] as const;

export type Champ = {
  /** valeurs ligne à ligne, du nord au sud, à pas régulier en Mercator */
  v: Float32Array;
  nx: number;
  ny: number;
  /** ouest, sud, est, nord */
  emprise: [number, number, number, number];
};
/** Grille `k` fois plus fine, en courbe (bicubique) : de près, une interpolation droite casserait les terrasses. */
export function affiner(val: Float32Array, nx: number, ny: number, k: number): Pick<Champ, "v" | "nx" | "ny"> {
  const w = Array.from({ length: k }, (_, i) => poids(i / k));
  const [mx, my] = [(nx - 1) * k + 1, (ny - 1) * k + 1];
  const passe = (lire: (i: number) => number, n: number, m: number, ecrire: (i: number, v: number) => void) => {
    for (let i = 0; i < m; i++) {
      const c = Math.floor(i / k);
      const p = w[i % k];
      let s = 0;
      for (let q = 0; q < 4; q++) s += p[q] * lire(Math.max(0, Math.min(n - 1, c + q - 1)));
      ecrire(i, s);
    }
  };
  const inter = new Float32Array(ny * mx);
  for (let j = 0; j < ny; j++) passe((i) => val[j * nx + i], nx, mx, (i, v) => (inter[j * mx + i] = v));
  const v = new Float32Array(my * mx);
  for (let i = 0; i < mx; i++) passe((j) => inter[j * mx + i], ny, my, (j, x) => (v[j * mx + i] = x));
  return { v, nx: mx, ny: my };
}
/** Profondeur des nappes creusées, en premiers paliers (scripts/build_carte.mjs) ; -1 : aucune mesure proche. */
export async function champCreux(cle: string): Promise<Champ | null> {
  try {
    const r = await fetch(`/data/carte/creux-${cle}.json`);
    if (!r.ok) return null;
    const d = (await r.json()) as { nx: number; ny: number; emprise: Champ["emprise"]; max: number; v: string };
    const b = Uint8Array.from(atob(d.v), (c) => c.charCodeAt(0));
    const q = new Uint16Array(b.buffer);
    const v = Float32Array.from(q, (x) => (x ? ((x - 1) / 65534) * d.max : -1));
    return { ...affiner(v, d.nx, d.ny, 3), emprise: d.emprise };
  } catch {
    return null;
  }
}
export type Strates = {
  niveaux: number[];
  couleurs: [number, number, number][];
  guide?: number;
  /** chaque niveau creuse une terrasse au lieu d'ajouter une feuille */
  creux?: boolean;
};

const poids = (s: number) => {
  const s2 = s * s;
  const s3 = s2 * s;
  return [0.5 * (-s + 2 * s2 - s3), 0.5 * (2 - 5 * s2 + 3 * s3), 0.5 * (s + 4 * s2 - 3 * s3), 0.5 * (s3 - s2)];
};

/** Grille régulière en degrés → champ lisse (bicubique) à pas régulier en Mercator. */
export function champDepuisGrille(val: ArrayLike<number>, lons: number[], lats: number[], nx: number): Champ {
  const gx = lons.length;
  const gy = lats.length;
  const [o, e] = [lons[0], lons[gx - 1]];
  const nord = Math.max(lats[0], lats[gy - 1]);
  const sud = Math.min(lats[0], lats[gy - 1]);
  const y0 = mercY(nord);
  const y1 = mercY(sud);
  const ny = Math.round((nx * (y1 - y0)) / (mercX(e) - mercX(o)));
  const b = (x: number, n: number) => Math.max(0, Math.min(n - 1, x));
  // séparable : chaque ligne de la grille en longitude, puis chaque colonne en latitude
  const inter = new Float32Array(gy * nx);
  for (let i = 0; i < nx; i++) {
    const f = (i / (nx - 1)) * (gx - 1);
    const k = Math.min(Math.floor(f), gx - 2);
    const w = poids(f - k);
    for (let j = 0; j < gy; j++) {
      let s = 0;
      for (let m = 0; m < 4; m++) s += w[m] * val[j * gx + b(k + m - 1, gx)];
      inter[j * nx + i] = s;
    }
  }
  const v = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) {
    const y = y0 + ((y1 - y0) * j) / (ny - 1);
    const lat = (Math.atan(Math.exp((0.5 - y) * 2 * Math.PI)) * 360) / Math.PI - 90;
    const f = ((lat - lats[0]) / (lats[gy - 1] - lats[0])) * (gy - 1);
    const k = Math.max(0, Math.min(Math.floor(f), gy - 2));
    const w = poids(f - k);
    const l = [0, 1, 2, 3].map((m) => b(k + m - 1, gy) * nx);
    for (let i = 0; i < nx; i++) v[j * nx + i] = Math.max(0, w[0] * inter[l[0] + i] + w[1] * inter[l[1] + i] + w[2] * inter[l[2] + i] + w[3] * inter[l[3] + i]);
  }
  return { v, nx, ny, emprise: [o, sud, e, nord] };
}

/** Flou gaussien séparable (écart type en mailles) qui ignore les mailles sans mesure (négatives). */
export function lisser(val: ArrayLike<number>, nx: number, ny: number, sigma: number): Float32Array {
  const r = Math.ceil(sigma * 3);
  const g = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma)));
  let v = new Float32Array(nx * ny);
  let p = new Float32Array(nx * ny);
  for (let i = 0; i < nx * ny; i++) if (val[i] >= 0) [v[i], p[i]] = [val[i], 1];
  for (const [pas, n, autres, saut] of [
    [1, nx, ny, nx],
    [nx, ny, nx, 1],
  ]) {
    const v2 = new Float32Array(nx * ny);
    const p2 = new Float32Array(nx * ny);
    for (let a = 0; a < autres; a++)
      for (let i = 0; i < n; i++) {
        let sv = 0;
        let sp = 0;
        for (let k = Math.max(-r, -i); k <= Math.min(r, n - 1 - i); k++) {
          const q = a * saut + (i + k) * pas;
          sv += g[k + r] * v[q];
          sp += g[k + r] * p[q];
        }
        v2[a * saut + i * pas] = sv;
        p2[a * saut + i * pas] = sp;
      }
    v = v2;
    p = p2;
  }
  for (let i = 0; i < nx * ny; i++) v[i] = p[i] > 1e-6 ? v[i] / p[i] : 0;
  return v;
}

/** NO₂ du satellite : très lissé sur les fonds (bruit de mesure), à peine sur les villes. */
export function champSatellite(val: ArrayLike<number>, lons: number[], lats: number[]): Champ {
  const nx = lons.length;
  const ny = lats.length;
  const fin = lisser(val, nx, ny, 1);
  const doux = lisser(val, nx, ny, 2.6);
  for (let i = 0; i < fin.length; i++) {
    const k = Math.max(0, Math.min(1, (doux[i] - 42) / 22));
    fin[i] = fin[i] * k + doux[i] * (1 - k);
  }
  return champDepuisGrille(fin, lons, lats, 1024);
}

export class StrateLayer implements CustomLayerInterface {
  readonly type = "custom" as const;
  readonly renderingMode = "2d" as const;
  readonly id: string;
  private map: MLMap | null = null;
  private prog: WebGLProgram | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private loc: Partial<Record<(typeof UNIFORMES)[number], WebGLUniformLocation | null>> = {};
  private tex: WebGLTexture | null = null;
  private masqueTex: WebGLTexture | null = null;
  private blocs: Blocs | null = null;
  private blocsTex: WebGLTexture | null = null;
  private masque: MasqueFrance | null = null;
  private masqueSale = false;
  private echec = false;
  private champ: Champ | null = null;
  private avant: Float32Array | null = null;
  private strates: Strates | null = null;
  private debut = 0;
  private duree = 0;
  private sale = false;
  private opacite = 0;
  /** part de l'opacité selon le zoom */
  fondu: (zoom: number) => number = () => 1;
  private decoupe = true;

  private nuit: boolean;

  constructor(id: string, nuit = false) {
    this.id = id;
    this.nuit = nuit;
  }
  onAdd(map: MLMap) {
    this.map = map;
  }
  onRemove(_map: MLMap, gl: WebGL2RenderingContext) {
    gl.deleteTexture(this.tex);
    gl.deleteTexture(this.masqueTex);
    gl.deleteTexture(this.blocsTex);
    gl.deleteVertexArray(this.vao);
    gl.deleteProgram(this.prog);
  }
  setMasque(m: MasqueFrance | null) {
    if (m !== this.masque) this.blocs = null;
    this.masqueSale ||= m !== this.masque;
    this.masque = m;
    this.map?.triggerRepaint();
  }
  setRendu(opacite: number, decoupe: boolean) {
    this.opacite = opacite;
    this.decoupe = decoupe;
    this.map?.triggerRepaint();
  }
  private part() {
    return this.duree ? Math.min(1, (performance.now() - this.debut) / this.duree) : 1;
  }
  /** Nouveau champ ; `duree` > 0 : les feuilles glissent de l'ancien au nouveau (même polluant). */
  setChamp(c: Champ, strates: Strates, duree = 0) {
    const k = this.part();
    const { avant, champ } = this;
    const suite = duree > 0 && champ && avant && champ.v.length === c.v.length;
    this.avant = suite ? champ.v.map((x, i) => avant[i] + (x - avant[i]) * k) : c.v;
    this.champ = c;
    this.strates = { ...strates, niveaux: strates.niveaux.slice(0, NMAX) };
    this.duree = suite ? duree : 0;
    this.debut = performance.now();
    this.sale = true;
    this.map?.triggerRepaint();
  }

  private deposerBlocs(gl: WebGL2RenderingContext, b: Blocs): Blocs {
    this.blocsTex ??= gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.blocsTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    b.niveaux.forEach((v, k) => gl.texImage2D(gl.TEXTURE_2D, k, gl.RGBA8, Math.max(1, b.l >> k), Math.max(1, b.h >> k), 0, gl.RGBA, gl.UNSIGNED_BYTE, v));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST_MIPMAP_NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return b;
  }

  render(gl: WebGL2RenderingContext, args: CustomRenderMethodInput) {
    const { champ, avant, strates, map } = this;
    if (this.opacite <= 0 || this.echec || !champ || !avant || !strates || !map) return;
    const opacite = this.opacite * this.fondu(map.getZoom());
    if (opacite <= 0) return;
    // sans la silhouette, le champ couvrirait un rectangle : on attend qu'elle soit lue
    if (this.decoupe && !this.masque) return;
    if (!this.prog) {
      this.prog = compileProgram(gl, VS, FS);
      if (!this.prog) {
        this.echec = true;
        return;
      }
      for (const u of UNIFORMES) this.loc[u] = gl.getUniformLocation(this.prog, u);
      this.vao = gl.createVertexArray();
      this.tex = gl.createTexture();
    }
    gl.activeTexture(gl.TEXTURE0);
    if (this.sale) {
      this.sale = false;
      this.blocs = null;
      const d = new Float32Array(champ.v.length * 2);
      for (let i = 0; i < champ.v.length; i++) {
        d[i * 2] = avant[i];
        d[i * 2 + 1] = champ.v[i];
      }
      gl.bindTexture(gl.TEXTURE_2D, this.tex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      // demi-flottants : filtrables partout, contrairement aux flottants entiers
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, champ.nx, champ.ny, 0, gl.RG, gl.FLOAT, d);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    if (this.masque && (this.masqueSale || !this.masqueTex)) {
      gl.deleteTexture(this.masqueTex);
      this.masqueTex = textureMasque(gl, this.masque);
      this.masqueSale = false;
    }

    const [o, s, e, n] = champ.emprise;
    const rect: [number, number, number, number] = [mercX(o), mercY(n), mercX(e), mercY(s)];
    this.blocs ??= this.deposerBlocs(gl, faireBlocs(avant, champ.v, champ.nx, champ.ny, strates.niveaux, rect, this.masque && { etats: this.masque.etats(), rect: this.masque.rect }));

    const L = this.loc;
    gl.useProgram(this.prog);
    gl.bindVertexArray(this.vao);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.masqueTex);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.blocsTex);
    const z = map.getZoom();
    const px = 1 / (512 * 2 ** z);
    gl.uniform1i(L.u_champ!, 0);
    gl.uniform1i(L.u_mask!, 1);
    gl.uniform1i(L.u_blocs!, 2);
    gl.uniformMatrix4fv(L.u_matrix!, false, new Float32Array(args.defaultProjectionData.mainMatrix as ArrayLike<number>));
    gl.uniform4f(L.u_rect!, ...rect);
    gl.uniform4f(L.u_maskRect!, ...(this.masque?.rect ?? ([0, 0, 1, 1] as [number, number, number, number])));
    gl.uniform1f(L.u_clip!, this.decoupe ? 1 : 0);
    const k = this.part();
    gl.uniform1f(L.u_mix!, k);
    gl.uniform1f(L.u_opacity!, opacite);
    if (strates.creux) gl.uniform2f(L.u_socle!, strates.niveaux.length + 1.5, -1);
    else gl.uniform2f(L.u_socle!, 1.5, 1);
    gl.uniform1f(L.u_guide!, strates.guide ?? 0);
    gl.uniform1f(L.u_nuit!, this.nuit ? 1 : 0);
    gl.uniform1f(L.u_px!, px);
    // l'ombre s'allonge moins vite que la carte ne grossit : 5 px par feuille sur la France, 10 près d'une ville
    const feuille = px * 5 * 2 ** (0.3 * (z - 5.5));
    gl.uniform1f(L.u_feuille!, feuille);
    const niveau = niveauBlocs(this.blocs, champ.nx, champ.ny, rect, feuille * 7);
    gl.uniform3f(L.u_blocCote!, champ.nx / (COTE_BLOC * 2 ** niveau), champ.ny / (COTE_BLOC * 2 ** niveau), niveau);
    gl.uniform1i(L.u_n!, strates.niveaux.length);
    const niv = new Float32Array(NMAX);
    niv.set(strates.niveaux);
    gl.uniform1fv(L.u_niv!, niv);
    const col = new Float32Array((NMAX + 1) * 3);
    strates.couleurs.slice(0, NMAX + 1).forEach((c, i) => col.set(c.map((x) => x / 255), i * 3));
    gl.uniform3fv(L.u_col!, col);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.STENCIL_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
    if (k < 1) map.triggerRepaint();
  }
}
