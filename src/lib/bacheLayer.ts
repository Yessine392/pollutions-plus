// L'ammoniac en bâche gonflée, dessiné en direct sur la carte graphique (WebGL2). Le pays est couvert d'une bâche
// cousue en carreaux ; chacun se soulève vers le haut de l'écran selon les tonnes d'ammoniac par km², si bien que
// le volume se lit sans incliner la carte. De loin des carreaux de 22 km, de près la maille de l'inventaire, puis
// ses divisions : le gonflement garde ainsi la même allure à tous les zooms.
import type { CustomLayerInterface, CustomRenderMethodInput, Map as MLMap } from "maplibre-gl";
import { type Bache, type Carreau, bosse, carreauEn, centreCarreau, emprise, teinteAmmoniac } from "./ammoniac.ts";
import { compileProgram, mercX, mercY } from "./flowLayer.ts";
import { type MasqueFrance, textureMasque } from "./franceMask.ts";

/** Hauteur d'un carreau à 1 t/km², en largeurs de carreau ; à l'écran elle se voit sous 27° */
const HAUTEUR = 0.27;
const PENTE = 0.5;
const GONFLE_MS = 1500;
const APLATIT_MS = 600;
const PETITS_PX = 34; // la maille fine arrive dès qu'elle garde cette largeur
const PARTAGE_PX = 58; // puis elle se partage en quatre, valeurs inchangées
const SEG = 12; // côtés du maillage d'un carreau

const VS = `#version 300 es
precision highp float;
layout(location=0) in vec4 a_rect;   // ouest, nord, est, sud (Mercator)
layout(location=1) in vec4 a_teinte; // couleur, puis tonnes par km²
layout(location=2) in float a_graine;
uniform mat4 u_matrix;
uniform vec2 u_ecran;
uniform vec4 u_pays;      // emprise du masque du pays
uniform sampler2D u_masque;
uniform float u_cote;     // pixels de la largeur d'un carreau
uniform float u_gonfle;
uniform float u_bas;      // décalage des passes d'ombre et de tranche, en pixels
uniform float u_passe;
uniform float u_lod;
out vec2 v_uv;
out vec2 v_pays;
flat out vec3 v_teinte;
flat out float v_h;
out float v_bord;
float bosse(vec2 p) { vec2 q = max(1.0 - pow(abs(p), vec2(2.6)), 0.0); return pow(q.x * q.y, 0.62); }
void main() {
  int n = ${SEG + 1};
  vec2 t = vec2(gl_VertexID % n, gl_VertexID / n) / float(n - 1);
  v_uv = t * 2.0 - 1.0;
  vec2 sol = mix(a_rect.xy, a_rect.zw, t);
  v_pays = (sol - u_pays.xy) / (u_pays.zw - u_pays.xy);
  // tendue à plat sur la côte et les frontières, la bâche se soulève vers l'intérieur
  v_bord = sqrt(clamp(textureLod(u_masque, v_pays, u_lod).r * 2.0 - 1.0, 0.0, 1.0));
  float g = clamp(u_gonfle * 1.6 - a_graine * 0.6, 0.0, 1.0);
  g = 1.0 - pow(1.0 - g, 3.0);
  v_h = a_teinte.w * ${HAUTEUR.toFixed(2)} * g;
  v_teinte = a_teinte.rgb;
  gl_Position = u_matrix * vec4(sol, 0.0, 1.0);
  float haut = u_passe > 1.5 ? bosse(v_uv) * v_h * v_bord * u_cote * ${PENTE.toFixed(2)} : -u_bas;
  gl_Position.y += haut * 2.0 / u_ecran.y * gl_Position.w;
}`;
const FS = `#version 300 es
precision highp float;
in vec2 v_uv;
in vec2 v_pays;
flat in vec3 v_teinte;
flat in float v_h;
in float v_bord;
uniform sampler2D u_masque;
uniform float u_passe;
uniform float u_opacite;
uniform float u_sombre;
uniform float u_couture; // demi-largeur d'un pixel, en unités du carreau
uniform float u_plis;    // force des fronces
out vec4 o;
float bosse(vec2 p) { vec2 q = max(1.0 - pow(abs(p), vec2(2.6)), 0.0); return pow(q.x * q.y, 0.62); }
float fronces(vec2 p) {
  vec2 e = exp((abs(p.yx) - 1.0) / 0.22) * (0.5 + 0.5 * cos(p * 9.42 + v_teinte.x * 40.0));
  return 1.0 - u_plis * max(e.x, e.y);
}
float H(vec2 p) { return bosse(p) * fronces(p) * v_h * 2.0 * v_bord; }
void main() {
  if (u_passe < 0.5) { // ombre portée, floue
    float s = smoothstep(0.1, 0.9, textureLod(u_masque, v_pays, 3.0).r);
    o = vec4(0.0, 0.0, 0.0, s * mix(0.26, 0.5, u_sombre) * u_opacite);
    return;
  }
  float d = texture(u_masque, v_pays).r - 0.5;
  float a = clamp(d / max(fwidth(d), 0.02) + 0.5, 0.0, 1.0) * u_opacite;
  if (a <= 0.002) discard;
  if (u_passe < 1.5) { // tranche de la bâche
    o = vec4(mix(vec3(0.70, 0.64, 0.53), vec3(0.09, 0.10, 0.15), u_sombre) * a, a);
    return;
  }
  float e = 0.03;
  float gx = (H(v_uv + vec2(e, 0.0)) - H(v_uv - vec2(e, 0.0))) / (2.0 * e);
  float gy = (H(v_uv + vec2(0.0, e)) - H(v_uv - vec2(0.0, e))) / (2.0 * e); // vers le sud
  vec3 n = normalize(vec3(-gx, gy, 1.55)); // pentes adoucies : la face avant reste lisible
  vec3 soleil = normalize(vec3(-0.55, 0.62, 0.72));
  float jour = max(dot(n, soleil), 0.0) / soleil.z;
  float ciel = 0.5 + 0.5 * n.z;
  float lum = 0.6 * ciel + 0.42 * min(jour, 1.35);
  // à l'ombre, la toile garde sa couleur au lieu de virer au brun
  vec3 c = mix(pow(v_teinte, vec3(1.0 + 1.1 * max(0.0, 1.0 - lum))) * mix(0.62, 1.0, lum), v_teinte * lum, mix(0.25, 0.7, u_sombre));
  // vinyle : un reflet net, un halo large
  vec3 mi = normalize(soleil + vec3(0.0, -0.45, 0.89));
  float r = max(dot(n, mi), 0.0);
  float gonfle = smoothstep(0.0, 0.12, v_h * v_bord);
  c += (0.55 * pow(r, 90.0) + 0.10 * pow(r, 14.0)) * gonfle * mix(1.0, 0.8, u_sombre);
  float bord = 1.0 - max(abs(v_uv.x), abs(v_uv.y));
  c *= 1.0 - mix(0.30, 0.45, u_sombre) * exp(-bord / max(0.05, u_couture * 1.2));
  o = vec4(clamp(c, 0.0, 1.0) * a, a);
}`;

