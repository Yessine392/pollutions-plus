// Champ continu calculé sur la carte graphique (WebGL2), à la manière des cartes de température de Windy :
// au lieu de 33 000 points, une nappe de couleur lisse, ombrée comme un relief, avec des lignes de niveau.
//
// 1. Passe hors écran (prerender) : chaque mesure dépose un noyau gaussien dans une texture flottante
//    (RGBA16F, demi-résolution) : R = Σ poids × valeur, G = Σ poids. Le noyau a un rayon au sol fixe
//    (`radiusKm`), jamais plus petit que quelques pixels quand on dézoome.
// 2. Passe à l'écran (render) : valeur = R / G (moyenne pondérée de Nadaraya-Watson), confiance = 1 − e^(−G)
//    (le champ s'efface là où il n'y a pas de mesure). Couleur lue dans une table par bandes reprise de
//    God's Eye View (src/lib/gev/fieldColor.ts), relief par le gradient de la valeur, lignes de niveau aux
//    limites de bandes, et un trait plus marqué sur la limite réglementaire.
//
// Le poids d'une mesure croît un peu avec sa valeur (1 + v) : un dépassement isolé n'est pas noyé par
// ses voisines saines. La valeur est bornée au haut de la table avant la moyenne : un record ne déborde
// pas sur tout un département.
import type { CustomLayerInterface, CustomRenderMethodInput, Map as MLMap } from "maplibre-gl";
import { compileProgram, mercX, mercY } from "./flowLayer.ts";
import { textureMasque, type MasqueFrance } from "./franceMask.ts";
import { colorTable, tableTop, type OpacityRule } from "./gev/fieldColor.ts";

const SPLAT_VS = `#version 300 es
precision highp float;
in vec3 a_point; // x, y Mercator, valeur
uniform mat4 u_matrix;
uniform vec2 u_radius; // rayon (3 σ) en unités de découpe
uniform float u_top;
out vec2 v_c;
out float v_v;
void main() {
  int k = gl_VertexID;
  vec2 c = vec2(k == 1 || k == 3 ? 1.0 : -1.0, k >= 2 ? 1.0 : -1.0);
  vec4 p = u_matrix * vec4(a_point.xy, 0.0, 1.0);
  p.xy += c * u_radius * p.w;
  gl_Position = p;
  v_c = c;
  v_v = min(a_point.z, u_top);
}`;
const SPLAT_FS = `#version 300 es
precision highp float;
in vec2 v_c;
in float v_v;
uniform float u_top;
out vec4 o;
void main() {
  float r2 = dot(v_c, v_c);
  if (r2 > 1.0) discard;
  // ramené à zéro au bord : coupé net à 3 σ, chaque noyau laissait un arc de cercle dans les lignes de niveau
  float w = (exp(-4.5 * r2) - 0.011109) / 0.988891 * (1.0 + v_v / u_top * 2.0);
  o = vec4(w * v_v, w, 0.0, 0.0);
}`;

