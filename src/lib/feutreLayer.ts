// Le tapis de la carte « Poids » : un feutre vert tendu sur le pays, dessiné en direct (WebGL2). Son quadrillage
// s'enfonce sous les poids (creuser, usines.ts), et il s'efface de près pour laisser lire le fond de carte.
import type { CustomLayerInterface, CustomRenderMethodInput, Map as MLMap } from "maplibre-gl";
import { compileProgram } from "./flowLayer.ts";
import { type MasqueFrance, textureMasque } from "./franceMask.ts";
import { type Creux, PROFONDEUR, croissancePoids } from "./usines.ts";
import { lisse } from "./volumes.ts";

const N = 160; // côtés du maillage
const DUREE = 1100;

const VS = `#version 300 es
precision highp float;
uniform mat4 u_matrix;
uniform vec2 u_ecran;
uniform vec4 u_rect;
uniform highp sampler2D u_creux;
uniform float u_prof;   // pixels du plus grand creux
uniform float u_bas;    // décalage des passes d'ombre et de tranche, en pixels
out vec2 v_t;
void main() {
  v_t = vec2(gl_VertexID % ${N + 1}, gl_VertexID / ${N + 1}) / float(${N});
  gl_Position = u_matrix * vec4(mix(u_rect.xy, u_rect.zw, v_t), 0.0, 1.0);
  gl_Position.y -= (texture(u_creux, v_t).r * u_prof + u_bas) * 2.0 / u_ecran.y * gl_Position.w;
}`;
const FS = `#version 300 es
precision highp float;
in vec2 v_t;
uniform vec4 u_rect;
uniform highp sampler2D u_creux;
uniform sampler2D u_masque;
uniform float u_passe;
uniform float u_opacite;
uniform float u_sombre;
uniform float u_pente;  // relief de l'ombrage
uniform float u_maille; // côté d'un carreau, en Mercator
out vec4 o;
void main() {
  if (u_passe < 0.5) {
    float s = smoothstep(0.1, 0.9, textureLod(u_masque, v_t, 3.0).r);
    o = vec4(0.0, 0.0, 0.0, s * mix(0.26, 0.5, u_sombre) * u_opacite);
    return;
  }
  float d = texture(u_masque, v_t).r - 0.5;
  float a = clamp(d / max(fwidth(d), 0.02) + 0.5, 0.0, 1.0) * u_opacite;
  if (a <= 0.002) discard;
  vec3 feutre = mix(vec3(0.114, 0.333, 0.275), vec3(0.055, 0.180, 0.160), u_sombre);
  if (u_passe < 1.5) { o = vec4(feutre * 0.45 * a, a); return; }
  const float E = 1.0 / 64.0;
  vec2 g = vec2(texture(u_creux, v_t + vec2(E, 0.0)).r - texture(u_creux, v_t - vec2(E, 0.0)).r,
                texture(u_creux, v_t + vec2(0.0, E)).r - texture(u_creux, v_t - vec2(0.0, E)).r) * u_pente;
  // le jour vient du nord-ouest : le bord sud-est d'un creux le reçoit de face
  float jour = clamp(1.0 - dot(g, normalize(vec2(0.62, 0.78))) * 1.0, 0.45, 1.5);
  vec2 q = v_t * (u_rect.zw - u_rect.xy) / u_maille;
  vec2 l = abs(fract(q - 0.5) - 0.5) / fwidth(q);
  float ligne = clamp(1.1 - min(l.x, l.y), 0.0, 1.0);
  vec3 c = mix(feutre, mix(vec3(0.66, 0.83, 0.74), vec3(0.42, 0.66, 0.60), u_sombre), ligne * mix(0.42, 0.34, u_sombre)) * jour;
  o = vec4(clamp(c, 0.0, 1.0) * a, a);
}`;
const UNIFORMES = ["u_matrix", "u_ecran", "u_rect", "u_creux", "u_masque", "u_prof", "u_bas", "u_passe", "u_opacite", "u_sombre", "u_pente", "u_maille"] as const;

export class FeutreLayer implements CustomLayerInterface {
  readonly type = "custom" as const;
  readonly renderingMode = "2d" as const;
  readonly id: string;
  drawn = false;
  private visible = false;
  private map: MLMap | null = null;
  private etat: "new" | "ok" | "failed" = "new";
  private prog: WebGLProgram | null = null;
  private loc: Partial<Record<(typeof UNIFORMES)[number], WebGLUniformLocation | null>> = {};
  private vao: WebGLVertexArrayObject | null = null;
  private ibo: WebGLBuffer | null = null;
  private texMasque: WebGLTexture | null = null;
  private texCreux: WebGLTexture | null = null;
  private masque: MasqueFrance | null = null;
  private creux: Creux | null = null;
  private sale = false;
  private debut = 0;
  private readonly sombre: boolean;

