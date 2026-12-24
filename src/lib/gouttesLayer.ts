// Les gouttes d'eau du robinet, dessinées en direct sur la carte graphique (WebGL2) : une calotte d'eau
// teintée par goutte, éclairée du nord-ouest comme le relief, avec son reflet, la lumière concentrée du
// côté opposé et son ombre colorée. Nettes à tout zoom ; en approchant, les petites gouttes par maille
// s'effacent et chaque commune reçoit la sienne, à sa place exacte (disposition : gouttes.ts).
import type { CustomLayerInterface, CustomRenderMethodInput, Map as MLMap } from "maplibre-gl";
import { compileProgram, mercX, mercY } from "./flowLayer.ts";
import { teinte, type Encre, type Goutte } from "./gouttes.ts";

/** Passage de la vue du pays (mailles) à celle des communes, en niveaux de zoom */
export const ZOOM_COMMUNES: [number, number] = [7.4, 8.6];
export const ZOOM_PLEIN = 9; // au-delà, les gouttes ne grossissent presque plus
export const GROSSIT = 1.18; // par niveau de zoom au-delà
const CROIT_MS = 700;

const VS = `#version 300 es
precision highp float;
layout(location=0) in vec4 a_place; // loin.xy, près.xy
layout(location=1) in vec2 a_rayon; // loin, près
layout(location=2) in vec4 a_teinte; // rgb, force de la teinte
layout(location=3) in float a_graine;
uniform mat4 u_matrix;
uniform vec2 u_ecran;   // taille de l'écran, en pixels CSS
uniform vec3 u_echelle; // pixels par unité (loin, près), part de la vue rapprochée
uniform float u_croit;
uniform float u_recul; // distance de l'œil au centre de la carte
out vec2 v_p;
flat out vec4 v_teinte;
flat out vec3 v_forme; // rayon en pixels, déphasages du contour
const float BORD = 1.5;
void main() {
  float g = clamp(u_croit * 1.6 - a_graine * 0.6, 0.0, 1.0);
  float r = mix(a_rayon.x * u_echelle.x, a_rayon.y * u_echelle.y, u_echelle.z) * (1.0 - pow(1.0 - g, 3.0));
  v_p = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0) * BORD;
  v_teinte = a_teinte;
  v_forme = vec3(r, a_graine * 6.2832, a_graine * 41.0);
  if (r < 0.35) { gl_Position = vec4(2.0, 2.0, 0.0, 1.0); return; }
  gl_Position = u_matrix * vec4(mix(a_place.xy, a_place.zw, u_echelle.z), 0.0, 1.0);
  r *= min(1.6, u_recul / gl_Position.w); // carte inclinée : plus petites au loin
  v_forme.x = r;
  gl_Position.xy += v_p * r * 2.0 / u_ecran * gl_Position.w;
}`;

const FS = `#version 300 es
precision highp float;
in vec2 v_p;
flat in vec4 v_teinte;
flat in vec3 v_forme;
uniform float u_ombre; // 1 : passe des ombres, 0 : passe des gouttes
uniform float u_sombre;
out vec4 o;
void main() {
  float r = v_forme.x;
  if (u_ombre > 0.5) {
    // ombre portée vers le sud-est, teintée par la lumière qui traverse l'eau
    float d = length(v_p - vec2(0.24, -0.22));
    float a = (1.0 - smoothstep(0.62, 1.18, d)) * mix(0.34, 0.6, u_sombre);
    o = vec4(v_teinte.rgb * mix(0.42, 0.05, u_sombre) * a, a);
    return;
  }
  float t = atan(v_p.y, v_p.x);
  float d = length(v_p) / (1.0 + 0.028 * cos(2.0 * t + v_forme.y) + 0.02 * cos(3.0 * t + v_forme.z));
  float px = 1.0 / r;
  float corps = clamp((1.0 - d) / (px * 0.75) + 0.5, 0.0, 1.0);
  if (corps <= 0.0) discard;
  float e = min(d, 1.0);
  vec2 dir = v_p / max(length(v_p), 1e-4);
  vec3 n = vec3(dir * sin(e * 1.35), cos(e * 1.35));
  // la lumière entre au nord-ouest et se concentre de l'autre côté
  float foyer = smoothstep(0.15, 1.0, dot(n, normalize(vec3(0.62, -0.52, 0.62))));
  float entree = smoothstep(0.35, 1.0, dot(n, normalize(vec3(-0.66, 0.56, 0.30))));
  vec3 c = v_teinte.rgb;
  c = c * (0.90 - 0.24 * entree) + (c * 0.16 + 0.07) * foyer;
  float bord = smoothstep(0.70, 1.0, e);
  c = mix(c, c * 0.72, bord * (0.35 + 0.45 * entree));
  c = mix(c, vec3(1.0), 0.10 * bord * foyer);
  // reflet du soleil, puis celui du ciel, plus large et plus pâle
  float net = smoothstep(2.5, 6.0, r);
  float s = max(0.085, 0.7 * px);
  float reflet = 1.0 - smoothstep(s * 0.6, s * 1.35, length((v_p - vec2(-0.40, 0.38)) * mat2(0.80, 0.60, -0.42, 0.56)));
  float ciel = (1.0 - smoothstep(0.12, 0.52, length((v_p - vec2(-0.30, 0.34)) * vec2(1.0, 1.25)))) * 0.20;
  c = mix(c, vec3(1.0), clamp(reflet * net * 0.95 + ciel, 0.0, 1.0));
  // l'eau claire laisse voir le papier ; l'eau chargée est presque opaque
  float a = mix(0.74, 0.97, v_teinte.a) * mix(0.90, 1.0, bord);
  a = max(a, reflet * net) * corps;
  o = vec4(c * a, a);
}`;

