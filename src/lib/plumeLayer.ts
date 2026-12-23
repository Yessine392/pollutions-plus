import type { Map as MLMap } from "maplibre-gl";
import { compileProgram } from "./flowLayer.ts";
import type { AirGrid } from "./grid";

type Wind = NonNullable<AirGrid["wind"]>;
export type Emitter = { lon: number; lat: number; w: number; rank: number }; // w : poids 0..1 (racine des rejets)

/** Vent (m/s, est et nord) au point donné, interpolé dans la grille du moment. */
export function ventEn(w: Wind, t: number, lon: number, lat: number): [number, number] | null {
  const u = w.u[t];
  const v = w.v[t];
  if (!u || !v) return null;
  const nx = w.lons.length;
  const ny = w.lats.length;
  const fx = Math.max(0, Math.min(nx - 1, (lon - w.lons[0]) / (w.lons[1] - w.lons[0])));
  const fy = Math.max(0, Math.min(ny - 1, (lat - w.lats[0]) / (w.lats[1] - w.lats[0])));
  const x0 = Math.min(Math.floor(fx), nx - 2);
  const y0 = Math.min(Math.floor(fy), ny - 2);
  const tx = fx - x0;
  const ty = fy - y0;
  const i = y0 * nx + x0;
  const mix = (g: ArrayLike<number>) => g[i] * (1 - tx) * (1 - ty) + g[i + 1] * tx * (1 - ty) + g[i + nx] * (1 - tx) * ty + g[i + nx + 1] * tx * ty;
  return [mix(u), mix(v)];
}

/** Longueur d'un panache à l'écran (px) : poids du site, force du vent, échelle de la carte. */
export function longueurPanache(w: number, vent: number, zoom: number): number {
  const echelle = 1.24 ** Math.max(-1, Math.min(7, zoom - 5.5));
  return (26 + 190 * w) * (0.65 + 0.35 * Math.min(1.8, vent / 5)) * echelle;
}

const VS = `#version 300 es
precision highp float;
layout(location=0) in vec4 a_lieu;  // x, y écran (px) ; direction du vent (unitaire, y vers le bas)
layout(location=1) in vec4 a_forme; // longueur (px), poids, rang, graine
uniform vec2 u_vue;
out vec2 v_p;          // le long du vent (0 → 1), en travers (même unité)
flat out vec4 v_forme;
flat out vec2 v_dir;
void main() {
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  v_p = vec2(mix(-0.08, 1.04, c.x), mix(-0.55, 0.55, c.y));
  v_forme = a_forme;
  v_dir = a_lieu.zw;
  vec2 q = a_lieu.xy + (v_dir * v_p.x + vec2(-v_dir.y, v_dir.x) * v_p.y) * a_forme.x;
  gl_Position = vec4(q / u_vue * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
}`;

