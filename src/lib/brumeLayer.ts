// La mer de brume des particules, calculée sur la carte graphique (WebGL2) : un sol en relief, et une nappe dont
// l'épaisseur suit la concentration. Elle remplit d'abord les plaines et les vallées ; les hauteurs en émergent.
// La concentration vient du modèle ; la place de la brume dans chaque vallée suit le relief, elle n'est pas mesurée.
// Le même sol, sans brume, porte les fleurs des pollens.
//
// Relief : une image de tout le pays (scripts/build_brume.py, 850 m par pixel), puis, de près, les tuiles
// d'altitude de la carte assemblées sur la vue.
import type { CustomLayerInterface, CustomRenderMethodInput, Map as MLMap } from "maplibre-gl";
import { tuileDem } from "./dem.ts";
import { compileProgram, mercX, mercY } from "./flowLayer.ts";
import { textureMasque, type MasqueFrance } from "./franceMask.ts";
import type { Champ } from "./strateLayer.ts";

/** Emprise de brume.webp : ouest, sud, est, nord */
const RELIEF = [-5.6, 41.2, 10, 51.3] as const;
const Z_PRES = 6.8;
const TUILES_MAX = 20;

const VS = `#version 300 es
precision highp float;
uniform mat4 u_matrix;
uniform vec4 u_rect;
out vec2 v_m;
void main() {
  v_m = mix(u_rect.xy, u_rect.zw, vec2(gl_VertexID & 1, gl_VertexID >> 1));
  gl_Position = u_matrix * vec4(v_m, 0.0, 1.0);
}`;