const SHADE_VS = `#version 300 es
precision highp float;
out vec2 v_uv;
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  v_uv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}`;
const SHADE_FS = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_acc;
uniform sampler2D u_lut;
uniform vec2 u_texel;
uniform float u_top;
uniform float u_opacity;
uniform float u_conf;
uniform vec4 u_levels;   // lignes de niveau discrètes
uniform float u_limit;   // ligne marquée (limite réglementaire)
uniform sampler2D u_mask; // silhouette de la France
uniform vec4 u_maskPos;   // écran (0..1) → silhouette (0..1) : échelle puis décalage
uniform float u_clip;
out vec4 o;
float valueAt(vec2 uv) {
  vec4 a = texture(u_acc, uv);
  return a.g > 1e-4 ? a.r / a.g : 0.0;
}
float iso(float v, float level, float width) {
  float d = abs(v - level) / max(fwidth(v), 1e-5);
  return 1.0 - smoothstep(width * 0.5, width * 0.5 + 1.0, d);
}
void main() {
  vec4 a = texture(u_acc, v_uv);
  float conf = 1.0 - exp(-a.g * u_conf);
  // la nappe s'arrête net au contour du pays : aucune mesure ne vient d'au-delà
  vec2 m = v_uv * u_maskPos.xy + u_maskPos.zw;
  bool emprise = all(greaterThan(m, vec2(0.0))) && all(lessThan(m, vec2(1.0)));
  conf *= mix(1.0, emprise ? texture(u_mask, m).r : 1.0, u_clip);
  if (conf < 0.02) discard;
  // moyenne de quatre lectures décalées : gomme le grain des demi-flottants, visible en crénelage sur les lignes
  vec2 e = u_texel * 1.25;
  float v = 0.25 * (valueAt(v_uv + e) + valueAt(v_uv - e) + valueAt(v_uv + vec2(e.x, -e.y)) + valueAt(v_uv + vec2(-e.x, e.y)));
  vec4 c = texture(u_lut, vec2(clamp(v / u_top, 0.0, 1.0), 0.5));
  // relief : la valeur comme une altitude, éclairée du nord-ouest
  float vx = valueAt(v_uv + vec2(u_texel.x, 0.0)) - valueAt(v_uv - vec2(u_texel.x, 0.0));
  float vy = valueAt(v_uv + vec2(0.0, u_texel.y)) - valueAt(v_uv - vec2(0.0, u_texel.y));
  vec3 n = normalize(vec3(-vx * 9.0, -vy * 9.0, 1.0));
  float light = dot(n, normalize(vec3(-0.6, 0.6, 0.9)));
  vec3 rgb = c.rgb * (0.9 + 0.35 * (light - 0.55));
  // léger éclat sur les crêtes, comme un vernis
  rgb += vec3(0.06) * pow(max(light - 0.7, 0.0) / 0.3, 2.0);
  // lignes de niveau : fines et sombres aux limites de bandes, claire à la limite réglementaire
  float lines = 0.0;
  for (int i = 0; i < 4; i++) if (u_levels[i] > 0.0) lines = max(lines, iso(v, u_levels[i], 0.6));
  rgb = mix(rgb, rgb * 0.55, lines * 0.35);
  float lim = u_limit > 0.0 ? iso(v, u_limit, 1.3) : 0.0;
  rgb = mix(rgb, vec3(1.0, 0.95, 0.9), lim * 0.8);
  float alpha = clamp(max(c.a, lim * 0.85) * conf * u_opacity, 0.0, 1.0);
  o = vec4(rgb * alpha, alpha);
}`;

export type FieldScale = {
  /** couleurs des bandes (une de plus que de limites) */
  bands: [number, number, number][];
  limits: number[];
  /** valeur tracée d'un trait clair (ex. 1 = la limite) */
  limit?: number;
  opacity: OpacityRule;
};

export class FieldLayer implements CustomLayerInterface {
  readonly type = "custom" as const;
  readonly renderingMode = "2d" as const;
  private map: MLMap | null = null;
  private splat: WebGLProgram | null = null;
  private shade: WebGLProgram | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private vbo: WebGLBuffer | null = null;
  private emptyVao: WebGLVertexArrayObject | null = null;
  private fbo: WebGLFramebuffer | null = null;
  private acc: WebGLTexture | null = null;
  private lut: WebGLTexture | null = null;
  private masque: MasqueFrance | null = null;
  private masqueTex: WebGLTexture | null = null;
  private matrice: Float32Array | null = null;
  private decoupe = true;
  private size = [0, 0];
  private count = 0;
  private pending: Float32Array | null = null;
  private pendingScale: FieldScale | null = null;
  private scale: FieldScale | null = null;
  private visible = false;
  private state: "new" | "ok" | "failed" = "new";
  private drawn = false;
  // dernière accumulation : refaite seulement si la vue, les données ou la taille changent
  private lastKey = "";
  private version = 0;
  private su: Record<string, WebGLUniformLocation | null> = {};
  private hu: Record<string, WebGLUniformLocation | null> = {};

  /** `radiusKm` : rayon d'influence (σ) d'une mesure au sol ; `minPx` : jamais moins à l'écran. */
  readonly id: string;
  private radiusKm: number;
  private minPx: number;
  private onFail?: () => void;

  constructor(id: string, radiusKm = 5, minPx = 7, onFail?: () => void) {
    this.id = id;
    this.radiusKm = radiusKm;
    this.minPx = minPx;
    this.onFail = onFail;
  }

  get failed() {
    return this.state === "failed";
  }

  onAdd(map: MLMap) {
    this.map = map;
  }

  onRemove(_map: MLMap, gl: WebGL2RenderingContext) {
    for (const t of [this.acc, this.lut, this.masqueTex]) gl.deleteTexture(t);
    gl.deleteFramebuffer(this.fbo);
    gl.deleteBuffer(this.vbo);
    gl.deleteVertexArray(this.vao);
    gl.deleteVertexArray(this.emptyVao);
    gl.deleteProgram(this.splat);
    gl.deleteProgram(this.shade);
  }

  /** points : [lon, lat, valeur] ; valeur dans l'unité des limites de l'échelle. */
  setData(points: [number, number, number][], scale: FieldScale, radiusKm?: number) {
    const a = new Float32Array(points.length * 3);
    points.forEach(([lon, lat, v], i) => a.set([mercX(lon), mercY(lat), Math.max(0, v)], i * 3));
    this.pending = a;
    this.pendingScale = scale;
    if (radiusKm) this.radiusKm = radiusKm;
    this.map?.triggerRepaint();
  }

  /** Silhouette du pays ; `decoupe` faux : la nappe déborde (France non détachée, carte inclinée). */
  setMasque(m: MasqueFrance | null, decoupe: boolean) {
    this.masque = m;
    this.decoupe = decoupe;
    this.map?.triggerRepaint();
  }

  setVisible(on: boolean) {
    this.visible = on;
    this.map?.triggerRepaint();
  }

  private init(gl: WebGL2RenderingContext): boolean {
    if (!gl.getExtension("EXT_color_buffer_float")) return false;
    gl.getExtension("OES_texture_float_linear");
    this.splat = compileProgram(gl, SPLAT_VS, SPLAT_FS);
    this.shade = compileProgram(gl, SHADE_VS, SHADE_FS);
    if (!this.splat || !this.shade) return false;
    for (const n of ["u_matrix", "u_radius", "u_top"]) this.su[n] = gl.getUniformLocation(this.splat, n);
    for (const n of ["u_acc", "u_lut", "u_texel", "u_top", "u_opacity", "u_conf", "u_levels", "u_limit", "u_mask", "u_maskPos", "u_clip"]) this.hu[n] = gl.getUniformLocation(this.shade, n);
    this.vbo = gl.createBuffer();
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    const l = gl.getAttribLocation(this.splat, "a_point");
    gl.enableVertexAttribArray(l);
    gl.vertexAttribPointer(l, 3, gl.FLOAT, false, 12, 0);
    gl.vertexAttribDivisor(l, 1);
    this.emptyVao = gl.createVertexArray();
    gl.bindVertexArray(null);
    this.acc = gl.createTexture();
    this.lut = gl.createTexture();
    this.fbo = gl.createFramebuffer();
    return true;
  }

  private resize(gl: WebGL2RenderingContext): boolean {
    const w = Math.max(1, Math.ceil(gl.drawingBufferWidth / 2));
    const h = Math.max(1, Math.ceil(gl.drawingBufferHeight / 2));
    if (w === this.size[0] && h === this.size[1]) return true;
    this.size = [w, h];
    gl.bindTexture(gl.TEXTURE_2D, this.acc);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.acc, 0);
    return gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  }

  private ready(gl: WebGL2RenderingContext): boolean {
    if (this.state === "failed") return false;
    if (this.state === "new") {
      this.state = this.init(gl) ? "ok" : "failed";
      if (this.state === "failed") {
        this.onFail?.();
        return false;
      }
    }
    if (this.pending) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      gl.bufferData(gl.ARRAY_BUFFER, this.pending, gl.STATIC_DRAW);
      this.count = this.pending.length / 3;
      this.pending = null;
      this.version++;
    }
    if (this.pendingScale) {
      const s = this.pendingScale;
      this.scale = s;
      this.pendingScale = null;
      this.version++;
      const rgba = colorTable(s.bands, s.limits, s.opacity);
      gl.bindTexture(gl.TEXTURE_2D, this.lut);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, rgba.length / 4, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    if (!this.resize(gl)) {
      this.state = "failed";
      this.onFail?.();
      return false;
    }
    return !!this.scale && this.count > 0;
  }

  prerender(gl: WebGL2RenderingContext, args: CustomRenderMethodInput) {
    if (!this.visible || !this.map || !this.ready(gl)) {
      this.drawn = false;
      return;
    }
    const matrix = new Float32Array(args.defaultProjectionData.mainMatrix as ArrayLike<number>);
    // la carte se redessine aussi pour d'autres couches (halos, survol) : même vue, même accumulation
    const key = `${this.version}|${this.size[0]}x${this.size[1]}|${Array.prototype.join.call(matrix, ",")}`;
    if (this.drawn && key === this.lastKey) return;
    this.lastKey = key;
    this.matrice = matrix;
    const map = this.map;
    const z = map.getZoom();
    const lat = map.getCenter().lat;
    const mPerCssPx = (40075016.7 * Math.cos((lat * Math.PI) / 180)) / (512 * 2 ** z);
    const sigmaPx = Math.max(this.minPx, (this.radiusKm * 1000) / mPerCssPx);
    const cssW = gl.drawingBufferWidth / (window.devicePixelRatio || 1);
    const cssH = gl.drawingBufferHeight / (window.devicePixelRatio || 1);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, this.size[0], this.size[1]);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.STENCIL_TEST);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(this.splat);
    gl.bindVertexArray(this.vao);
    gl.uniformMatrix4fv(this.su.u_matrix, false, matrix);
    // 3 σ, en unités de découpe (2 = toute la largeur)
    gl.uniform2f(this.su.u_radius, (3 * sigmaPx * 2) / cssW, (3 * sigmaPx * 2) / cssH);
    gl.uniform1f(this.su.u_top, tableTop(this.scale!.limits));
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.count);
    gl.bindVertexArray(null);
    this.drawn = true;
  }

  render(gl: WebGL2RenderingContext) {
    if (!this.visible || !this.drawn || !this.scale) return;
    const s = this.scale;
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.STENCIL_TEST);
    gl.useProgram(this.shade);
    gl.bindVertexArray(this.emptyVao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.acc);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.lut);
    const u = (n: string) => this.hu[n];
    if (this.masque && !this.masqueTex) {
      gl.activeTexture(gl.TEXTURE2);
      this.masqueTex = textureMasque(gl, this.masque);
    }
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.masqueTex);
    gl.uniform1i(u("u_mask"), 2);
    gl.uniform4f(u("u_maskPos"), ...(this.masque && this.matrice ? positionMasque(this.matrice, this.masque.rect) : ([1, 1, 0, 0] as [number, number, number, number])));
    gl.uniform1f(u("u_clip"), this.decoupe && this.masqueTex && !this.map?.getPitch() && !this.map?.getBearing() ? 1 : 0);
    gl.uniform1i(u("u_acc"), 0);
    gl.uniform1i(u("u_lut"), 1);
    gl.uniform2f(u("u_texel"), 1 / this.size[0], 1 / this.size[1]);
    gl.uniform1f(u("u_top"), tableTop(s.limits));
    gl.uniform1f(u("u_opacity"), 1);
    gl.uniform1f(u("u_conf"), 2.2);
    const lv = [...s.limits.filter((x) => x !== s.limit), 0, 0, 0, 0].slice(0, 4);
    gl.uniform4f(u("u_levels"), lv[0], lv[1], lv[2], lv[3]);
    gl.uniform1f(u("u_limit"), s.limit ?? 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
  }
}

/**
 * Passage de l'écran (0..1, origine en bas à gauche) à la silhouette (0..1, origine au nord-ouest), pour une
 * carte à plat : la matrice n'y est qu'une échelle et un décalage. Fait ici en double précision plutôt que
 * dans le nuanceur, où les coordonnées Mercator manqueraient de chiffres de près.
 */
export function positionMasque(m: ArrayLike<number>, rect: [number, number, number, number]): [number, number, number, number] {
  const w = m[15];
  const vers = (axe: 0 | 1, lo: number, hi: number): [number, number] => {
    // u = ((échelle × x + décalage) / w + 1) / 2, inversé, puis ramené au rectangle
    const k = (axe ? m[5] : m[0]) / w / 2;
    const c = (axe ? m[13] : m[12]) / w / 2 + 0.5;
    return [1 / k / (hi - lo), (-c / k - lo) / (hi - lo)];
  };
  const [sx, dx] = vers(0, rect[0], rect[2]);
  const [sy, dy] = vers(1, rect[1], rect[3]);
  return [sx, sy, dx, dy];
}