// La fumée est calculée pixel par pixel. En prenant le logarithme de la distance, les volutes naissent
// serrées à la cheminée, puis grossissent et accélèrent en s'éloignant, sans jamais se répéter.
const FS = `#version 300 es
precision highp float;
in vec2 v_p;
flat in vec4 v_forme;
flat in vec2 v_dir;
uniform float u_t;
uniform float u_papier;
uniform vec3 u_ombre;
uniform vec3 u_clair;
uniform vec3 u_braise;
out vec4 o;

float alea(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
float bruit(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(
    mix(mix(alea(i), alea(i + vec3(1, 0, 0)), f.x), mix(alea(i + vec3(0, 1, 0)), alea(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(alea(i + vec3(0, 0, 1)), alea(i + vec3(1, 0, 1)), f.x), mix(alea(i + vec3(0, 1, 1)), alea(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float volutes(vec3 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * bruit(p); p = p * 2.03 + vec3(17.1, 9.2, 3.7); a *= 0.5; }
  return s / 0.9375;
}
// épaisseur de la fumée : elle donne l'opacité, et sa pente le modelé
float epaisseur(vec2 p, float graine) {
  float x = max(p.x, 0.0);
  float t = u_t;
  float l = log(x + 0.045) * 4.6 - t * 0.55 + graine * 31.0;
  // le panache serpente : l'axe se déporte de plus en plus
  float axe = (bruit(vec3(l * 0.22, graine * 7.0, t * 0.03)) - 0.5) * 0.20 * smoothstep(0.02, 0.9, x) * (0.4 + x);
  float large = 0.011 + 0.205 * pow(x, 0.86);
  float y = (p.y - axe) / large;
  vec3 q = vec3(l * 1.15, y * 1.25, graine * 13.0 + t * 0.07);
  vec2 tord = vec2(bruit(q + 4.7), bruit(q.yxz + 11.3)) - 0.5;
  float n = volutes(q + vec3(tord * 2.4, 0.0));
  float coeur = exp(-y * y * 0.95);
  // les bords s'effilochent davantage loin de la cheminée
  float d = coeur * 1.35 - smoothstep(0.78, 0.22, n) * mix(0.7, 1.12, smoothstep(0.0, 0.7, x));
  return max(d, 0.0) * smoothstep(-0.02, 0.05, p.x) * pow(max(0.0, 1.0 - x), 1.25);
}
void main() {
  float graine = v_forme.w;
  float e = epaisseur(v_p, graine);
  if (e < 0.003) discard;
  float d = 1.0 - exp(-e * 3.2);
  // lumière du nord-ouest, comme sur le relief : on compare la densité un peu plus loin vers elle
  vec2 lum = vec2(-0.707, -0.707);
  vec2 vers = vec2(dot(lum, v_dir), dot(lum, vec2(-v_dir.y, v_dir.x)));
  float pas = 0.012 + 0.045 * max(v_p.x, 0.0);
  float devant = epaisseur(v_p + vers * pas, graine);
  float jour = clamp(0.42 + (e - devant) * 1.7, 0.0, 1.0);
  vec3 c = mix(u_ombre, u_clair, jour);
  float braise = exp(-max(v_p.x, 0.0) * 9.0);
  c = mix(c, u_braise, braise * mix(0.55, 0.85, 1.0 - u_papier));
  float a = d * mix(0.55, 0.94, sqrt(v_forme.y));
  o = vec4(c * a, a);
}`;

type Teintes = { ombre: number[]; clair: number[]; braise: number[] };
const TEINTES: Record<"papier" | "sombre", Teintes> = {
  // sur le papier, une fumée d'encre violette, dense à la source comme les disques
  papier: { ombre: [58, 36, 84], clair: [206, 190, 216], braise: [96, 34, 132] },
  // de nuit, une vapeur claire que la braise du site éclaire par-dessous
  sombre: { ombre: [64, 56, 84], clair: [236, 222, 214], braise: [255, 128, 62] },
};

// Panaches : chaque gros émetteur souffle une fumée dans le sens du vent réel du moment.
// C'est une illustration (direction du vent et poids des rejets sont réels, la forme du panache ne l'est pas),
// pas un modèle de dispersion.
export class PlumeLayer {
  private gl: WebGL2RenderingContext | null;
  private prog: WebGLProgram | null = null;
  private buf: WebGLBuffer | null = null;
  private loc: Record<string, WebGLUniformLocation | null> = {};
  private raf = 0;
  private running = false;
  private wind: Wind | null = null;
  private t = 0;
  private emitters: Emitter[] = [];
  private data = new Float32Array(0);
  /** vent affiché, qui rejoint en douceur celui de l'heure choisie */
  private vents = new Float32Array(0);
  private w = 1;
  private h = 1;
  private debut = performance.now();
  private onResize = () => this.resize();
  private onMove = () => {
    if (this.running) this.draw();
  };
  private onPerdu = (e: Event) => {
    e.preventDefault();
    this.prog = null;
  };
  private onRendu = () => this.init();

  private canvas: HTMLCanvasElement;
  private map: MLMap;
  private papier: boolean;