const FLOTTANTS = 11;

export class GouttesLayer implements CustomLayerInterface {
  readonly type = "custom" as const;
  readonly renderingMode = "2d" as const;
  readonly id: string;
  visible = false;
  drawn = false;
  state: "new" | "ok" | "failed" = "new";
  private map: MLMap | null = null;
  private prog: WebGLProgram | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private vbo: WebGLBuffer | null = null;
  private loc: Record<string, WebGLUniformLocation | null> = {};
  private gouttes: Goutte[] = [];
  private attente: Float32Array | null = null;
  private bornes: [number, number] = [0, 0]; // fin des mailles, fin des communes sans dépassement
  private debut = 0;
  private readonly encre: Encre;
  private readonly sombre: boolean;
  private readonly onFail?: () => void;

  constructor(id: string, encre: Encre, sombre: boolean, onFail?: () => void) {
    this.id = id;
    this.encre = encre;
    this.sombre = sombre;
    this.onFail = onFail;
  }
  get count() {
    return this.gouttes.length;
  }
  onAdd(map: MLMap) {
    this.map = map;
  }
  onRemove(_map: MLMap, gl: WebGL2RenderingContext) {
    gl.deleteBuffer(this.vbo);
    gl.deleteVertexArray(this.vao);
    gl.deleteProgram(this.prog);
  }
  setVisible(v: boolean) {
    if (v === this.visible) return;
    this.visible = v;
    this.drawn = false;
    this.map?.triggerRepaint();
  }
  setGouttes(g: Goutte[]) {
    this.gouttes = g;
    const maille = g.findIndex((x) => x.sorte !== "maille");
    const forte = g.findIndex((x) => x.sorte === "depasse");
    this.bornes = [maille < 0 ? g.length : maille, forte < 0 ? g.length : forte];
    const d = new Float32Array(g.length * FLOTTANTS);
    g.forEach((x, i) => {
      const [r, v, b] = teinte(x.k, x.ratio, this.encre);
      d.set([...x.loin, ...x.pres, x.rLoin, x.rPres, r / 255, v / 255, b / 255, Math.min(1, x.ratio * 1.3), (i * 0.618034) % 1], i * FLOTTANTS);
    });
    this.attente = d;
    this.debut = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : performance.now();
    this.map?.triggerRepaint();
  }

  /** Pixels par unité Mercator pour les deux vues, et part de la vue rapprochée. */
  private echelle(z: number): [number, number, number] {
    const t = Math.max(0, Math.min(1, (z - ZOOM_COMMUNES[0]) / (ZOOM_COMMUNES[1] - ZOOM_COMMUNES[0])));
    const pres = 512 * 2 ** Math.min(z, ZOOM_PLEIN) * GROSSIT ** Math.max(0, z - ZOOM_PLEIN);
    return [512 * 2 ** z, pres, t * t * (3 - 2 * t)];
  }