const UNIFORMES = ["u_matrix", "u_ecran", "u_pays", "u_masque", "u_cote", "u_gonfle", "u_bas", "u_passe", "u_lod", "u_opacite", "u_sombre", "u_couture", "u_plis"] as const;
const CHAMPS = [4, 4, 1];
const PAR_CARREAU = 9;

export class BacheLayer implements CustomLayerInterface {
  readonly type = "custom" as const;
  readonly renderingMode = "2d" as const;
  readonly id: string;
  visible = false;
  drawn = false;
  /** 3 : carreaux de 22 km ; 1 : maille de l'inventaire */
  taille: 1 | 3 = 3;
  plat = false;
  private map: MLMap | null = null;
  private etat: "new" | "ok" | "failed" = "new";
  private prog: WebGLProgram | null = null;
  private loc: Partial<Record<(typeof UNIFORMES)[number], WebGLUniformLocation | null>> = {};
  private vao: WebGLVertexArrayObject | null = null;
  private vbo: WebGLBuffer | null = null;
  private ibo: WebGLBuffer | null = null;
  private tex: WebGLTexture | null = null;
  private masque: MasqueFrance | null = null;
  private masqueSale = false;
  private bache: Bache | null = null;
  private partage = 0; // divisions successives de la maille fine
  private zone: [number, number, number, number] | null = null; // degrés : ouest, sud, est, nord
  private nombre = 0;
  private sale = false;
  private cap = 0;
  private gonfle = 0;
  private avant = 0;
  private readonly sombre: boolean;
  private readonly onFail?: () => void;

  constructor(id: string, sombre: boolean, onFail?: () => void) {
    this.id = id;
    this.sombre = sombre;
    this.onFail = onFail;
  }
  onAdd(map: MLMap) {
    this.map = map;
  }
  onRemove(_map: MLMap, gl: WebGL2RenderingContext) {
    for (const b of [this.vbo, this.ibo]) gl.deleteBuffer(b);
    gl.deleteVertexArray(this.vao);
    gl.deleteTexture(this.tex);
    gl.deleteProgram(this.prog);
  }
  setVisible(v: boolean) {
    if (v === this.visible) return;
    this.visible = v;
    this.drawn = false;
    this.gonfle = 0;
    this.avant = 0;
    this.map?.triggerRepaint();
  }
  setPlat(v: boolean) {
    if (v === this.plat) return;
    this.plat = v;
    this.avant = 0;
    this.map?.triggerRepaint();
  }
  setMasque(m: MasqueFrance | null) {
    this.masque = m;
    this.masqueSale = !!m;
    this.map?.triggerRepaint();
  }
  setBache(b: Bache) {
    if (b === this.bache) return;
    this.bache = b;
    this.sale = true;
    this.map?.triggerRepaint();
  }