  constructor(map: MLMap, papier = false) {
    this.map = map;
    this.papier = papier;
    // juste au-dessus de la carte, mais sous les libellés et les repères, qui restent lisibles
    const canvas = (this.canvas = document.createElement("canvas"));
    canvas.setAttribute("aria-hidden", "true");
    canvas.dataset.testid = "panaches";
    Object.assign(canvas.style, { position: "absolute", left: "0", top: "0", pointerEvents: "none", opacity: "0", transition: "opacity .5s" });
    map.getCanvas().after(canvas);
    this.gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: "low-power" });
    this.init();
    this.resize();
    canvas.addEventListener("webglcontextlost", this.onPerdu);
    canvas.addEventListener("webglcontextrestored", this.onRendu);
    map.on("resize", this.onResize);
    map.on("move", this.onMove);
  }

  private init() {
    const gl = this.gl;
    if (!gl) return;
    this.prog = compileProgram(gl, VS, FS);
    if (!this.prog) return;
    for (const u of ["u_vue", "u_t", "u_papier", "u_ombre", "u_clair", "u_braise"]) this.loc[u] = gl.getUniformLocation(this.prog, u);
    this.buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    for (const i of [0, 1]) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16);
      gl.vertexAttribDivisor(i, 1);
    }
  }

  setWind(w: Wind | null, t: number) {
    this.wind = w;
    this.t = t;
  }

  setEmitters(e: Emitter[]) {
    // les petits d'abord : les grands panaches passent devant
    this.emitters = [...e].sort((a, b) => a.w - b.w);
    this.data = new Float32Array(e.length * 8);
    this.vents = new Float32Array(e.length * 2).fill(NaN);
  }

  setActive(on: boolean) {
    if (on === this.running) return;
    this.running = on;
    this.canvas.style.opacity = on ? "1" : "0";
    if (on) this.raf = requestAnimationFrame(this.frame);
    else {
      cancelAnimationFrame(this.raf);
      this.gl?.clear(this.gl.COLOR_BUFFER_BIT);
    }
  }

  destroy() {
    this.setActive(false);
    this.map.off("resize", this.onResize);
    this.map.off("move", this.onMove);
    this.canvas.removeEventListener("webglcontextlost", this.onPerdu);
    this.canvas.removeEventListener("webglcontextrestored", this.onRendu);
    this.gl?.deleteProgram(this.prog);
    this.gl?.deleteBuffer(this.buf);
    this.canvas.remove();
  }

  private resize() {
    const r = this.map.getCanvas();
    // une fumée est floue par nature : inutile de la calculer à la pleine finesse des écrans denses
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.w = Math.max(1, r.clientWidth);
    this.h = Math.max(1, r.clientHeight);
    this.canvas.style.width = `${this.w}px`;
    this.canvas.style.height = `${this.h}px`;
    this.canvas.width = Math.round(this.w * dpr);
    this.canvas.height = Math.round(this.h * dpr);
  }

  private frame = () => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.frame);
    this.draw();
  };

  private draw() {
    const { gl, prog, map, wind, w, h, data } = this;
    if (!gl || !prog || gl.isContextLost()) return;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (!wind) return;
    const zoom = map.getZoom();
    const cap = (-map.getBearing() * Math.PI) / 180;
    const [cos, sin] = [Math.cos(cap), Math.sin(cap)];
    let n = 0;
    this.emitters.forEach((e, i) => {
      const uv = ventEn(wind, this.t, e.lon, e.lat);
      if (!uv) return;
      const j = i * 2;
      const k = Number.isNaN(this.vents[j]) ? 1 : 0.04;
      for (const a of [0, 1]) this.vents[j + a] = k === 1 ? uv[a] : this.vents[j + a] + (uv[a] - this.vents[j + a]) * k;
      const [u, v] = [this.vents[j], this.vents[j + 1]];
      const force = Math.hypot(u, v);
      const p = map.project([e.lon, e.lat]);
      const long = longueurPanache(e.w, force, zoom);
      if (p.x < -long || p.y < -long || p.x > w + long || p.y > h + long) return;
      const [dx, dy] = force > 0.01 ? [u / force, -v / force] : [1, 0];
      data.set([p.x, p.y, dx * cos - dy * sin, dx * sin + dy * cos, long, e.w, e.rank, (Math.abs(e.lon * 12.9898 + e.lat * 78.233) * 7.13) % 1], n++ * 8);
    });
    if (!n) return;
    const T = TEINTES[this.papier ? "papier" : "sombre"];
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, n * 8), gl.DYNAMIC_DRAW);
    gl.uniform2f(this.loc.u_vue, w, h);
    gl.uniform1f(this.loc.u_t, (performance.now() - this.debut) / 1000);
    gl.uniform1f(this.loc.u_papier, this.papier ? 1 : 0);
    for (const c of ["ombre", "clair", "braise"] as const) gl.uniform3fv(this.loc[`u_${c}`], T[c].map((x) => x / 255));
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
  }
}