  /** Centre (lon, lat) des gouttes dessinées à ce zoom, pour les viser au clavier. */
  centres(): [number, number][] {
    if (!this.map || !this.visible) return [];
    const [loin, pres, t] = this.echelle(this.map.getZoom());
    return this.gouttes
      .filter((g) => g.rLoin * loin * (1 - t) + g.rPres * pres * t >= 1)
      .map((g) => [g.loin[0] + (g.pres[0] - g.loin[0]) * t, g.loin[1] + (g.pres[1] - g.loin[1]) * t])
      .map(([x, y]) => [x * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI]);
  }

  /** La goutte sous un point (Mercator, 0 à 1), celle du dessus d'abord ; `marge` en pixels. */
  toucher(x: number, y: number, marge = 2): Goutte | null {
    if (!this.map || !this.visible) return null;
    const [loin, pres, t] = this.echelle(this.map.getZoom());
    let proche: Goutte | null = null;
    let reste = marge;
    for (let i = this.gouttes.length - 1; i >= 0; i--) {
      const g = this.gouttes[i];
      const r = g.rLoin * loin * (1 - t) + g.rPres * pres * t;
      if (r < 0.35) continue;
      const d = Math.hypot(g.loin[0] + (g.pres[0] - g.loin[0]) * t - x, g.loin[1] + (g.pres[1] - g.loin[1]) * t - y) * loin - r;
      if (d <= 0) return g;
      if (d < reste) [proche, reste] = [g, d];
    }
    return proche;
  }

  private init(gl: WebGL2RenderingContext) {
    this.prog = compileProgram(gl, VS, FS);
    if (!this.prog) return false;
    for (const u of ["u_matrix", "u_ecran", "u_echelle", "u_croit", "u_recul", "u_ombre", "u_sombre"]) this.loc[u] = gl.getUniformLocation(this.prog, u);
    this.vao = gl.createVertexArray();
    this.vbo = gl.createBuffer();
    return true;
  }
  /** Fait pointer les attributs sur la goutte `de` : WebGL2 n'a pas de décalage d'instance. */
  private pointer(gl: WebGL2RenderingContext, de: number) {
    const o = FLOTTANTS * 4;
    [4, 2, 4, 1].reduce((pos, n, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, o, de * o + pos);
      gl.vertexAttribDivisor(i, 1);
      return pos + n * 4;
    }, 0);
  }

  render(gl: WebGL2RenderingContext, args: CustomRenderMethodInput) {
    const { map, gouttes } = this;
    if (!this.visible || !map || !gouttes.length || this.state === "failed") return;
    if (this.state === "new") {
      this.state = this.init(gl) ? "ok" : "failed";
      if (this.state === "failed") {
        this.onFail?.();
        return;
      }
    }
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    if (this.attente) {
      gl.bufferData(gl.ARRAY_BUFFER, this.attente, gl.STATIC_DRAW);
      this.attente = null;
    }
    const e = this.echelle(map.getZoom());
    const croit = this.debut ? Math.min(1, (performance.now() - this.debut) / CROIT_MS) : 1;
    const { clientWidth: w, clientHeight: h } = map.getCanvas();
    gl.useProgram(this.prog);
    const m = args.defaultProjectionData.mainMatrix as ArrayLike<number>;
    const c = map.getCenter();
    gl.uniformMatrix4fv(this.loc.u_matrix, false, new Float32Array(m));
    gl.uniform1f(this.loc.u_recul, m[3] * mercX(c.lng) + m[7] * mercY(c.lat) + m[15]);
    gl.uniform2f(this.loc.u_ecran, w, h);
    gl.uniform3f(this.loc.u_echelle, ...e);
    gl.uniform1f(this.loc.u_croit, croit);
    gl.uniform1f(this.loc.u_sombre, this.sombre ? 1 : 0);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.STENCIL_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const [a, b] = this.bornes;
    const lots = [[0, a, e[2] < 1], [a, b, e[2] > 0], [b, gouttes.length, true]] as const;
    // chaque lot : les ombres d'abord, sinon elles saliraient les gouttes voisines
    for (const [de, fin, on] of lots) {
      if (!on || fin <= de) continue;
      this.pointer(gl, de);
      for (const ombre of [1, 0]) {
        gl.uniform1f(this.loc.u_ombre, ombre);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, fin - de);
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.bindVertexArray(null);
    this.drawn = true;
    if (croit < 1) map.triggerRepaint();
  }
}
