// Les cordes vibrantes, dessinées en direct sur la carte graphique (WebGL2) : la table en bois découpée au
// contour du pays, puis un rectangle par ventre où le nuanceur trace les onze positions d'une corde qui vibre.
// Nettes à tout zoom ; en approchant, l'écart entre deux cordes se divise par deux (disposition : cordes.ts) et
// le bois s'efface pour laisser lire la carte.
import type { CustomLayerInterface, CustomRenderMethodInput, Map as MLMap } from "maplibre-gl";
import { type OndesData, type Ventre, type Zone, PAS, ZONES, disposer, encreCordes, niveauxEn } from "./cordes.ts";
import { compileProgram, mercX, mercY } from "./flowLayer.ts";
import { type MasqueFrance, masqueFrance, textureMasque } from "./franceMask.ts";
import { contourFrance } from "./masque.ts";
import { hexRgb } from "./pollutants.ts";

const APPARITION_MS = 1900;
/** Zooms entre lesquels le bois s'efface, et ce qu'il en reste ensuite */
const BOIS_PLEIN = 8.2;
const BOIS_PARTI = 10.2;
const BOIS_RESTE = 0.16;

const VS = `#version 300 es
precision highp float;
layout(location=0) in vec4 a_nord;  // bout nord en Mercator : partie haute (xy), reste (zw)
layout(location=1) in vec4 a_sud;
layout(location=2) in vec4 a_forme; // demi-écart (part de l'écart), teinte, chevilles, rang
uniform mat4 u_matrix;  // autour du centre de la carte
uniform vec4 u_centre;  // parties haute et basse
uniform vec2 u_ecran;
uniform float u_pas;    // écart entre deux cordes, en pixels
uniform float u_temps;  // 0 à 1 : apparition
uniform float u_ombre;
uniform vec3 u_teintes[5];
uniform vec3 u_vide;
uniform int u_vise;
out vec2 v_p;           // pixels depuis le bout nord : en travers, le long
flat out vec4 v_f;      // demi-écart, longueur, demi-épaisseur, chevilles
flat out vec4 v_c;
void main() {
  vec4 a = u_matrix * vec4((a_nord.xy - u_centre.xy) + (a_nord.zw - u_centre.zw), 0.0, 1.0);
  vec4 b = u_matrix * vec4((a_sud.xy - u_centre.xy) + (a_sud.zw - u_centre.zw), 0.0, 1.0);
  vec2 pa = a.xy / a.w * u_ecran * 0.5, pb = b.xy / b.w * u_ecran * 0.5;
  float l = distance(pa, pb);
  vec2 dir = l > 0.0 ? (pb - pa) / l : vec2(0.0, -1.0);
  vec2 cote = vec2(-dir.y, dir.x);
  bool vide = a_forme.y < 0.0;
  // la corde est pincée d'ouest en est, dépasse un peu sa mesure, puis se pose
  float t = clamp(u_temps * 1.7 - a_forme.w * 0.7, 0.0, 1.0);
  float elan = 1.0 - exp(-5.0 * t) * cos(15.0 * t) * (1.0 - t);
  float e = a_forme.x * u_pas * elan;
  float ep = vide ? clamp(u_pas * 0.016, 0.5, 0.9) : clamp(u_pas * 0.02, 0.55, 1.5);
  vec3 c = vide ? u_vide : u_teintes[int(a_forme.y)];
  v_c = vec4(c, vide ? 0.0 : 1.0);
  if (gl_InstanceID == u_vise) { v_c.rgb = mix(c, vec3(1.0), 0.22); ep *= 1.35; }
  v_f = vec4(e, l, ep, a_forme.z);
  float large = e + ep + 2.0 + clamp(u_pas * 0.12, 2.0, 6.0) , bout = clamp(u_pas * 0.12, 1.6, 5.0) + 2.0;
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  v_p = vec2(mix(-large, large, q.x), mix(-bout, l + bout, q.y));
  vec2 p = pa + cote * v_p.x + dir * v_p.y;
  if (u_ombre > 0.5) p += vec2(0.10, -0.07) * min(u_pas, 60.0);
  gl_Position = vec4(p * 2.0 / u_ecran, 0.0, 1.0);
}`;

