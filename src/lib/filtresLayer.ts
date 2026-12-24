// Les filtres à particules, dessinés en direct (WebGL2) : une instance par filtre, un carré dont le fragment
// shader tire l'anneau, le papier, le dépôt et l'ombre. Rien n'est une image : l'objet reste net à tous les zooms.
// Une finesse par plage de zoom ; au passage, les grands filtres se referment pendant que les petits s'ouvrent.
import type { CustomLayerInterface, CustomRenderMethodInput, Map as MLMap } from "maplibre-gl";
import { compileProgram } from "./flowLayer.ts";
import { type Filtre, type Tamis, finesse, place, projeter, rayonMercator, teinteDepot } from "./voisins.ts";

const ONDE_MS = 1500;
const PASSAGE_MS = 420;
const VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 a_coin;
layout(location=1) in vec3 a_place;  // place et rayon, le monde vaut 1
layout(location=2) in vec3 a_teinte;
layout(location=3) in vec2 a_quoi;   // 1 : la France ; retard dans la vague, de 0 à 1
uniform mat4 u_matrix;
uniform vec2 u_ecran;
uniform float u_monde;   // largeur du monde, en pixels
uniform float u_onde;    // avancée de la vague, de 0 à 1
uniform float u_taille;  // passage d'une finesse à l'autre
uniform float u_ombre;
uniform vec3 u_choix;    // place et rayon du filtre choisi
out vec2 v_p;
flat out vec3 v_teinte;
flat out vec4 v_quoi;    // France, rayon en pixels, graine, choisi
void main() {
  float t = clamp((u_onde * 1.7 - a_quoi.y) / 0.7, 0.0, 1.0);
  float e = 1.0 - pow(1.0 - t, 3.0);
  float pose = e + 0.12 * sin(t * 3.14159) * t; // il dépasse un peu, puis se pose
  float r = a_place.z * u_monde * pose * u_taille;
  vec2 o = a_coin * r;
  if (u_ombre > 0.5) o += vec2(0.17, -0.19) * r * (1.0 + 2.5 * (1.0 - t));
  gl_Position = u_matrix * vec4(a_place.xy, 0.0, 1.0);
  gl_Position.xy += o * 2.0 / u_ecran * gl_Position.w;
  v_p = a_coin;
  v_teinte = a_teinte;
  float choisi = distance(a_place.xy, u_choix.xy) < a_place.z * 0.1 && abs(a_place.z - u_choix.z) < a_place.z * 0.1 ? 1.0 : 0.0;
  v_quoi = vec4(a_quoi.x, r, fract(sin(dot(a_place.xy, vec2(127.1, 311.7)) * 4375.85) * 43.7) * 40.0, choisi);
}`;
const FS = `#version 300 es
precision highp float;
in vec2 v_p;
flat in vec3 v_teinte;
flat in vec4 v_quoi;
uniform float u_ombre;
uniform float u_plat;
uniform float u_sombre;
out vec4 o;
float hasard(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float grain(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hasard(i), hasard(i + vec2(1, 0)), f.x), mix(hasard(i + vec2(0, 1)), hasard(i + vec2(1, 1)), f.x), f.y);
}
const vec3 L = vec3(-0.56, 0.58, 0.59);
void main() {
  float d = length(v_p), px = max(v_quoi.y, 0.5), pas = 1.0 / px;
  if (u_ombre > 0.5) {
    float a = (1.0 - smoothstep(0.72, 1.18, d)) * mix(0.42, 0.6, u_sombre) * (1.0 - u_plat);
    if (a <= 0.003) discard;
    o = vec4(mix(vec3(0.16, 0.22, 0.25), vec3(0.0), u_sombre) * a, a);
    return;
  }
  float bord = clamp((0.94 - d) * px + 0.5, 0.0, 1.0);
  if (bord <= 0.0) discard;
  float fr = v_quoi.x;
  // le papier et son dépôt
  float detail = smoothstep(9.0, 26.0, px);
  float g = grain(v_p * 7.0 + v_quoi.z) * 0.55 + grain(v_p * 17.0 + v_quoi.z) * 0.45 - 0.5;
  float marge = smoothstep(0.60 - pas, 0.68 + pas, d);
  vec3 papier = mix(v_teinte, vec3(0.973, 0.957, 0.918), marge * (1.0 - u_plat));
  papier *= 1.0 + g * 0.26 * detail * (1.0 - u_plat);
  papier *= 1.0 - 0.34 * smoothstep(0.60, 0.86, length(v_p + vec2(0.11, -0.12))) * (1.0 - u_plat); // ombre de l'anneau
  // l'anneau : un tube de métal éclairé de biais
  float t = clamp((d - 0.86) / 0.082, -1.0, 1.0);
  vec2 dir = v_p / max(d, 1e-4);
  vec3 n = vec3(dir * t * 0.92, sqrt(max(0.0, 1.0 - 0.846 * t * t)));
  float dif = max(dot(n, L), 0.0), spe = pow(max(dot(reflect(-L, n), vec3(0.0, 0.0, 1.0)), 0.0), 18.0);
  vec3 metal = mix(mix(vec3(0.80, 0.81, 0.81), vec3(0.62, 0.66, 0.70), u_sombre), mix(vec3(0.11, 0.32, 0.66), vec3(0.24, 0.50, 0.95), u_sombre), fr);
  vec3 anneau = metal * (0.42 + 0.78 * dif) + spe * mix(0.42, 0.25, fr);
  vec3 trait = mix(mix(v_teinte * 0.82, metal, fr), metal, 0.0);
  anneau = mix(anneau, trait, u_plat);
  float dans = smoothstep(0.785 - pas * 0.7, 0.785 + pas * 0.7, d);
  dans = mix(dans, smoothstep(0.84 - pas, 0.84 + pas, d), u_plat);
  vec3 c = mix(papier, anneau, dans);
  if (v_quoi.w > 0.5) c = mix(c, vec3(0.96, 0.42, 0.16), smoothstep(0.80 - pas, 0.80 + pas, d));
  o = vec4(clamp(c, 0.0, 1.0) * bord, bord);
}`;
const TOTAL = 8;

export class FiltresLayer implements CustomLayerInterface {
  readonly id = "filtres";
  readonly type = "custom" as const;
  readonly renderingMode = "2d" as const;
  /** lus par les tests : dessinée, vague finie, finesse montrée, 1 à plat */
  drawn = false;
  onde = 0;
  rang = 0;
  plat = 0;
  private map: MLMap | null = null;
  private prog: WebGLProgram | null = null;
  private loc: Record<string, WebGLUniformLocation | null> = {};
  private coins: WebGLBuffer | null = null;
  private lots: { nb: number; buf: WebGLBuffer | null; vao: WebGLVertexArrayObject | null; data: Float32Array }[] = [];
  private debut = 0;
  private avant = -1; // finesse quittée
  private passage = 1;
  private platVoulu = 0;
  private derniere = 0;
  private choix: [number, number, number] = [-1, -1, 0];
  private sombre: boolean;
  private readonly onFail?: () => void;

  constructor(sombre: boolean, onFail?: () => void) {
    this.sombre = sombre;
    this.onFail = onFail;
  }
  onAdd(map: MLMap, gl: WebGL2RenderingContext) {
    this.map = map;
    this.prog = typeof WebGL2RenderingContext !== "undefined" && gl instanceof WebGL2RenderingContext ? compileProgram(gl, VS, FS) : null;
    if (!this.prog) return void this.onFail?.();
    for (const n of ["u_matrix", "u_ecran", "u_monde", "u_onde", "u_taille", "u_ombre", "u_choix", "u_plat", "u_sombre"]) this.loc[n] = gl.getUniformLocation(this.prog, n);
    this.coins = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.coins);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1.2, -1.2, 1.2, -1.2, -1.2, 1.2, 1.2, 1.2]), gl.STATIC_DRAW);
  }
  onRemove(_map: MLMap, gl: WebGL2RenderingContext) {
    for (const l of this.lots) {
      gl.deleteBuffer(l.buf);
      gl.deleteVertexArray(l.vao);
    }
    gl.deleteBuffer(this.coins);
    gl.deleteProgram(this.prog);
  }
  /** Ajoute les finesses pas encore reçues ; la première lance la vague. */
  setTamis(tamis: Tamis[]) {
    for (const t of tamis.slice(this.lots.length)) {
      const data = new Float32Array(t.filtres.length * TOTAL);
      t.filtres.forEach((f, i) => {
        const [x, y] = projeter(f.lon, f.lat);
        // la vague part de l'Atlantique et finit en Sicile
        const retard = Math.max(0, Math.min(1, (x - 0.55 * y + 1500) / 3300));
        data.set([...place(f), rayonMercator(f), ...teinteDepot(f.v), f.pays === 0 ? 1 : 0, retard], i * TOTAL);
      });
      this.lots.push({ nb: t.filtres.length, buf: null, vao: null, data });
    }
    this.debut ||= performance.now();
    this.map?.triggerRepaint();
  }
  setPlat(plat: boolean) {
    this.platVoulu = plat ? 1 : 0;
    this.map?.triggerRepaint();
  }
  setSombre(sombre: boolean) {
    this.sombre = sombre;
    this.map?.triggerRepaint();
  }
  setChoix(f: Filtre | null) {
    this.choix = f ? [...place(f), rayonMercator(f)] : [-1, -1, 0];
    this.map?.triggerRepaint();
  }

  private lier(gl: WebGL2RenderingContext, l: (typeof this.lots)[number]) {
    l.vao = gl.createVertexArray();
    l.buf = gl.createBuffer();
    gl.bindVertexArray(l.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.coins);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, l.buf);
    gl.bufferData(gl.ARRAY_BUFFER, l.data, gl.STATIC_DRAW);
    ([[3, 0], [3, 3], [2, 6]] as const).forEach(([n, de], i) => {
      gl.enableVertexAttribArray(i + 1);
      gl.vertexAttribPointer(i + 1, n, gl.FLOAT, false, TOTAL * 4, de * 4);
      gl.vertexAttribDivisor(i + 1, 1);
    });
    gl.bindVertexArray(null);
  }

  render(gl: WebGL2RenderingContext, args: CustomRenderMethodInput) {
    const { map } = this;
    if (!map || !this.prog || !this.lots.length) return;
    const calme = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const ici = performance.now();
    const dt = this.derniere ? Math.min(60, ici - this.derniere) : 16;
    this.derniere = ici;
    this.onde = calme ? 1 : Math.min(1, (ici - this.debut) / ONDE_MS);
    const rang = Math.max(0, finesse(map.getZoom(), this.lots.length));
    if (rang !== this.rang) {
      this.avant = this.rang;
      this.rang = rang;
      this.passage = 0;
    }
    this.passage = calme ? 1 : Math.min(1, this.passage + dt / PASSAGE_MS);
    const ecart = this.platVoulu - this.plat;
    this.plat = calme || Math.abs(ecart) < 0.02 ? this.platVoulu : this.plat + Math.sign(ecart) * Math.min(Math.abs(ecart), dt / PASSAGE_MS);
    const { clientWidth: w, clientHeight: h } = map.getCanvas();
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.STENCIL_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this.prog);
    gl.uniformMatrix4fv(this.loc.u_matrix, false, new Float32Array(args.defaultProjectionData.mainMatrix as ArrayLike<number>));
    gl.uniform2f(this.loc.u_ecran, w, h);
    gl.uniform1f(this.loc.u_monde, 512 * 2 ** map.getZoom());
    gl.uniform1f(this.loc.u_onde, this.onde);
    gl.uniform1f(this.loc.u_plat, this.plat);
    gl.uniform1f(this.loc.u_sombre, this.sombre ? 1 : 0);
    gl.uniform3f(this.loc.u_choix, ...this.choix);
    const p = this.passage * this.passage * (3 - 2 * this.passage);
    const vus: [number, number][] = this.passage < 1 && this.avant >= 0 ? [[this.avant, 1 - p], [this.rang, p]] : [[this.rang, 1]];
    for (const ombre of this.plat < 1 ? [1, 0] : [0]) {
      gl.uniform1f(this.loc.u_ombre, ombre);
      for (const [k, taille] of vus) {
        const l = this.lots[k];
        if (!l.vao) this.lier(gl, l);
        gl.uniform1f(this.loc.u_taille, taille);
        gl.bindVertexArray(l.vao);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, l.nb);
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.bindVertexArray(null);
    this.drawn = true;
    if (this.onde < 1 || this.passage < 1 || this.plat !== this.platVoulu) map.triggerRepaint();
    else this.derniere = 0;
  }
}
