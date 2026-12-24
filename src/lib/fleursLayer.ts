// Les pollens en fleurs (WebGL2) : une fleur par point, un pétale par semaine du 1er février au 10 octobre, dans le
// sens des aiguilles d'une montre. Longueur : le niveau ; couleur : le pollen. Un seul carré par fleur : les pétales,
// leurs ombres et les grains sont dessinés par le nuanceur, donc nets à tout zoom.
import type { CustomLayerInterface, CustomRenderMethodInput, Map as MLMap } from "maplibre-gl";
import { compileProgram, mercX, mercY } from "./flowLayer.ts";
import { pointLu, teintesRgb, texturePetales, type Pollens } from "./pollens.ts";

/** Trois mailles (téléphone, pays, région) : rayon d'une fleur en km, la moitié de l'écart entre deux voisines */
const RAYONS = [47.2, 23.6, 11.8];
const PASSAGES = [[4.7, 5.2], [6.3, 6.9]];
const RAYON_MAX = 150; // px

const VS = `#version 300 es
precision highp float;
in vec4 a_fleur; // x, y Mercator, rayon d'un km en Mercator, rang
in float a_ligne;
uniform mat4 u_matrix;
uniform float u_px;
uniform vec3 u_km; // rayon des fleurs de chaque rang, à ce zoom
uniform float u_pousse;
out vec2 v_p;
flat out float v_rayon; // px
flat out int v_ligne;
void main() {
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  float km = u_km[int(a_fleur.w + 0.5)];
  // éclosion : d'ouest en est, chaque fleur s'ouvre à son tour
  float t = clamp(u_pousse * 2.2 - fract(a_fleur.x * 97.0) * 0.5 - (a_fleur.x - 0.484) * 16.0, 0.0, 1.0);
  t = 1.0 - pow(1.0 - t, 3.0);
  float r = min(km * a_fleur.z, ${RAYON_MAX.toFixed(1)} * u_px) * t;
  v_rayon = r / u_px;
  v_ligne = int(a_ligne);
  v_p = c * 1.16;
  gl_Position = r > 0.0 ? u_matrix * vec4(a_fleur.xy + v_p * r, 0.0, 1.0) : vec4(2.0, 2.0, 0.0, 1.0);
}`;