const FS = `#version 300 es
precision highp float;
in vec2 v_p;
flat in vec4 v_f;
flat in vec4 v_c;
uniform float u_ombre;
uniform float u_sombre;
uniform float u_opacite;
uniform float u_pas;
uniform vec3 u_cheville;
out vec4 o;
const float PI = 3.14159265;
const float BRINS = 11.0;
void main() {
  float x = v_p.x, y = v_p.y, l = max(v_f.y, 1.0), ep = v_f.z;
  float s = clamp(y / l, 0.0, 1.0);
  float e = v_f.x * sin(PI * s);
  float dedans = clamp(y + 0.5, 0.0, 1.0) * clamp(l - y + 0.5, 0.0, 1.0);
  float ax = abs(x);
  // cheville de laiton au bout d'une corde
  float rc = clamp(u_pas * 0.075, 1.1, 4.5);
  float nb = mod(v_f.w, 2.0), sb = floor(v_f.w * 0.5);
  float dc = min(nb > 0.5 ? length(vec2(x, y)) : 1e4, sb > 0.5 ? length(vec2(x, y - l)) : 1e4);
  if (u_ombre > 0.5) {
    float flou = 1.0 + min(u_pas, 60.0) * 0.05;
    float a = (1.0 - smoothstep(-flou, flou, ax - e - ep)) * dedans * (e > 2.0 ? 0.75 : 1.0) * mix(0.55, 1.0, v_c.a);
    a = max(a, 1.0 - smoothstep(rc - flou, rc + flou, dc));
    a *= mix(0.26, 0.5, u_sombre) * u_opacite;
    o = vec4(vec3(0.16, 0.08, 0.03) * (1.0 - u_sombre) * a, a);
    return;
  }
  float a = 0.0, relief = 0.0;
  if (e < 0.7) {
    a = clamp(max(ep, e) - ax + 0.5, 0.0, 1.0);
    relief = -x / max(ep, 0.6);
  } else {
    // les deux brins les plus proches, parmi les onze positions d'une même corde
    float k = acos(clamp(x / e, -1.0, 1.0)) / PI * BRINS - 0.5;
    for (float d = 0.0; d < 1.5; d += 1.0) {
      float i = clamp(floor(k) + d, 0.0, BRINS - 1.0);
      float p = cos(PI * (i + 0.5) / BRINS);
      float pente = v_f.x * p * PI / l * cos(PI * s);
      float t = (x - p * e) / sqrt(1.0 + pente * pente);
      float b = clamp(ep - abs(t) + 0.5, 0.0, 1.0);
      if (b > a) { a = b; relief = -t / max(ep, 0.6); }
    }
    // entre les brins, le voile d'une corde en mouvement
    a = max(a, 0.30 * clamp(e - ax + 0.5, 0.0, 1.0));
  }
  a *= dedans;
  float net = smoothstep(0.7, 1.4, ep);
  vec3 c = v_c.rgb * (1.0 + net * 0.32 * clamp(relief, -1.0, 1.0));
  c += net * 0.30 * smoothstep(0.35, 0.75, relief) * (1.0 - smoothstep(0.75, 1.1, relief));
  float ac = clamp(rc - dc + 0.5, 0.0, 1.0);
  if (ac > 0.0) {
    vec2 n = (dc == length(vec2(x, y)) ? vec2(x, y) : vec2(x, y - l)) / rc;
    vec3 laiton = u_cheville * (0.92 - 0.30 * (n.x + n.y)) + 0.35 * (1.0 - smoothstep(0.1, 0.5, length(n + 0.32)));
    c = mix(c, laiton, ac);
    a = max(a, ac);
  }
  a *= u_opacite;
  o = vec4(clamp(c, 0.0, 1.0) * a, a);
}`;