const FS = `#version 300 es
precision highp float;
in vec2 v_m;
uniform highp sampler2D u_champ;
uniform sampler2D u_mask;
uniform sampler2D u_relief;
uniform highp sampler2D u_pres;
uniform vec4 u_champRect;
uniform vec4 u_maskRect;
uniform vec4 u_reliefRect;
uniform vec4 u_presRect; // zw nuls : pas de relief fin
uniform vec2 u_presPas;  // un pixel du relief fin, en Mercator
uniform float u_clip;
uniform float u_mix;
uniform float u_opacity;
uniform float u_brume;   // 0 : le sol seul
uniform float u_echelle; // vers l'équivalent PM2,5
uniform float u_nuit;
uniform float u_px;
uniform float u_zoom;
uniform float u_derive;  // la brume glisse avec les heures
uniform vec3 u_bas;
uniform vec3 u_haut;
out vec4 o;
const vec2 LUM = vec2(-0.78, -0.62);

float pays(vec2 m) {
  vec2 q = (m - u_maskRect.xy) / (u_maskRect.zw - u_maskRect.xy);
  float d = all(greaterThan(q, vec2(0.0))) && all(lessThan(q, vec2(1.0))) ? textureLod(u_mask, q, 0.0).r : 0.0;
  return mix(1.0, d, u_clip);
}
// une des trois bandes de l'image : altitude, ombrage, plancher de la brume
float bande(vec2 m, float k) {
  vec2 q = clamp((m - u_reliefRect.xy) / (u_reliefRect.zw - u_reliefRect.xy), 0.001, 0.999);
  return texture(u_relief, vec2(q.x, (q.y + k) / 3.0)).r;
}
float alti(float c) { return c * c * 4810.0; }
float hash(vec2 p) {
  p = fract(p * vec2(0.1031, 0.1030));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x);
}
float bruit(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
}
// moutonnement : des bosses rondes, séparées par des creux
float bosses(vec2 p) {
  float s = 0.0, a = 0.55;
  for (int i = 0; i < 4; i++) {
    s += a * (1.0 - pow(1.0 - abs(2.0 * bruit(p) - 1.0), 2.0));
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3;
    a *= 0.5;
  }
  return s;
}
// la taille des bosses suit le zoom : deux échelles voisines fondues l'une dans l'autre
float moutons(vec2 m) {
  float z = u_zoom * 0.8;
  float k = floor(z), t = smoothstep(0.0, 1.0, z - k);
  vec2 d = vec2(u_derive, u_derive * 0.35);
  return mix(bosses(m * 26.0 * exp2(k / 0.8) * 0.16 + d), bosses(m * 26.0 * exp2((k + 1.0) / 0.8) * 0.16 + d), t);
}
// blanc cassé, ambre au repère, rouille, lie-de-vin : mêmes couleurs que src/lib/airFormes.ts
uniform float u_niv[7];
uniform vec3 u_col[7];
vec3 rampe(float v) {
  vec3 c = u_col[0];
  for (int i = 1; i < 7; i++) c = mix(c, u_col[i], clamp((v - u_niv[i - 1]) / (u_niv[i] - u_niv[i - 1]), 0.0, 1.0));
  return c;
}
void main() {
  float p = pays(v_m);
  float dedans = clamp((p - 0.5) / max(fwidth(p), 1e-4) + 0.5, 0.0, 1.0);
  // sol : altitude et ombrage du pays, puis relief fin sur la vue
  float alt = alti(bande(v_m, 0.0));
  float jour = bande(v_m, 1.0);
  vec2 q = (v_m - u_presRect.xy) / max(u_presRect.zw - u_presRect.xy, 1e-9);
  vec2 b = min(q, 1.0 - q);
  float pres = u_presRect.z > 0.0 ? smoothstep(0.0, 0.04, min(b.x, b.y)) * smoothstep(${Z_PRES.toFixed(1)}, ${(Z_PRES + 0.5).toFixed(1)}, u_zoom) : 0.0;
  if (pres > 0.0) {
    vec2 e = u_presPas / (u_presRect.zw - u_presRect.xy);
    float gauche = texture(u_pres, q - vec2(e.x, 0.0)).r, droite = texture(u_pres, q + vec2(e.x, 0.0)).r;
    float nord = texture(u_pres, q - vec2(0.0, e.y)).r, sud = texture(u_pres, q + vec2(0.0, e.y)).r;
    // pente réelle, un peu forcée de loin ; un pixel du relief vaut u_presPas × 27 600 km à cette latitude
    float force = mix(3.4, 1.8, smoothstep(7.0, 12.0, u_zoom)) / (2.0 * u_presPas.x * 27.6e6);
    vec3 n = normalize(vec3(-(droite - gauche) * force, -(sud - nord) * force, 1.0));
    jour = mix(jour, clamp(dot(n, normalize(vec3(-0.58, -0.52, 0.62))), 0.0, 1.0), pres);
    alt = mix(alt, max(0.0, texture(u_pres, q).r), pres);
  }
  vec3 sol = mix(u_bas, u_haut, smoothstep(800.0, 2400.0, alt));
  sol *= mix(0.52, 1.0, smoothstep(0.05, 0.75, jour)) + 0.13 * smoothstep(0.7, 1.0, jour);

  vec3 rgb = sol;
  if (u_brume > 0.0) {
    vec2 v2 = texture(u_champ, (v_m - u_champRect.xy) / (u_champRect.zw - u_champRect.xy)).rg;
    float v = mix(v2.x, v2.y, u_mix) * u_echelle;
    float m = moutons(v_m);
    float bossu = m - moutons(v_m + LUM * u_px * 5.0);
    // dessus de la nappe : plus il y a de particules, plus elle monte sur les pentes
    float dessus = alti(bande(v_m, 2.0)) + 40.0 + 1500.0 * pow(min(v, 60.0) / 50.0, 0.8) + (m - 0.6) * 170.0;
    float epais = 160.0 + 9.0 * v;
    float d = smoothstep(-0.35, 1.0, (dessus - alt) / epais);
    float a = min(0.965, 2.4 * pow(v / 50.0, 0.85)) * d * (0.93 + 0.12 * m);
    vec3 nappe = rampe(v) * mix(1.0, 0.86, u_nuit);
    nappe *= 0.93 + clamp(bossu * 1.5, -0.2, 0.2) + 0.1 * (m - 0.55);
    // bord de la nappe, plus clair : la lumière la traverse
    nappe = mix(nappe, nappe * 1.12, (1.0 - d) * 0.8);
    // ombre de la nappe sur les pentes juste au-dessus d'elle
    rgb *= 1.0 - 0.16 * a * (1.0 - d);
    rgb = mix(rgb, min(nappe, 1.0), a);
  }
  // le pays posé sur la mer
  float ombre = 0.0;
  if (u_clip > 0.5 && dedans < 1.0) for (int i = 1; i <= 8; i++) ombre += pays(v_m + LUM * u_px * float(i) * 1.6) / 8.0;
  float aMer = 0.36 * smoothstep(0.1, 1.0, ombre);
  o = vec4(mix(vec3(0.05, 0.06, 0.09) * aMer, rgb, dedans), mix(aMer, 1.0, dedans)) * u_opacity;
}`;

