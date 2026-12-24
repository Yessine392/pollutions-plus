// L'azote qui retombe sur les bois, dessiné en direct sur la carte graphique (WebGL2) : le pays en écorce, des
// lichens dont la surface suit la dose, et sur chacun un disque par kilogramme. En approchant, un lichen se partage
// en plusieurs plus petits à l'échelle de la carte : il garde sa taille à l'écran et ne disparaît jamais.
import type { CustomLayerInterface, CustomRenderMethodInput, Map as MLMap } from "maplibre-gl";
import { type Lichen, type Lichens, aDessiner, classe, disques, dose, largeur, niveauPour, placeDisque, rayon, teinteClasse, teinteDisque } from "./azote.ts";
import { compileProgram, mercX, mercY } from "./flowLayer.ts";
import { type MasqueFrance, textureMasque } from "./franceMask.ts";
import { COLS, COTE, MARGE, TAILLES, ligneTaille, planche } from "./thalle.ts";

const POUSSE_MS = 1700;
const APLATIT_MS = 600;
const LOBE = 0.08; // largeur d'un lobe, en largeurs de case
const DISQUE = 0.049; // rayon d'un disque, en largeurs de case

const COMMUN = `#version 300 es
precision highp float;
uniform mat4 u_matrix;
uniform float u_pousse;
uniform float u_relief;   // 1 : en volume, 0 : à plat
uniform float u_sombre;
uniform float u_opacite;
`;
const POUSSE = `
float pousse(float g) { float t = clamp(u_pousse * 1.7 - g * 0.7, 0.0, 1.0); return 1.0 - pow(1.0 - t, 3.0); }`;

const VS_ECORCE = `${COMMUN}
uniform vec4 u_pays;
out vec2 v_pays;
out vec2 v_sol;
void main() {
  v_pays = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  v_sol = mix(u_pays.xy, u_pays.zw, v_pays) - u_pays.xy;
  gl_Position = u_matrix * vec4(v_sol + u_pays.xy, 0.0, 1.0);
}`;
const FS_ECORCE = `${COMMUN}
in vec2 v_pays;
in vec2 v_sol;
uniform sampler2D u_masque;
uniform float u_grain;    // plaques d'écorce par unité Mercator, au palier de zoom
uniform float u_entre;    // avancée vers le palier suivant
uniform float u_couvre;   // l'écorce s'efface de près
out vec4 o;
vec2 h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float bruit(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h2(i).x, h2(i + vec2(1, 0)).x, f.x), mix(h2(i + vec2(0, 1)).x, h2(i + vec2(1, 1)).x, f.x), f.y); }
// plaques allongées séparées de sillons
float ecorce(vec2 p) {
  p.x += 0.45 * (bruit(p * vec2(0.9, 0.5)) - 0.5) + 0.12 * (bruit(p * vec2(4.0, 3.0)) - 0.5);
  vec2 q = vec2(p.x, p.y * 0.32), c = floor(q);
  float a = 9.0, b = 9.0, t = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = c + vec2(i, j), h = h2(g);
    float d = length(g + 0.08 + 0.84 * h - q);
    if (d < a) { b = a; a = d; t = h.x; } else b = min(b, d);
  }
  return sqrt(clamp((b - a) / 0.4, 0.0, 1.0)) * mix(0.72, 1.05, t) + 0.10 * (bruit(p * vec2(9.0, 1.2)) - 0.5);
}
float fond(vec2 p) { return mix(ecorce(p * u_grain), ecorce(p * u_grain * 2.0), smoothstep(0.35, 0.65, u_entre)); }
void main() {
  float d = texture(u_masque, v_pays).r - 0.5;
  float a = clamp(d / max(fwidth(d), 0.02) + 0.5, 0.0, 1.0) * u_couvre * u_relief;
  float ombre = u_couvre * u_relief * smoothstep(0.1, 0.9, textureLod(u_masque, v_pays - vec2(0.0018, 0.0026), 2.5).r) * mix(0.3, 0.5, u_sombre);
  if (a + ombre <= 0.004) discard;
  vec2 e = vec2(0.09 / u_grain, 0.0);
  float h = fond(v_sol);
  float pente = (fond(v_sol + e) - fond(v_sol - e)) * 0.55 + (fond(v_sol + e.yx) - fond(v_sol - e.yx)) * 0.4;
  vec3 creux = mix(vec3(0.23, 0.19, 0.165), vec3(0.075, 0.07, 0.075), u_sombre);
  vec3 dos = mix(vec3(0.60, 0.555, 0.49), vec3(0.265, 0.245, 0.235), u_sombre);
  vec3 c = mix(creux, dos, clamp(h, 0.0, 1.1)) * clamp(1.0 + pente, 0.72, 1.25);
  o = vec4(c * a, a + ombre * (1.0 - a));
}`;