const FS = `#version 300 es
precision highp float;
in vec2 v_p;
flat in float v_rayon;
flat in int v_ligne;
uniform highp sampler2D u_petales;
uniform vec3 u_teintes[6];
uniform float u_nuit;
uniform float u_opacity;
out vec4 o;
const float PAS = 0.17453293; // dix degrés
const vec2 LUM = vec2(-0.7, -0.71);

vec4 lire(int i) { return texelFetch(u_petales, ivec2((i % 36 + 36) % 36, v_ligne), 0); }
// distance signée approchée au bord d'un pétale de longueur l (négative dedans)
float petale(vec2 p, int i, float l, out vec2 axe) {
  float a = float(i) * PAS;
  vec2 d = vec2(sin(a), -cos(a));
  axe = vec2(dot(p, d), p.x * d.y - p.y * d.x);
  if (l < 0.02) return 1.0;
  float t = clamp(axe.x / l, 0.0, 1.0);
  float w = l * 0.118 * pow(max(sin(3.14159 * pow(t, 0.72)), 0.0), 0.62) + 0.004;
  return max(abs(axe.y) - w, max(axe.x - l, 0.08 - axe.x));
}
void main() {
  float r = length(v_p);
  float px = 1.0 / v_rayon;
  int c = int(floor(atan(v_p.x, -v_p.y) / PAS + 0.5));
  vec4 res = vec4(0.0);
  vec2 axe;
  // ombre de la fleur sur le pré
  vec2 po = v_p + LUM * 0.055;
  int co = int(floor(atan(po.x, -po.y) / PAS + 0.5));
  float ombre = 0.0;
  for (int k = -1; k <= 1; k++) {
    vec4 q = lire(co + k);
    ombre = max(ombre, 1.0 - smoothstep(-0.02, 0.035, petale(po, co + k, max(q.r, q.a), axe)));
  }
  res = vec4(vec3(0.02, 0.05, 0.04) * 0.42, 0.42) * ombre;
  // d'abord les pétales du dessous (pairs), puis ceux du dessus
  for (int couche = 0; couche < 2; couche++)
    for (int k = -3; k <= 3; k++) {
      int i = c + k;
      if (((i % 2) + 2) % 2 != couche) continue;
      vec4 q = lire(i);
      if (couche == 1) {
        // ombre portée d'un pétale levé sur ses voisins
        float s = petale(v_p + LUM * 0.022, i, max(q.r, q.a), axe);
        res.rgb *= 1.0 - 0.3 * (1.0 - smoothstep(-0.012, 0.022, s));
      }
      if (q.a > q.r + 0.01) {
        // fantôme : les autres pollens de la semaine, en retrait
        float f = petale(v_p, i, q.a, axe);
        float fa = clamp(0.5 - f / px, 0.0, 1.0) * mix(0.34, 0.2, u_nuit);
        res = res * (1.0 - fa) + vec4(vec3(0.93, 0.95, 0.9) * fa, fa);
      }
      float d = petale(v_p, i, q.r, axe);
      float a = clamp(0.5 - d / px, 0.0, 1.0);
      if (a <= 0.0) continue;
      vec3 rgb = u_teintes[int(q.g * 255.0 + 0.5)];
      float t = axe.x / max(q.r, 0.05);
      float ang = float(i) * PAS;
      float jour = 0.94 + 0.12 * dot(vec2(sin(ang), -cos(ang)), LUM);
      rgb *= jour * mix(0.74, 1.08, smoothstep(0.05, 0.8, t)) * (couche == 1 ? 1.03 : 0.94);
      rgb *= 1.0 - 0.17 * smoothstep(-0.03, 0.0, d);                                  // bord
      rgb = mix(rgb, vec3(1.0), 0.2 * (1.0 - smoothstep(0.0, 0.007 + px * 0.5, abs(axe.y))) * smoothstep(26.0, 46.0, v_rayon)); // nervure
      // un grain par jour passé au niveau élevé, de près seulement
      float n = q.b * 255.0, g = smoothstep(48.0, 70.0, v_rayon);
      if (g > 0.0 && n > 0.5) {
        float s = q.r * 0.076, x = (axe.x - q.r * 0.36) / s, j = clamp(floor(x + 0.5), 0.0, n - 1.0);
        float dg = length(vec2((x - j) * s, axe.y));
        rgb = mix(rgb, vec3(0.2, 0.11, 0.09), g * 0.9 * (1.0 - smoothstep(q.r * 0.024 - px, q.r * 0.024 + px, dg)));
      }
      res = res * (1.0 - a) + vec4(rgb * a, a);
    }
  // cœur
  float h = 0.125, ah = clamp(0.5 - (r - h) / px, 0.0, 1.0);
  res.rgb *= 1.0 - 0.32 * (1.0 - smoothstep(h, h + 0.05, length(v_p + LUM * 0.025)));
  vec3 coeur = mix(vec3(0.55, 0.36, 0.13), vec3(0.98, 0.8, 0.36), clamp(0.62 + dot(v_p / h, LUM) * 0.4 - 0.3 * r / h, 0.0, 1.0));
  if (v_rayon > 40.0) {
    float an = atan(v_p.y, v_p.x) + r * 60.0;
    coeur *= 0.88 + 0.16 * sin(an * 13.0) * sin(r * 260.0);
  }
  res = res * (1.0 - ah) + vec4(coeur * ah, ah);
  o = res * u_opacity * mix(1.0, 0.95, u_nuit);
}`;

const U = ["u_matrix", "u_px", "u_km", "u_pousse", "u_petales", "u_teintes", "u_nuit", "u_opacity"] as const;
const lisse = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Rayon des fleurs de chaque rang : une maille plus fine pousse entre les fleurs de la précédente, qui rétrécissent. */
export function rayons(z: number): [number, number, number] {
  const [a, b] = PASSAGES.map(([x, y]) => lisse(x, y, z));
  const fin = (r: number) => r + (RAYONS[2] - r) * b;
  return [fin(RAYONS[0] + (RAYONS[1] - RAYONS[0]) * a), fin(RAYONS[1] * a), RAYONS[2] * b];
}
/** Un kilomètre en Mercator à cette latitude */
const kmMerc = (lat: number) => 1 / (40075.017 * Math.cos((lat * Math.PI) / 180));

export class FleursLayer implements CustomLayerInterface {
  readonly type = "custom" as const;
  readonly renderingMode = "2d" as const;
  readonly id: string;
  private nuit: boolean;
  private map: MLMap | null = null;
  private prog: WebGLProgram | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private tampon: WebGLBuffer | null = null;
  private tex: WebGLTexture | null = null;
  private loc: Partial<Record<(typeof U)[number], WebGLUniformLocation | null>> = {};
  private d: Pollens | null = null;
  private espece: number | null = null;
  private geo: Float32Array = new Float32Array();
  private sale = false;
  private geoSale = false;
  private echec = false;
  private visible = false;
  private debut = 0;