  constructor(id: string, sombre: boolean) {
    this.id = id;
    this.sombre = sombre;
  }
  onAdd(map: MLMap) {
    this.map = map;
  }
  onRemove(_map: MLMap, gl: WebGL2RenderingContext) {
    gl.deleteBuffer(this.ibo);
    gl.deleteVertexArray(this.vao);
    gl.deleteTexture(this.texMasque);
    gl.deleteTexture(this.texCreux);
    gl.deleteProgram(this.prog);
  }
  /** null : pas de tapis. */
  montrer(m: MasqueFrance | null, c: Creux | null) {
    const v = !!m && !!c;
    if (v && !this.visible) this.debut = performance.now();
    if (v && (m !== this.masque || c !== this.creux)) {
      [this.masque, this.creux] = [m, c];
      this.sale = true;
    }
    if (v !== this.visible || this.sale) this.map?.triggerRepaint();
    this.visible = v;
    this.drawn &&= v;
  }

  private init(gl: WebGL2RenderingContext): boolean {
    this.prog = compileProgram(gl, VS, FS);
    if (!this.prog) return false;
    for (const n of UNIFORMES) this.loc[n] = gl.getUniformLocation(this.prog, n);
    this.vao = gl.createVertexArray();
    this.ibo = gl.createBuffer();
    const f: number[] = [];
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const a = j * (N + 1) + i;
        const b = a + N + 1;
        f.push(a, b, a + 1, a + 1, b, b + 1);
      }
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(f), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return true;
  }
  private charger(gl: WebGL2RenderingContext) {
    gl.activeTexture(gl.TEXTURE0);
    gl.deleteTexture(this.texMasque);
    this.texMasque = textureMasque(gl, this.masque!);
    gl.deleteTexture(this.texCreux);
    this.texCreux = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.texCreux);
    const { n, v } = this.creux!;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, n, n, 0, gl.RED, gl.FLOAT, v);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    this.sale = false;
  }

  render(gl: WebGL2RenderingContext, args: CustomRenderMethodInput) {
    const { map, masque, creux, loc } = this;
    if (!this.visible || !map || !masque || !creux || this.etat === "failed") return;
    if (this.etat === "new" && (this.etat = this.init(gl) ? "ok" : "failed") === "failed") return;
    if (this.sale) this.charger(gl);
    const z = map.getZoom();
    const opacite = 1 - lisse(7.2, 9.4, z);
    this.drawn = true;
    if (opacite <= 0) return;
    const t = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : Math.min(1, (performance.now() - this.debut) / DUREE);
    const { clientWidth: w, clientHeight: h } = map.getCanvas();
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.STENCIL_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this.prog);
    gl.bindVertexArray(this.vao);
    [this.texMasque, this.texCreux].forEach((tex, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, tex);
    });
    gl.uniform1i(loc.u_masque!, 0);
    gl.uniform1i(loc.u_creux!, 1);
    gl.uniformMatrix4fv(loc.u_matrix!, false, new Float32Array(args.defaultProjectionData.mainMatrix as ArrayLike<number>));
    gl.uniform2f(loc.u_ecran!, w, h);
    gl.uniform4f(loc.u_rect!, ...masque.rect);
    const pousse = 1 - (1 - t) ** 3;
    gl.uniform1f(loc.u_prof!, PROFONDEUR * croissancePoids(z) * pousse);
    gl.uniform1f(loc.u_pente!, 1.5 * pousse);
    gl.uniform1f(loc.u_sombre!, this.sombre ? 1 : 0);
    gl.uniform1f(loc.u_maille!, 9e-4 / 2 ** Math.max(0, Math.floor(z - 6)));
    gl.uniform1f(loc.u_opacite!, opacite);
    const tranche = Math.min(7, 1.2 + z * 0.45);
    for (const [passe, bas] of [[0, tranche * 1.9], [1, tranche], [2, 0]]) {
      if (passe < 2 && opacite < 1) continue; // sous un tapis transparent, elles se verraient à travers
      gl.uniform1f(loc.u_passe!, passe);
      gl.uniform1f(loc.u_bas!, bas);
      gl.drawElements(gl.TRIANGLES, N * N * 6, gl.UNSIGNED_SHORT, 0);
    }
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
    if (t < 1) map.triggerRepaint();
  }
}