const VS_LICHEN = `${COMMUN}
layout(location=0) in vec4 a_lieu;   // centre et rayon (Mercator), tour
layout(location=1) in vec4 a_teinte; // couleur, délai
layout(location=2) in vec2 a_case;   // vignette dans la planche
out vec2 v_p;
flat out vec3 v_teinte;
flat out vec2 v_tour;
flat out vec2 v_case;
${POUSSE}
void main() {
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  v_p = c * 1.24;
  v_teinte = a_teinte.rgb;
  v_tour = vec2(cos(a_lieu.w), sin(a_lieu.w));
  v_case = a_case;
  gl_Position = u_matrix * vec4(a_lieu.xy + v_p * a_lieu.z * pousse(a_teinte.w), 0.0, 1.0);
}`;
const FS_LICHEN = `${COMMUN}
in vec2 v_p;
flat in vec3 v_teinte;
flat in vec2 v_tour;
flat in vec2 v_case;
uniform sampler2D u_planche;
out vec4 o;
vec4 lire(vec2 p) {
  vec2 q = vec2(p.x * v_tour.x + p.y * v_tour.y, p.y * v_tour.x - p.x * v_tour.y) / ${MARGE.toFixed(2)};
  vec2 uv = (v_case + clamp(q, -0.985, 0.985) * 0.5 + 0.5) / vec2(${COLS}.0, ${TAILLES.length}.0);
  return texture(u_planche, uv);
}
void main() {
  float r = length(v_p);
  float px = fwidth(r);
  float plat = clamp((1.0 - r) / px + 0.5, 0.0, 1.0);
  vec4 t = lire(v_p);
  float ombre = lire(v_p - vec2(0.07, 0.09)).a * mix(0.42, 0.6, u_sombre) * u_relief;
  float a = mix(plat, t.a, u_relief);
  if (a + ombre <= 0.004) discard;
  // la pente tourne avec la rosette, la lumière reste en haut à gauche
  vec2 n = t.rg / max(t.a, 0.01) * 2.0 - 1.0;
  n = vec2(n.x * v_tour.x - n.y * v_tour.y, n.x * v_tour.y + n.y * v_tour.x);
  float jour = 1.0 - 0.62 * n.x - 0.72 * n.y;
  float s = t.b / max(t.a, 0.01);
  vec3 c = v_teinte * (0.42 + 0.62 * s) * clamp(jour, 0.45, 1.5);
  c = mix(c, vec3(0.93, 0.92, 0.80) * clamp(jour, 0.6, 1.1), smoothstep(0.78, 1.05, r) * 0.24 * s);
  c = mix(v_teinte, c, u_relief);
  a *= u_opacite;
  ombre *= u_opacite;
  o = vec4(clamp(c, 0.0, 1.0) * a, a + ombre * (1.0 - a));
}`;