const VS_BOIS = `#version 300 es
precision highp float;
uniform mat4 u_matrix;
uniform vec4 u_centre;
uniform vec4 u_rect;
out vec2 v_uv;
out vec2 v_km;
uniform vec2 u_km;
void main() {
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  v_uv = q;
  v_km = q * u_km;
  gl_Position = u_matrix * vec4((mix(u_rect.xy, u_rect.zw, q) - u_centre.xy) - u_centre.zw, 0.0, 1.0);
}`;
const FS_BOIS = `#version 300 es
precision highp float;
in vec2 v_uv;
in vec2 v_km;
uniform sampler2D u_masque;
uniform vec3 u_clair, u_fonce, u_bord;
uniform float u_kmPx;    // pixels pour un kilomètre
uniform float u_opacite;
uniform float u_texel;   // pixels d'écran par pixel du masque
out vec4 o;
float h(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float bruit(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y);
}
// veines dans le sens des cordes, larges de quelques pixels
float veines(vec2 km, float pas) {
  km.x += (bruit(km / (pas * vec2(26.0, 70.0))) - 0.5) * pas * 7.0;
  return 0.42 * bruit(km / (pas * vec2(1.0, 60.0))) + 0.34 * bruit(km / (pas * vec2(5.0, 160.0)) + 7.0) + 0.24 * bruit(km / (pas * vec2(0.55, 9.0)) + 19.0);
}
void main() {
  float m = texture(u_masque, v_uv).r;
  float a = smoothstep(0.5 - 0.5 / max(u_texel, 1.0), 0.5 + 0.5 / max(u_texel, 1.0), m);
  if (a <= 0.0) discard;
  float z = log2(3.0 / u_kmPx);
  float k = floor(z);
  float t = mix(veines(v_km, exp2(k)), veines(v_km, exp2(k + 1.0)), smoothstep(0.0, 1.0, z - k));
  vec3 c = mix(u_clair, u_fonce, smoothstep(0.22, 0.85, t));
  // filet sombre au bord, comme sur une guitare
  float l = textureLod(u_masque, v_uv, max(0.0, 2.6 - log2(max(u_texel, 0.25)))).r;
  c = mix(u_bord, c, smoothstep(0.60, 0.74, l));
  a *= u_opacite;
  o = vec4(c * a, a);
}`;

type Lot = { n: number; rangs: Map<string, number>; vao: WebGLVertexArrayObject; vbo: WebGLBuffer };
type Matrice = Float32Array;

/** Matrice de la carte ramenée autour d'un point : les petits écarts gardent leur précision de près. */
function autour(m: ArrayLike<number>, x: number, y: number): Matrice {
  const r = new Float32Array(16);
  for (let i = 0; i < 16; i++) r[i] = m[i];
  for (let i = 0; i < 4; i++) r[12 + i] = m[i] * x + m[4 + i] * y + m[12 + i];
  return r;
}

export class CordesLayer implements CustomLayerInterface {
  readonly type = "custom" as const;
  readonly renderingMode = "2d" as const;
  readonly id: string;
  visible = false;
  drawn = false;
  state: "new" | "ok" | "failed" = "new";
  private map: MLMap | null = null;
  private prog: WebGLProgram | null = null;
  private bois: WebGLProgram | null = null;
  private seul: WebGLVertexArrayObject | null = null;
  private loc: Record<string, WebGLUniformLocation | null> = {};
  private locBois: Record<string, WebGLUniformLocation | null> = {};
  private donnees: OndesData | null = null;
  private contour: number[][][] | null = null;
  private lots = new Map<string, Lot>();
  private perimes: Lot[] = [];
  private masques = new Map<string, MasqueFrance | null>();
  private textures = new Map<string, WebGLTexture | null>();
  private vise: string | null = null;
  private debut = 0;
  private readonly encre: ReturnType<typeof encreCordes>;
  private readonly sombre: boolean;
  private readonly onFail?: () => void;