  private cote(z: number) {
    return (this.taille / 10 / 360 / 2 ** this.partage) * 512 * 2 ** z;
  }
  /** Le carreau sous un point de l'écran : le plus en avant dont le gonflement couvre ce point. */
  sous(x: number, y: number): Carreau | null {
    const { map, bache } = this;
    if (!this.visible || !this.drawn || !map || !bache) return null;
    const cote = this.cote(map.getZoom());
    const fin = 2 ** this.partage;
    for (let d = this.plat ? 0 : Math.ceil(cote * 1.1); d >= 0; d -= Math.min(2, d || 1)) {
      const { lng, lat } = map.unproject([x, y + d]);
      const c = carreauEn(bache, this.taille, lng, lat);
      if (!c || (this.masque && this.masque.doux(mercX(lng), mercY(lat)) < 0.3)) continue;
      const [o, s, e, n] = emprise(c);
      const u = ((((lng - o) / (e - o)) * fin) % 1) * 2 - 1;
      const v = ((((lat - s) / (n - s)) * fin) % 1) * 2 - 1;
      if (bosse(u, v) * c.dens * HAUTEUR * PENTE * cote * (this.plat ? 0 : 1) >= d) return c;
    }
    return null;
  }

  /** Centres (lon, lat) des carreaux dessinés, pour la carte au clavier. */
  centres(): [number, number][] {
    if (!this.visible || !this.drawn || !this.bache) return [];
    return [...(this.taille === 3 ? this.bache.grands : this.bache.petits).values()].map(centreCarreau);
  }