  constructor(id: string, nuit = false) {
    this.id = id;
    this.nuit = nuit;
  }
  onAdd(map: MLMap) {
    this.map = map;
  }
  onRemove(_m: MLMap, gl: WebGL2RenderingContext) {
    gl.deleteTexture(this.tex);
    gl.deleteBuffer(this.tampon);
    gl.deleteVertexArray(this.vao);
    gl.deleteProgram(this.prog);
  }
  setDonnees(d: Pollens | null, espece: number | null) {
    if (d === this.d && espece === this.espece) return;
    if (d && d !== this.d) {
      const l: number[] = [];
      // du nord au sud : l'ombre d'une fleur tombe sur sa voisine du dessous, pas l'inverse
      const ordre = d.points.map((_, i) => i).filter((i) => pointLu(d, i)).sort((a, b) => d.points[b][1] - d.points[a][1]);
      for (const i of ordre) {
        const [lon, lat, rang] = d.points[i];
        l.push(mercX(lon), mercY(lat), kmMerc(lat), rang, i);
      }
      this.geo = new Float32Array(l);
      this.geoSale = true;
      this.debut = 0;
    }
    this.d = d;
    this.espece = espece;
    this.sale = true;
    this.map?.triggerRepaint();
  }
  setVisible(v: boolean) {
    if (v && !this.visible) this.debut = 0;
    this.visible = v;
    this.map?.triggerRepaint();
  }

  /** Place (lon, lat) des fleurs visibles à ce zoom, pour le viseur du clavier. */
  centres(): [number, number][] {
    if (!this.visible || !this.d || !this.map) return [];
    const { d } = this;
    const km = rayons(this.map.getZoom());
    return d.points.filter((p, i) => km[p[2]] > 0 && pointLu(d, i)).map(([lon, lat]) => [lon, lat]);
  }

  /** Fleur sous un point de la carte, et semaine du pétale visé (null : le cœur). */
  sous(lon: number, lat: number): { p: number; semaine: number | null } | null {
    if (!this.visible || !this.d || !this.map) return null;
    const z = this.map.getZoom();
    const km = rayons(z);
    const max = RAYON_MAX / (512 * 2 ** z);
    const [x, y] = [mercX(lon), mercY(lat)];
    for (let i = 0; i < this.geo.length; i += 5) {
      const [fx, fy, k, rang, p] = this.geo.subarray(i, i + 5);
      const r = Math.min(km[rang] * k, max);
      const [dx, dy] = [x - fx, y - fy];
      const d = Math.hypot(dx, dy);
      if (d > r) continue;
      const s = Math.round(Math.atan2(dx, -dy) / ((10 * Math.PI) / 180));
      return { p, semaine: d < r * 0.14 ? null : (s + 36) % 36 };
    }
    return null;
  }

  render(gl: WebGL2RenderingContext, args: CustomRenderMethodInput) {
    const { map, d } = this;
    if (!this.visible || this.echec || !map || !d || !this.geo.length) return;
    if (!this.prog) {
      this.prog = compileProgram(gl, VS, FS);
      if (!this.prog) {
        this.echec = true;
        return;
      }
      for (const u of U) this.loc[u] = gl.getUniformLocation(this.prog, u);
      this.vao = gl.createVertexArray();
      this.tampon = gl.createBuffer();
      this.tex = gl.createTexture();
      gl.bindVertexArray(this.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.tampon);
      for (const [nom, n, dec] of [["a_fleur", 4, 0], ["a_ligne", 1, 16]] as const) {
        const a = gl.getAttribLocation(this.prog, nom);
        gl.enableVertexAttribArray(a);
        gl.vertexAttribPointer(a, n, gl.FLOAT, false, 20, dec);
        gl.vertexAttribDivisor(a, 1);
      }
      gl.bindVertexArray(null);
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    if (this.geoSale) {
      this.geoSale = false;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.tampon);
      gl.bufferData(gl.ARRAY_BUFFER, this.geo, gl.STATIC_DRAW);
    }
    if (this.sale) {
      this.sale = false;
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, d.semaines, d.points.length, 0, gl.RGBA, gl.UNSIGNED_BYTE, texturePetales(d, this.espece));
      for (const f of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, f, gl.NEAREST);
    }
    this.debut ||= performance.now();
    const calme = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const pousse = calme ? 1 : Math.min(1, (performance.now() - this.debut) / 1500);
    const z = map.getZoom();
    const L = this.loc;
    gl.useProgram(this.prog);
    gl.bindVertexArray(this.vao);
    gl.uniformMatrix4fv(L.u_matrix!, false, new Float32Array(args.defaultProjectionData.mainMatrix as ArrayLike<number>));
    gl.uniform1f(L.u_px!, 1 / (512 * 2 ** z));
    gl.uniform3f(L.u_km!, ...rayons(z));
    gl.uniform1f(L.u_pousse!, pousse);
    gl.uniform1i(L.u_petales!, 0);
    gl.uniform3fv(L.u_teintes!, teintesRgb(d).flat());
    gl.uniform1f(L.u_nuit!, this.nuit ? 1 : 0);
    gl.uniform1f(L.u_opacity!, 1);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.STENCIL_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.geo.length / 5);
    gl.bindVertexArray(null);
    if (pousse < 1) map.triggerRepaint();
  }
}