const U = ["u_matrix", "u_rect", "u_champ", "u_mask", "u_relief", "u_pres", "u_champRect", "u_maskRect", "u_reliefRect", "u_presRect", "u_presPas", "u_clip", "u_mix", "u_opacity", "u_brume", "u_echelle", "u_nuit", "u_px", "u_zoom", "u_derive", "u_bas", "u_haut", "u_niv", "u_col"] as const;
type Rgb = [number, number, number];
type Mosaique = { v: Float32Array; nx: number; ny: number; rect: [number, number, number, number]; cle: string };
export type Sol = { bas: Rgb; haut: Rgb };
export type Brume = { echelle: number; niveaux: number[]; couleurs: Rgb[] };

export class BrumeLayer implements CustomLayerInterface {
  readonly type = "custom" as const;
  readonly renderingMode = "2d" as const;
  readonly id: string;
  private nuit: boolean;
  private map: MLMap | null = null;
  private prog: WebGLProgram | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private loc: Partial<Record<(typeof U)[number], WebGLUniformLocation | null>> = {};
  private tex: Record<"champ" | "mask" | "relief" | "pres", WebGLTexture | null> = { champ: null, mask: null, relief: null, pres: null };
  private relief: ImageBitmap | null = null;
  private reliefDemande = false;
  private masque: MasqueFrance | null = null;
  private masqueSale = false;
  private echec = false;
  private champ: Champ | null = null;
  private avant: Float32Array | null = null;
  private champSale = false;
  private brume: Brume | null = null;
  private sol: Sol = { bas: [94, 115, 121], haut: [221, 226, 223] };
  private debut = 0;
  private duree = 0;
  private derive = [0, 0];
  private opacite = 0;
  private decoupe = true;
  private pres: Mosaique | null = null;
  private presSale = false;
  private presVoulue = "";
  private tuiles = new Map<string, Promise<{ v: Float32Array; n: number } | null>>();

  constructor(id: string, nuit = false) {
    this.id = id;
    this.nuit = nuit;
  }
  onAdd(map: MLMap) {
    this.map = map;
    map.on("moveend", this.approcher);
  }
  onRemove(map: MLMap, gl: WebGL2RenderingContext) {
    map.off("moveend", this.approcher);
    for (const t of Object.values(this.tex)) gl.deleteTexture(t);
    gl.deleteVertexArray(this.vao);
    gl.deleteProgram(this.prog);
    this.relief?.close();
  }
  setMasque(m: MasqueFrance | null) {
    this.masqueSale ||= m !== this.masque;
    this.masque = m;
    this.map?.triggerRepaint();
  }
  setRendu(opacite: number, decoupe: boolean) {
    const allume = opacite > 0 && this.opacite <= 0;
    this.opacite = opacite;
    this.decoupe = decoupe;
    if (allume) {
      void this.lireRelief();
      this.approcher();
    }
    this.map?.triggerRepaint();
  }
  /** Le sol, seul ou sous une brume. */
  setSol(sol: Sol, brume: Brume | null) {
    this.sol = sol;
    this.brume = brume;
    this.map?.triggerRepaint();
  }
  private part() {
    return this.duree ? Math.min(1, (performance.now() - this.debut) / this.duree) : 1;
  }
  /** Nouvelle heure ou nouveau polluant ; `duree` > 0 : la nappe glisse de l'une à l'autre. */
  setChamp(c: Champ, duree = 0, heure = 0) {
    const k = this.part();
    const { avant, champ } = this;
    const suite = duree > 0 && champ && avant && champ.v.length === c.v.length;
    this.avant = suite ? champ.v.map((x, i) => avant[i] + (x - avant[i]) * k) : c.v;
    this.derive = [suite ? this.derive[0] + (this.derive[1] - this.derive[0]) * k : heure * 0.05, heure * 0.05];
    this.champ = c;
    this.duree = suite ? duree : 0;
    this.debut = performance.now();
    this.champSale = true;
    this.map?.triggerRepaint();
  }