  private init(gl: WebGL2RenderingContext): boolean {
    this.prog = compileProgram(gl, VS, FS);
    if (!this.prog) return false;
    for (const n of UNIFORMES) this.loc[n] = gl.getUniformLocation(this.prog, n);
    this.vao = gl.createVertexArray();
    this.vbo = gl.createBuffer();
    this.ibo = gl.createBuffer();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    let de = 0;
    CHAMPS.forEach((n, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, PAR_CARREAU * 4, de);
      gl.vertexAttribDivisor(i, 1);
      de += n * 4;
    });
    const f: number[] = [];
    for (let j = 0; j < SEG; j++)
      for (let i = 0; i < SEG; i++) {
        const a = j * (SEG + 1) + i;
        const b = a + SEG + 1;
        f.push(a, b, a + 1, a + 1, b, b + 1);
      }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(f), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return true;
  }

  /** Choisit la finesse des carreaux pour ce zoom ; recharge si la vue sort de la zone préparée. */
  private ajuster(map: MLMap, z: number) {
    const maille = (0.1 / 360) * 512 * 2 ** z;
    const taille = maille >= PETITS_PX ? 1 : 3;
    const partage = taille === 3 ? 0 : Math.max(0, Math.min(8, Math.floor(Math.log2(maille / PARTAGE_PX))));
    const b = map.getBounds();
    const v = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()] as const;
    const e = this.zone;
    const dedans = taille === 3 || (!!e && v[0] >= e[0] && v[1] >= e[1] && v[2] <= e[2] && v[3] <= e[3]);
    if (taille === this.taille && partage === this.partage && dedans) return;
    const [mx, my] = [(v[2] - v[0]) * 0.25, (v[3] - v[1]) * 0.25];
    this.taille = taille;
    this.partage = partage;
    this.zone = taille === 3 ? null : [v[0] - mx, v[1] - my, v[2] + mx, v[3] + my];
    this.sale = true;
  }

  private charger(gl: WebGL2RenderingContext) {
    const { bache, zone } = this;
    const fin = 2 ** this.partage;
    type Case = { r: [number, number, number, number]; c: Carreau; prof: number };
    const l: Case[] = [];
    // du fond vers l'avant de l'écran : un carreau gonflé cache le pied de celui de derrière
    const a = (this.cap * Math.PI) / 180;
    const [ux, uy] = [-Math.sin(a), Math.cos(a)];
    for (const c of (this.taille === 3 ? bache!.grands : bache!.petits).values()) {
      const [o, s, e, n] = emprise(c);
      if (zone && (e < zone[0] || o > zone[2] || n < zone[1] || s > zone[3])) continue;
      for (let j = 0; j < fin; j++)
        for (let i = 0; i < fin; i++) {
          const [w, x] = [o + ((e - o) * i) / fin, o + ((e - o) * (i + 1)) / fin];
          const [h, k] = [n - ((n - s) * j) / fin, n - ((n - s) * (j + 1)) / fin];
          if (zone && (x < zone[0] || w > zone[2] || h < zone[1] || k > zone[3])) continue;
          const r: Case["r"] = [mercX(w), mercY(h), mercX(x), mercY(k)];
          l.push({ r, c, prof: (r[0] + r[2]) * ux + (r[1] + r[3]) * uy });
        }
    }
    l.sort((p, q) => p.prof - q.prof);
    const d = new Float32Array(l.length * PAR_CARREAU);
    l.forEach(({ r, c }, k) => d.set([...r, ...teinteAmmoniac(c.dens, c.part, !this.sombre), c.dens, (((c.i * 7 + c.j * 13) * 0.618034) % 1 + 1) % 1], k * PAR_CARREAU));
    this.nombre = l.length;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW);
    this.sale = false;
  }

  render(gl: WebGL2RenderingContext, args: CustomRenderMethodInput) {
    const { map } = this;
    if (!this.visible || !map || !this.bache || !this.masque || this.etat === "failed") return;
    if (this.etat === "new") {
      this.etat = this.init(gl) ? "ok" : "failed";
      if (this.etat === "failed") {
        this.onFail?.();
        return;
      }
    }
    if (this.masqueSale) {
      gl.deleteTexture(this.tex);
      gl.activeTexture(gl.TEXTURE0);
      this.tex = textureMasque(gl, this.masque);
      this.masqueSale = false;
    }
    const cap = Math.round(map.getBearing() / 15) * 15;
    if (cap !== this.cap) {
      this.cap = cap;
      this.sale = true;
    }
    const z = map.getZoom();
    this.ajuster(map, z);
    if (this.sale) this.charger(gl);

    // le gaz monte, ou s'échappe quand on demande la version à plat
    const t = performance.now();
    const but = this.plat ? 0 : 1;
    const pas = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : (this.avant ? t - this.avant : 0) / (this.plat ? APLATIT_MS : GONFLE_MS);
    this.gonfle = but > this.gonfle ? Math.min(but, this.gonfle + pas) : Math.max(but, this.gonfle - pas);
    this.avant = t;

    const { clientWidth: w, clientHeight: h } = map.getCanvas();
    const cote = this.cote(z);
    const { loc } = this;
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.STENCIL_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    // l'arrière des bosses, caché, tourne le dos à l'écran
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.frontFace(gl.CCW);
    gl.useProgram(this.prog);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.uniform1i(loc.u_masque!, 0);
    gl.uniformMatrix4fv(loc.u_matrix!, false, new Float32Array(args.defaultProjectionData.mainMatrix as ArrayLike<number>));
    gl.uniform2f(loc.u_ecran!, w, h);
    gl.uniform4f(loc.u_pays!, ...this.masque.rect);
    gl.uniform1f(loc.u_cote!, cote);
    gl.uniform1f(loc.u_gonfle!, this.gonfle);
    gl.uniform1f(loc.u_sombre!, this.sombre ? 1 : 0);
    gl.uniform1f(loc.u_couture!, 2 / cote);
    // sous une trentaine de pixels, les fronces ne seraient que du bruit
    gl.uniform1f(loc.u_plis!, 0.34 * Math.max(0, Math.min(1, (cote - 16) / 24)));
    // la bande tendue le long de la côte s'amincit en approchant
    gl.uniform1f(loc.u_lod!, Math.max(0, Math.min(3.5, 9.5 - z)));
    // de près, la bâche s'efface pour laisser lire les rues et les noms
    gl.uniform1f(loc.u_opacite!, 1 - 0.45 * Math.max(0, Math.min(1, (z - 8.6) / 2)));
    const tranche = Math.min(7, 1.2 + z * 0.45);
    for (const [passe, bas] of [[0, tranche * 1.9], [1, tranche], [2, 0]]) {
      if (passe < 2 && z > 8.6) continue; // sous une bâche transparente, elles se verraient à travers
      gl.uniform1f(loc.u_passe!, passe);
      gl.uniform1f(loc.u_bas!, bas);
      gl.drawElementsInstanced(gl.TRIANGLES, SEG * SEG * 6, gl.UNSIGNED_SHORT, 0, this.nombre);
    }
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    this.drawn = true;
    if (this.gonfle !== but) map.triggerRepaint();
    else this.avant = 0;
  }
}