  constructor(id: string, sombre: boolean, onFail?: () => void) {
    this.id = id;
    this.sombre = sombre;
    this.encre = encreCordes(!sombre);
    this.onFail = onFail;
  }
  onAdd(map: MLMap) {
    this.map = map;
  }
  onRemove(_map: MLMap, gl: WebGL2RenderingContext) {
    for (const l of [...this.lots.values(), ...this.perimes]) this.jeter(gl, l);
    for (const t of this.textures.values()) gl.deleteTexture(t);
    gl.deleteVertexArray(this.seul);
    gl.deleteProgram(this.prog);
    gl.deleteProgram(this.bois);
  }
  private jeter(gl: WebGL2RenderingContext, l: Lot) {
    gl.deleteBuffer(l.vbo);
    gl.deleteVertexArray(l.vao);
  }
  setVisible(v: boolean) {
    if (v === this.visible) return;
    this.visible = v;
    this.drawn = false;
    if (v) this.pincer();
    this.map?.triggerRepaint();
  }
  setDonnees(d: OndesData) {
    if (d === this.donnees) return;
    this.donnees = d;
    this.perimes.push(...this.lots.values());
    this.lots.clear();
    void contourFrance().then((polys) => {
      if (!polys) return this.onFail?.();
      this.contour = polys.map((p) => p[0]);
      this.pincer();
      this.map?.triggerRepaint();
    });
  }
  /** Rejoue l'apparition : les cordes se mettent à vibrer d'ouest en est. */
  private pincer() {
    this.debut = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : performance.now();
  }
  /** Éclaire le ventre d'un secteur (survol). */
  viser(cle: string | null) {
    if (cle === this.vise) return;
    this.vise = cle;
    this.map?.triggerRepaint();
  }
  /** Écart entre deux cordes à l'écran : celui du secteur que l'on touche. */
  niveau(z: Zone): number {
    return this.map ? niveauxEn(this.kmPx(z)).haut : 0;
  }
  private kmPx(z: Zone): number {
    const [x, y] = z.origine;
    const [ax] = z.rep.depuis(x, y - 500);
    const [bx] = z.rep.depuis(x + 100, y - 500);
    return ((bx - ax) / 100) * 512 * 2 ** this.map!.getZoom();
  }