  private async lireRelief() {
    if (this.reliefDemande) return;
    this.reliefDemande = true;
    try {
      const r = await fetch("/data/geo/brume.webp");
      if (!r.ok) throw new Error(String(r.status));
      this.relief = await createImageBitmap(await r.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
      this.map?.triggerRepaint();
    } catch {
      this.reliefDemande = false;
    }
  }

  // ── Relief fin : les tuiles d'altitude de la vue, assemblées dans une seule texture ──
  private approcher = () => {
    const map = this.map;
    if (!map || this.opacite <= 0 || map.getZoom() < Z_PRES) return;
    const vue = map.getBounds();
    let z = Math.min(12, Math.floor(map.getZoom()));
    const cases = (n: number) => [mercX(vue.getWest()), mercX(vue.getEast()), mercY(vue.getNorth()), mercY(vue.getSouth())].map((x) => Math.floor(x * 2 ** n));
    let [a, b, c, d] = cases(z);
    while ((b - a + 1) * (d - c + 1) > TUILES_MAX) [a, b, c, d] = cases(--z);
    const cle = [z, a, b, c, d].join();
    if (cle === this.presVoulue) return;
    this.presVoulue = cle;
    const liste: [number, number][] = [];
    for (let y = c; y <= d; y++) for (let x = a; x <= b; x++) liste.push([x, y]);
    void Promise.all(liste.map(([x, y]) => this.tuile(z, x, y))).then((t) => {
      const n = t.find((q) => q)?.n;
      if (this.presVoulue !== cle || !n) return;
      const nx = (b - a + 1) * n;
      const v = new Float32Array(nx * (d - c + 1) * n);
      t.forEach((q, i) => {
        if (!q || q.n !== n) return;
        const [ox, oy] = [(liste[i][0] - a) * n, (liste[i][1] - c) * n];
        for (let y = 0; y < n; y++) v.set(q.v.subarray(y * n, (y + 1) * n), (oy + y) * nx + ox);
      });
      const u = 2 ** z;
      this.pres = { v, nx, ny: (d - c + 1) * n, rect: [a / u, c / u, (b + 1) / u, (d + 1) / u], cle };
      this.presSale = true;
      this.map?.triggerRepaint();
    });
  };
  private tuile(z: number, x: number, y: number) {
    const cle = `${z}/${x}/${y}`;
    let p = this.tuiles.get(cle);
    if (!p) {
      p = lireTuile(tuileDem(z, x, y)).catch(() => {
        this.tuiles.delete(cle);
        return null;
      });
      this.tuiles.set(cle, p);
      for (const vieille of this.tuiles.keys()) {
        if (this.tuiles.size <= TUILES_MAX * 2) break;
        this.tuiles.delete(vieille);
      }
    }
    return p;
  }

  render(gl: WebGL2RenderingContext, args: CustomRenderMethodInput) {
    const { map, champ, avant, brume, relief } = this;
    if (this.opacite <= 0 || this.echec || !map || !relief || (brume && !champ) || (this.decoupe && !this.masque)) return;
    if (!this.prog) {
      this.prog = compileProgram(gl, VS, FS);
      if (!this.prog || relief.height > gl.getParameter(gl.MAX_TEXTURE_SIZE)) {
        this.echec = true;
        return;
      }
      for (const u of U) this.loc[u] = gl.getUniformLocation(this.prog, u);
      this.vao = gl.createVertexArray();
    }
    gl.activeTexture(gl.TEXTURE0);
    const neutre = () => {
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    };
    const regler = (t: WebGLTexture | null) => {
      gl.bindTexture(gl.TEXTURE_2D, t);
      neutre();
      for (const f of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, f, gl.LINEAR);
      for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, w, gl.CLAMP_TO_EDGE);
    };
    if (!this.tex.relief) {
      regler((this.tex.relief = gl.createTexture()));
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, relief);
    }
    if (!this.tex.pres) {
      regler((this.tex.pres = gl.createTexture()));
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, 1, 1, 0, gl.RED, gl.FLOAT, new Float32Array(1));
    }
    if (!this.tex.champ) {
      regler((this.tex.champ = gl.createTexture()));
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, 1, 1, 0, gl.RG, gl.FLOAT, new Float32Array(2));
    }
    if (this.presSale && this.pres) {
      this.presSale = false;
      regler(this.tex.pres);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, this.pres.nx, this.pres.ny, 0, gl.RED, gl.FLOAT, this.pres.v);
    }
    if (this.champSale && champ && avant) {
      this.champSale = false;
      const d = new Float32Array(champ.v.length * 2);
      for (let i = 0; i < champ.v.length; i++) [d[i * 2], d[i * 2 + 1]] = [avant[i], champ.v[i]];
      regler(this.tex.champ);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, champ.nx, champ.ny, 0, gl.RG, gl.FLOAT, d);
    }
    if (this.masque && (this.masqueSale || !this.tex.mask)) {
      gl.deleteTexture(this.tex.mask);
      this.tex.mask = textureMasque(gl, this.masque);
      this.masqueSale = false;
    }

    const L = this.loc;
    gl.useProgram(this.prog);
    gl.bindVertexArray(this.vao);
    (["champ", "mask", "relief", "pres"] as const).forEach((t, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, this.tex[t]);
      gl.uniform1i(L[`u_${t}`]!, i);
    });
    const merc = ([o, s, e, n]: readonly [number, number, number, number]) => [mercX(o), mercY(n), mercX(e), mercY(s)] as const;
    const cadre = merc(RELIEF);
    const z = map.getZoom();
    const k = this.part();
    gl.uniformMatrix4fv(L.u_matrix!, false, new Float32Array(args.defaultProjectionData.mainMatrix as ArrayLike<number>));
    gl.uniform4f(L.u_rect!, ...cadre);
    gl.uniform4f(L.u_reliefRect!, ...cadre);
    gl.uniform4f(L.u_champRect!, ...(champ ? merc(champ.emprise) : cadre));
    gl.uniform4f(L.u_maskRect!, ...(this.masque?.rect ?? ([0, 0, 1, 1] as const)));
    const p = this.pres;
    gl.uniform4f(L.u_presRect!, ...(p?.rect ?? ([0, 0, 0, 0] as const)));
    gl.uniform2f(L.u_presPas!, p ? (p.rect[2] - p.rect[0]) / p.nx : 1, p ? (p.rect[3] - p.rect[1]) / p.ny : 1);
    gl.uniform1f(L.u_clip!, this.decoupe ? 1 : 0);
    gl.uniform1f(L.u_mix!, k);
    gl.uniform1f(L.u_opacity!, this.opacite);
    gl.uniform1f(L.u_brume!, brume ? 1 : 0);
    gl.uniform1f(L.u_echelle!, brume?.echelle ?? 1);
    gl.uniform1f(L.u_nuit!, this.nuit ? 1 : 0);
    gl.uniform1f(L.u_px!, 1 / (512 * 2 ** z));
    gl.uniform1f(L.u_zoom!, z);
    gl.uniform1f(L.u_derive!, this.derive[0] + (this.derive[1] - this.derive[0]) * k);
    gl.uniform3f(L.u_bas!, ...(this.sol.bas.map((x) => x / 255) as Rgb));
    gl.uniform3f(L.u_haut!, ...(this.sol.haut.map((x) => x / 255) as Rgb));
    if (brume) {
      gl.uniform1fv(L.u_niv!, brume.niveaux.slice(0, 7));
      gl.uniform3fv(L.u_col!, brume.couleurs.slice(0, 7).flatMap((c) => c.map((x) => x / 255)));
    }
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

async function lireTuile(url: string) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(String(r.status));
  const img = await createImageBitmap(await r.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  const c = document.createElement("canvas");
  const n = (c.width = c.height = img.width);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  img.close();
  const px = ctx.getImageData(0, 0, n, n).data;
  const v = new Float32Array(n * n);
  for (let i = 0; i < v.length; i++) v[i] = Math.max(0, px[i * 4] * 256 + px[i * 4 + 1] + px[i * 4 + 2] / 256 - 32768);
  return { v, n };
}