const VS_DISQUE = `${COMMUN}
layout(location=0) in vec4 a_lieu;   // centre du lichen et du disque depuis ce centre (Mercator)
layout(location=1) in vec3 a_quoi;   // rayon (Mercator), 1 : oxydes d'azote, délai
layout(location=2) in vec3 a_bord;   // couleur du rebord
out vec2 v_p;
flat out float v_no;
flat out vec3 v_bord;
${POUSSE}
void main() {
  v_p = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0) * 1.35;
  v_no = a_quoi.y;
  v_bord = a_bord;
  float g = pousse(a_quoi.z);
  gl_Position = u_matrix * vec4(a_lieu.xy + (a_lieu.zw + v_p * a_quoi.x * g) * g, 0.0, 1.0);
}`;
const FS_DISQUE = `${COMMUN}
in vec2 v_p;
flat in float v_no;
flat in vec3 v_bord;
uniform vec3 u_nh;
uniform vec3 u_no;
uniform float u_net;      // les disques se fondent quand ils font moins d'un pixel
out vec4 o;
void main() {
  float r = length(v_p), px = fwidth(r);
  float a = clamp((1.0 - r) / px + 0.5, 0.0, 1.0);
  float ombre = smoothstep(1.3, 0.75, length(v_p - vec2(0.16, 0.2))) * 0.45 * u_relief;
  vec3 fond = v_no > 0.5 ? u_no : u_nh;
  vec3 bord = v_no > 0.5 ? mix(u_no, vec3(0.62, 0.70, 0.78), 0.45) : mix(v_bord, vec3(1.0), 0.18);
  float cuvette = smoothstep(0.80, 0.66, r);
  vec2 d = v_p / max(r, 0.001);
  float jour = dot(d, normalize(vec2(-0.6, -0.75)));
  // rebord éclairé en haut à gauche, creux éclairé à l'opposé
  vec3 c = mix(bord * (0.86 + 0.32 * jour), fond * (1.0 - 0.45 * jour * r) + 0.16 * smoothstep(0.42, 0.1, length(v_p - vec2(0.24, 0.3))), cuvette);
  c = mix(mix(bord, fond, cuvette), c, u_relief);
  a *= u_net * u_opacite;
  ombre *= u_net * u_opacite;
  if (a + ombre <= 0.004) discard;
  o = vec4(clamp(c, 0.0, 1.0) * a, a + ombre * (1.0 - a));
}`;

const UNIFORMES = ["u_matrix", "u_pousse", "u_relief", "u_sombre", "u_opacite", "u_pays", "u_masque", "u_grain", "u_entre", "u_couvre", "u_planche", "u_nh", "u_no", "u_net"] as const;
type Passe = { prog: WebGLProgram; loc: Partial<Record<(typeof UNIFORMES)[number], WebGLUniformLocation | null>>; vao: WebGLVertexArrayObject | null; vbo: WebGLBuffer | null; n: number };
type Pose = { l: Lichen; x: number; y: number; r: number };