  private init(gl: WebGL2RenderingContext) {
    this.prog = compileProgram(gl, VS, FS);
    this.bois = compileProgram(gl, VS_BOIS, FS_BOIS);
    if (!this.prog || !this.bois) return false;
    for (const u of ["u_matrix", "u_centre", "u_ecran", "u_pas", "u_temps", "u_ombre", "u_teintes", "u_vide", "u_vise", "u_sombre", "u_opacite", "u_cheville"]) this.loc[u] = gl.getUniformLocation(this.prog, u);
    for (const u of ["u_matrix", "u_centre", "u_rect", "u_km", "u_masque", "u_clair", "u_fonce", "u_bord", "u_kmPx", "u_opacite", "u_texel"]) this.locBois[u] = gl.getUniformLocation(this.bois, u);
    this.seul = gl.createVertexArray();
    return true;
  }
  private lot(gl: WebGL2RenderingContext, z: Zone, k: number): Lot | null {
    const cle = `${z.id}${k}`;
    const deja = this.lots.get(cle);
    if (deja || !this.donnees || !this.contour) return deja ?? null;
    const v: Ventre[] = disposer(this.donnees, z, k, this.contour);
    const d = new Float32Array(v.length * 12);
    const h = Math.fround;
    v.forEach((x, i) => {
      const bouts = [x.nord, x.sud].flatMap(([mx, my]) => [h(mx), h(my), mx - h(mx), my - h(my)]);
      d.set([...bouts, x.ecart, x.teinte, Number(x.chevilles[0]) + 2 * Number(x.chevilles[1]), x.rang], i * 12);
    });
    const l: Lot = { n: v.length, rangs: new Map(v.map((x, i) => [x.cle, i])), vao: gl.createVertexArray()!, vbo: gl.createBuffer()! };
    gl.bindVertexArray(l.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, l.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW);
    for (let i = 0; i < 3; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 48, i * 16);
      gl.vertexAttribDivisor(i, 1);
    }
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    this.lots.set(cle, l);
    return l;
  }
  /** Le bois d'une zone, demandé la première fois qu'elle passe à l'écran. */
  private table(gl: WebGL2RenderingContext, z: Zone): [MasqueFrance, WebGLTexture] | null {
    if (!this.masques.has(z.id)) {
      this.masques.set(z.id, null);
      const [o, s, e, n] = z.emprise;
      void masqueFrance([o, s, e, n]).then((m) => {
        this.masques.set(z.id, m);
        this.map?.triggerRepaint();
      });
    }
    const m = this.masques.get(z.id);
    if (!m) return null;
    if (!this.textures.has(z.id)) this.textures.set(z.id, textureMasque(gl, m));
    const t = this.textures.get(z.id);
    return t ? [m, t] : null;
  }

  render(gl: WebGL2RenderingContext, args: CustomRenderMethodInput) {
    const { map, encre } = this;
    if (!this.visible || !map || !this.donnees || !this.contour || this.state === "failed") return;
    if (this.state === "new") {
      this.state = this.init(gl) ? "ok" : "failed";
      if (this.state === "failed") return this.onFail?.();
    }
    for (const l of this.perimes.splice(0)) this.jeter(gl, l);
    const b = map.getBounds();
    const [ouest, est, sud, nord] = [b.getWest(), b.getEast(), b.getSouth(), b.getNorth()];
    const c = map.getCenter();
    const [cx, cy] = [mercX(c.lng), mercY(c.lat)];
    const centre = [Math.fround(cx), Math.fround(cy), cx - Math.fround(cx), cy - Math.fround(cy)] as const;
    const m = autour(args.defaultProjectionData.mainMatrix as ArrayLike<number>, cx, cy);
    const { clientWidth: w, clientHeight: h } = map.getCanvas();
    const rgb = (x: string) => hexRgb(x).map((v) => v / 255) as [number, number, number];
    const zoom = map.getZoom();
    const temps = this.debut ? Math.min(1, (performance.now() - this.debut) / APPARITION_MS) : 1;
    const f = Math.max(0, Math.min(1, (zoom - BOIS_PLEIN) / (BOIS_PARTI - BOIS_PLEIN)));
    const plein = (1 - (1 - BOIS_RESTE) * f * f * (3 - 2 * f)) * Math.min(1, temps * 3);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.STENCIL_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    for (const z of ZONES) {
      const [o, s, e, n] = z.emprise;
      if (o > est || e < ouest || s > nord || n < sud) continue;
      const kmPx = this.kmPx(z);
      const table = this.table(gl, z);
      if (table) {
        const [masque, tex] = table;
        const [x0, y0, x1, y1] = masque.rect;
        const px = 512 * 2 ** zoom;
        gl.useProgram(this.bois);
        gl.bindVertexArray(this.seul);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.uniform1i(this.locBois.u_masque, 0);
        gl.uniformMatrix4fv(this.locBois.u_matrix, false, m);
        gl.uniform4f(this.locBois.u_centre, ...centre);
        gl.uniform4f(this.locBois.u_rect, x0, y0, x1, y1);
        gl.uniform2f(this.locBois.u_km, ((x1 - x0) * px) / kmPx, ((y1 - y0) * px) / kmPx);
        gl.uniform3f(this.locBois.u_clair, ...rgb(encre.bois[0]));
        gl.uniform3f(this.locBois.u_fonce, ...rgb(encre.bois[1]));
        gl.uniform3f(this.locBois.u_bord, ...rgb(encre.bord));
        gl.uniform1f(this.locBois.u_kmPx, kmPx);
        gl.uniform1f(this.locBois.u_texel, ((x1 - x0) * px) / masque.canvas.width);
        gl.uniform1f(this.locBois.u_opacite, plein);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      gl.useProgram(this.prog);
      gl.uniformMatrix4fv(this.loc.u_matrix, false, m);
      gl.uniform4f(this.loc.u_centre, ...centre);
      gl.uniform2f(this.loc.u_ecran, w, h);
      gl.uniform1f(this.loc.u_temps, temps);
      gl.uniform1f(this.loc.u_sombre, this.sombre ? 1 : 0);
      gl.uniform3fv(this.loc.u_teintes, encre.classes.flatMap(rgb));
      gl.uniform3f(this.loc.u_vide, ...rgb(encre.vide));
      gl.uniform3f(this.loc.u_cheville, ...rgb(encre.cheville));
      const { bas, haut, t } = niveauxEn(kmPx);
      for (const [k, a] of bas === haut ? [[haut, 1]] : [[bas, 1 - t], [haut, t]]) {
        if (a <= 0) continue;
        const l = this.lot(gl, z, k);
        if (!l) continue;
        gl.useProgram(this.prog);
        gl.bindVertexArray(l.vao);
        gl.uniform1f(this.loc.u_pas, PAS[k] * kmPx);
        gl.uniform1f(this.loc.u_opacite, a);
        gl.uniform1i(this.loc.u_vise, l.rangs.get(this.vise ?? "") ?? -1);
        for (const ombre of [1, 0]) {
          gl.uniform1f(this.loc.u_ombre, ombre);
          gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, l.n);
        }
      }
    }
    gl.bindVertexArray(null);
    this.drawn = true;
    if (temps < 1) map.triggerRepaint();
  }
}