export class LichenLayer implements CustomLayerInterface {
  readonly type = "custom" as const;
  readonly renderingMode = "2d" as const;
  readonly id: string;
  visible = false;
  drawn = false;
  plat = false;
  niveau = -1;
  pousse = 0;
  private map: MLMap | null = null;
  private etat: "new" | "ok" | "failed" = "new";
  private passes: Passe[] = []; // écorce, lichens, disques
  private tex: WebGLTexture | null = null;
  private planche: WebGLTexture | null = null;
  private masque: MasqueFrance | null = null;
  private masqueSale = false;
  private lichens: Lichens | null = null;
  private zone: [number, number, number, number] | null = null;
  private poses: Pose[] = [];
  private sale = false;
  private relief = 1;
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
    for (const p of this.passes) {
      gl.deleteProgram(p.prog);
      gl.deleteVertexArray(p.vao);
      gl.deleteBuffer(p.vbo);
    }
    this.passes = [];
    gl.deleteTexture(this.tex);
    gl.deleteTexture(this.planche);
  }
  setVisible(v: boolean) {
    if (v === this.visible) return;
    this.visible = v;
    this.drawn = false;
    this.pousse = 0;
    this.relief = this.plat ? 0 : 1;
    this.avant = 0;
    this.sale = true; // la palette a pu changer entre-temps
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
  setLichens(l: Lichens) {
    if (l === this.lichens) return;
    this.lichens = l;
    this.sale = true;
    this.map?.triggerRepaint();
  }

  /** Le lichen sous un point de l'écran, avec un peu de marge pour le doigt. */
  sous(x: number, y: number): Lichen | null {
    const { map } = this;
    if (!this.visible || !this.drawn || !map) return null;
    const { lng, lat } = map.unproject([x, y]);
    const [mx, my] = [mercX(lng), mercY(lat)];
    const marge = 3 / (512 * 2 ** map.getZoom());
    let mieux: Pose | null = null;
    let min = Infinity;
    for (const p of this.poses) {
      const d = Math.hypot(p.x - mx, p.y - my);
      if (d < p.r + marge && d < min) {
        min = d;
        mieux = p;
      }
    }
    return mieux?.l ?? null;
  }
  /** Centres (lon, lat) des lichens dessinés, pour la carte au clavier. */
  centres(): [number, number][] {
    if (!this.visible || !this.drawn) return [];
    return this.poses.map((p) => [p.x * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - 2 * p.y))) * 180) / Math.PI]);
  }

  private init(gl: WebGL2RenderingContext): boolean {
    const champs = [[], [4, 4, 2], [4, 3, 3]];
    for (const [k, [vs, fs]] of [[VS_ECORCE, FS_ECORCE], [VS_LICHEN, FS_LICHEN], [VS_DISQUE, FS_DISQUE]].entries()) {
      const prog = compileProgram(gl, vs, fs);
      if (!prog) return false;
      const loc: Passe["loc"] = {};
      for (const n of UNIFORMES) loc[n] = gl.getUniformLocation(prog, n);
      const vao = gl.createVertexArray();
      const vbo = gl.createBuffer();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      const pas = champs[k].reduce((a, b) => a + b, 0) * 4;
      let de = 0;
      champs[k].forEach((n, i) => {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, n, gl.FLOAT, false, pas, de);
        gl.vertexAttribDivisor(i, 1);
        de += n * 4;
      });
      this.passes.push({ prog, loc, vao, vbo, n: 0 });
    }
    gl.bindVertexArray(null);
    const { data, w, h } = planche(COTE);
    this.planche = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.planche);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    // pente et éclat sont comptés à proportion de la silhouette, pour que les réductions ne bavent pas
    for (let i = 0; i < data.length; i += 4) if (!data[i + 3]) data[i] = data[i + 1] = data[i + 2] = 0;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, 5); // au-delà, les vignettes voisines se mêleraient
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return true;
  }

  /** Choisit la finesse pour ce zoom ; recharge si la vue sort de la zone préparée. */
  private ajuster(map: MLMap) {
    const niveau = niveauPour(map.getZoom());
    const b = map.getBounds();
    const v = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()] as const;
    const e = this.zone;
    if (niveau === this.niveau && e && v[0] >= e[0] && v[1] >= e[1] && v[2] <= e[2] && v[3] <= e[3]) return;
    const [mx, my] = [(v[2] - v[0]) * 0.3 + 0.1, (v[3] - v[1]) * 0.3 + 0.1];
    this.niveau = niveau;
    this.zone = [v[0] - mx, v[1] - my, v[2] + mx, v[3] + my];
    this.sale = true;
  }

  private charger(gl: WebGL2RenderingContext) {
    const cote = largeur(this.niveau) / 10 / 360; // une case, en Mercator
    const clair = !this.sombre;
    const teintes = [0, 1, 2].map((c) => teinteClasse(c, clair));
    const fr = (v: number) => v - Math.floor(v);
    const R: number[] = [];
    const D: number[] = [];
    this.poses = aDessiner(this.lichens!, this.niveau, this.zone!).map(({ l, lon, lat }) => {
      // un léger désordre, toujours le même en un lieu donné
      const g = fr(Math.sin(lon * 91.7 + lat * 47.3) * 4375.85);
      const g2 = fr(g * 57.31);
      const x = mercX(lon) + (g - 0.5) * 0.13 * cote;
      const y = mercY(lat) + (g2 - 0.5) * 0.13 * cote;
      const r = rayon(dose(l)) * cote;
      const t = teintes[classe(dose(l))];
      const delai = Math.max(0, Math.min(1, 0.75 * fr((lon + 5.5) / 16) + 0.25 * g2));
      R.push(x, y, r, g * 6.283, ...t, delai, Math.floor(g2 * COLS) % COLS, ligneTaille(r / cote / LOBE));
      const { n, no } = disques(l);
      for (let k = 0; k < n; k++) {
        const [dx, dy] = placeDisque(k, n, g2 * 6.283);
        D.push(x, y, dx * r, dy * r, DISQUE * cote, k < no ? 1 : 0, delai, ...t);
      }
      return { l, x, y, r };
    });
    for (const [k, v, par] of [[1, R, 10], [2, D, 10]] as const) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.passes[k].vbo);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.DYNAMIC_DRAW);
      this.passes[k].n = v.length / par;
    }
    this.sale = false;
  }

  render(gl: WebGL2RenderingContext, args: CustomRenderMethodInput) {
    const { map } = this;
    if (!this.visible || !map || !this.lichens || !this.masque || this.etat === "failed") return;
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
    this.ajuster(map);
    if (this.sale) this.charger(gl);

    const t = performance.now();
    const dt = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 1e6 : this.avant ? Math.min(64, t - this.avant) : 0;
    this.avant = t;
    this.pousse = Math.min(1, this.pousse + dt / POUSSE_MS);
    const but = this.plat ? 0 : 1;
    this.relief = but > this.relief ? Math.min(but, this.relief + dt / APLATIT_MS) : Math.max(but, this.relief - dt / APLATIT_MS);

    const z = map.getZoom();
    const pres = (de: number, a: number) => Math.max(0, Math.min(1, (z - de) / (a - de)));
    const rang = z - 5.1; // une plaque d'écorce : une vingtaine de pixels, doublée puis partagée
    const cotePx = (largeur(this.niveau) / 10 / 360) * 512 * 2 ** z;
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.STENCIL_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.activeTexture(gl.TEXTURE0);
    this.passes.forEach(({ prog, loc, vao, n }, k) => {
      if (k ? !n : z > 10.4 || !this.relief) return;
      gl.useProgram(prog);
      gl.bindVertexArray(vao);
      gl.bindTexture(gl.TEXTURE_2D, k ? this.planche : this.tex);
      gl.uniform1i(k ? loc.u_planche! : loc.u_masque!, 0);
      gl.uniformMatrix4fv(loc.u_matrix!, false, new Float32Array(args.defaultProjectionData.mainMatrix as ArrayLike<number>));
      gl.uniform1f(loc.u_pousse!, this.pousse);
      gl.uniform1f(loc.u_relief!, this.relief);
      gl.uniform1f(loc.u_sombre!, this.sombre ? 1 : 0);
      // de près, l'écorce puis les lichens s'effacent pour laisser lire les rues et les noms
      gl.uniform1f(loc.u_opacite!, 1 - 0.3 * pres(9.5, 11.5));
      gl.uniform4f(loc.u_pays!, ...this.masque!.rect);
      gl.uniform1f(loc.u_grain!, (512 / 20) * 2 ** (Math.floor(rang) + 5.1));
      gl.uniform1f(loc.u_entre!, rang - Math.floor(rang));
      gl.uniform1f(loc.u_couvre!, 1 - pres(8.2, 10.4));
      gl.uniform3f(loc.u_nh!, ...teinteDisque("nh", !this.sombre));
      gl.uniform3f(loc.u_no!, ...teinteDisque("no", !this.sombre));
      gl.uniform1f(loc.u_net!, Math.max(0.5, Math.min(1, DISQUE * cotePx - 0.4)));
      if (k) gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
      else gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    });
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    this.drawn = true;
    if (this.pousse < 1 || this.relief !== but) map.triggerRepaint();
    else this.avant = 0;
  }
}
