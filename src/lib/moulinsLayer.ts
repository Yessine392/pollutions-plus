// Les moulins à vent des pesticides dans l'air, dessinés en direct sur la carte graphique (WebGL2). Tiges, pales
// et moyeux sont des instances d'une même grille, pliée dans le vertex shader. Le pied d'une tige est au lieu exact ;
// la tête, en pixels, fait face au lecteur et s'écarte de ses voisines. Ordre : ombres, puis moulins du nord au sud.
import type { CustomLayerInterface, CustomRenderMethodInput, Map as MLMap } from "maplibre-gl";
import { compileProgram, mercX, mercY } from "./flowLayer.ts";
import { type LieuAir, LARGEUR, type Trio, dominanteAir, ecarter, enSemaines, moyenneAir, paleSous, somme, tige, unite } from "./moulins.ts";

const MONTE_MS = 1100;
const NR = 8; // pas le long d'une pale
const NS = 12; // pas dans sa largeur
const CHAMPS = [2, 2, 4, 2, 3]; // pied, tête, (genre, angle, largeur, longueur), bandes, teinte
const TOTAL = CHAMPS.reduce((a, b) => a + b, 0);
const TIGE = 0, PALE = 1, MOYEU = 2, ABSENT = 3, DISQUE = 4;

const VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 a_pied;
layout(location=1) in vec2 a_tete;   // du pied à la tête, en pixels, y vers le haut
layout(location=2) in vec4 a_forme;  // genre, angle, largeur (rad), longueur (px)
layout(location=3) in vec2 a_bandes; // fin des insecticides, fin des fongicides (en fraction de la longueur)
layout(location=4) in vec3 a_teinte;
layout(location=5) in vec2 a_rs;     // grille : r le long de la pale, s dans la largeur
uniform mat4 u_matrix;
uniform vec2 u_ecran;
uniform float u_monte;
uniform float u_recul;
uniform float u_ombre;
out vec2 v_rs;
flat out vec4 v_forme;
flat out vec2 v_bandes;
flat out vec3 v_teinte;
float contour(float s) { return 1.0 - 0.30 * pow(1.0 - s, 1.6); }
void main() {
  gl_Position = u_matrix * vec4(a_pied, 0.0, 1.0);
  float k = min(1.6, u_recul / gl_Position.w); // carte inclinée : plus petits au loin
  float g = 1.0 - pow(1.0 - u_monte, 3.0);
  float genre = a_forme.x, l = a_forme.w * k * g;
  vec2 tete = a_tete * k * g;
  v_rs = a_rs;
  v_forme = vec4(genre, a_forme.z, l, length(tete));
  v_bandes = a_bandes;
  v_teinte = a_teinte;
  vec2 p; // par rapport à la tête
  if (genre < 0.5) { // tige : du pied à la tête
    vec2 n = normalize(vec2(-tete.y, tete.x) + 1e-5);
    p = -tete * (1.0 - a_rs.x) + n * (a_rs.y - 0.5) * (l + 1.0);
  } else if (genre < 1.5) {
    float an = a_forme.y - (1.0 - g) * 2.4 + a_forme.z * (a_rs.y - 0.5); // en montant, le moulin finit son tour
    float r = a_rs.x * contour(a_rs.y) * l;
    p = r * vec2(sin(an), cos(an));
  } else if (genre > 2.5 && genre < 3.5) { // mois sans mesure : un brin gris
    float an = a_forme.y - (1.0 - g) * 2.4;
    p = vec2(sin(an), cos(an)) * a_rs.x * l + vec2(cos(an), -sin(an)) * (a_rs.y - 0.5) * 2.0;
  } else {
    float an = a_rs.y * 6.2831853;
    p = a_rs.x * (l + 1.0) * vec2(sin(an), cos(an));
  }
  vec2 o = tete + p;
  if (u_ombre > 0.5) o = vec2(o.x + o.y * 0.62, o.y * -0.34 + (genre < 0.5 ? 0.0 : p.y * 0.75));
  if (genre > 3.5) o = tete + p + (u_ombre > 0.5 ? vec2(1.5, -1.5) : vec2(0.0));
  gl_Position.xy += o * 2.0 / u_ecran * gl_Position.w;
}`;
const FS = `#version 300 es
precision highp float;
in vec2 v_rs;
flat in vec4 v_forme;
flat in vec2 v_bandes;
flat in vec3 v_teinte;
uniform float u_ombre;
uniform float u_sombre;
uniform vec3 u_teintes[3];
out vec4 o;
float contour(float s) { return 1.0 - 0.30 * pow(1.0 - s, 1.6); }
void main() {
  float genre = v_forme.x, l = v_forme.z, r = v_rs.x, s = v_rs.y;
  float bord; // distance au bord, en pixels, positive dedans
  vec3 c;
  if (genre < 0.5) {
    bord = min(s, 1.0 - s) * (l + 1.0);
    c = v_teinte * (0.75 + 0.5 * (1.0 - s));
  } else if (genre < 1.5) {
    float lim = contour(s) * l;
    bord = min(min(s, 1.0 - s) * v_forme.y * r * lim, (1.0 - r) * lim) + 0.15;
    // les bandes se lisent du centre vers la pointe, fondues sur un pixel
    float f = 0.7 / max(l, 1.0);
    c = mix(u_teintes[2], u_teintes[1], smoothstep(v_bandes.x - f, v_bandes.x + f, r));
    c = mix(c, u_teintes[0], smoothstep(v_bandes.y - f, v_bandes.y + f, r));
    // papier plié : le bord d'attaque se relève et prend la lumière
    float pli = s * s * s;
    c *= 0.86 + 0.10 * r;
    c += (1.0 - c) * 0.34 * pli * smoothstep(0.1, 0.9, r);
    c *= 1.0 - 0.16 * smoothstep(0.35, 0.0, s) * r;
  } else if (genre > 2.5 && genre < 3.5) {
    bord = min(s, 1.0 - s) * 2.0;
    c = v_teinte;
  } else {
    bord = (1.0 - r) * (l + 1.0);
    vec2 d = vec2(sin(s * 6.2831853), cos(s * 6.2831853)) * r;
    c = v_teinte * (genre > 3.5 ? 1.0 : 0.86 + 0.18 * dot(d, vec2(-0.7, 0.7)));
    if (genre > 3.5) c = mix(c, vec3(1.0 - u_sombre), 0.75 * smoothstep(2.2, 1.2, bord));
  }
  float a = clamp(bord, 0.0, 1.0);
  if (genre > 3.5) a *= 0.88;
  if (a <= 0.0) discard;
  if (u_ombre > 0.5) { o = vec4(0.0, 0.0, 0.0, a * mix(0.17, 0.32, u_sombre)); return; }
  o = vec4(clamp(c, 0.0, 1.0) * a, a);
}`;

const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
export type SousMoulin = { lieu: LieuAir; rang: number | null; semaines: boolean };

export class MoulinsLayer implements CustomLayerInterface {
  readonly type = "custom" as const;
  readonly renderingMode = "2d" as const;
  readonly id: string;
  visible = false;
  drawn = false;
  private map: MLMap | null = null;
  private etat: "new" | "ok" | "failed" = "new";
  private prog: WebGLProgram | null = null;
  private loc: Record<string, WebGLUniformLocation | null> = {};
  private vao: WebGLVertexArrayObject | null = null;
  private bufs: (WebGLBuffer | null)[] = [];
  private lieux: LieuAir[] = [];
  private pos: [number, number][] = [];
  private teintes: readonly string[] = [];
  private aPlat = false;
  private ecarts = new Map<number, [number, number][]>();
  private tetes: [number, number][] = []; // du pied à la tête, au dernier zoom dessiné
  private nb = 0;
  private zoomFait = -1;
  private debut = 0;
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
    for (const b of this.bufs) gl.deleteBuffer(b);
    gl.deleteVertexArray(this.vao);
    gl.deleteProgram(this.prog);
  }
  setVisible(v: boolean) {
    if (v === this.visible) return;
    this.visible = v;
    this.drawn = false;
    this.debut = performance.now();
    this.map?.triggerRepaint();
  }
  setLieux(lieux: LieuAir[], teintes: readonly string[], aPlat: boolean) {
    // du nord au sud : un moulin cache ceux de derrière
    this.lieux = [...lieux].sort((a, b) => b.lat - a.lat);
    this.pos = this.lieux.map((l) => [mercX(l.lon), mercY(l.lat)]);
    this.teintes = teintes;
    this.aPlat = aPlat;
    this.ecarts.clear();
    this.zoomFait = -1;
    this.debut = performance.now();
    this.map?.triggerRepaint();
  }

  /** Place (lon, lat) de chaque moyeu, là où l'on vise un moulin au clavier. */
  centres(): [number, number][] {
    const { map } = this;
    if (!this.visible || !map || !this.tetes.length) return [];
    return this.lieux.map((l, i) => {
      const p = map.project([l.lon, l.lat]);
      const c = map.unproject([p.x + this.tetes[i][0], p.y - this.tetes[i][1]]);
      return [c.lng, c.lat];
    });
  }

  /** Le moulin sous un point de l'écran, et la pale touchée ; le plus au sud d'abord, comme il est dessiné. */
  sous(p: { x: number; y: number }): SousMoulin | null {
    const { map } = this;
    if (!this.visible || !map || !this.tetes.length) return null;
    const z = map.getZoom();
    const k = unite(z);
    const semaines = enSemaines(z) > 0.5;
    let pied: SousMoulin | null = null;
    for (let i = this.lieux.length - 1; i >= 0; i--) {
      const lieu = this.lieux[i];
      const c = map.project([lieu.lon, lieu.lat]);
      const [x, y] = [p.x - c.x - this.tetes[i][0], c.y - p.y - this.tetes[i][1]];
      if (this.aPlat) {
        if (Math.hypot(x, y) <= this.rayon(lieu, k) + 3) return { lieu, rang: null, semaines: false };
        continue;
      }
      // le moyeu, puis une pale
      if (Math.hypot(x, y) < Math.max(6, 0.34 * k)) return { lieu, rang: null, semaines };
      const rang = paleSous(semaines ? lieu.sem : lieu.mois, x, y, k);
      if (rang !== null) return { lieu, rang, semaines };
      if (!pied && Math.hypot(x, y) < 13) pied = { lieu, rang: null, semaines };
    }
    return pied;
  }
  private rayon = (l: LieuAir, k: number) => Math.max(3.5, 0.62 * k * Math.sqrt(somme(moyenneAir(l))));

  private init(gl: WebGL2RenderingContext): boolean {
    this.prog = compileProgram(gl, VS, FS);
    if (!this.prog) return false;
    for (const n of ["u_matrix", "u_ecran", "u_monte", "u_recul", "u_ombre", "u_sombre", "u_teintes"]) this.loc[n] = gl.getUniformLocation(this.prog, n);
    this.vao = gl.createVertexArray();
    this.bufs = [gl.createBuffer(), gl.createBuffer(), gl.createBuffer()];
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bufs[0]);
    let de = 0;
    CHAMPS.forEach((n, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, TOTAL * 4, de);
      gl.vertexAttribDivisor(i, 1);
      de += n * 4;
    });
    const grille: number[] = [];
    const faces: number[] = [];
    for (let i = 0; i <= NR; i++) for (let j = 0; j <= NS; j++) grille.push(i / NR, j / NS);
    for (let i = 0; i < NR; i++)
      for (let j = 0; j < NS; j++) {
        const a = i * (NS + 1) + j;
        faces.push(a, a + 1, a + NS + 1, a + 1, a + NS + 2, a + NS + 1);
      }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bufs[1]);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(grille), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(CHAMPS.length);
    gl.vertexAttribPointer(CHAMPS.length, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.bufs[2]);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(faces), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return true;
  }

  /** Écarts calculés par demi-zoom et interpolés : les têtes glissent au lieu de sauter. */
  private ecart(z: number): [number, number][] {
    const lire = (n: number) => {
      const e = this.ecarts.get(n) ?? ecarter(this.lieux, this.pos, n / 2);
      this.ecarts.set(n, e);
      return e;
    };
    const n = Math.floor(z * 2);
    const t = z * 2 - n;
    const [a, b] = [lire(n), lire(n + 1)];
    return a.map(([x, y], i) => [x + (b[i][0] - x) * t, y + (b[i][1] - y) * t]);
  }

  private charger(gl: WebGL2RenderingContext, z: number) {
    const k = unite(z);
    const t = enSemaines(z);
    const e = this.aPlat ? null : this.ecart(z);
    const d: number[] = [];
    const bois = rgb(this.sombre ? "#a98f74" : "#7b5b3e");
    const gris = rgb(this.sombre ? "#69758a" : "#8a8f94");
    const blanc = rgb(this.sombre ? "#e8edf5" : "#ffffff");
    this.tetes = this.lieux.map((l, i) => (e ? [e[i][0], tige(l) * k - e[i][1]] : [0, 0]));
    this.lieux.forEach((l, i) => {
      const base = [...this.pos[i], ...this.tetes[i]];
      const poser = (genre: number, an: number, large: number, long: number, bandes: [number, number], c: number[]) => d.push(...base, genre, an, large, long, ...bandes, ...c);
      if (this.aPlat) {
        const m = moyenneAir(l);
        poser(DISQUE, 0, 0, this.rayon(l, k), [0, 0], somme(m) ? rgb(this.teintes[dominanteAir(m)]) : gris);
        return;
      }
      poser(TIGE, 0, 0, Math.max(1.1, 0.1 * k), [0, 0], bois);
      const pales = (vals: (Trio | null)[], part: number) => {
        if (part <= 0.01) return;
        const secteur = (2 * Math.PI) / vals.length;
        vals.forEach((v, m) => {
          if (!v) {
            if (vals.length === 12) poser(ABSENT, m * secteur, 0, 0.55 * k * part, [0, 0], gris);
            return;
          }
          const s = somme(v);
          if (s) poser(PALE, m * secteur, secteur * LARGEUR, k * Math.sqrt(s) * part, [Math.sqrt(v[2] / s), Math.sqrt((v[2] + v[1]) / s)], [0, 0, 0]);
        });
      };
      pales(l.mois, 1 - t);
      pales(l.sem, t);
      poser(MOYEU, 0, 0, Math.max(1.6, 0.15 * k), [0, 0], blanc);
    });
    this.nb = d.length / TOTAL;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bufs[0]);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.DYNAMIC_DRAW);
    this.zoomFait = z;
  }

  render(gl: WebGL2RenderingContext, args: CustomRenderMethodInput) {
    const { map } = this;
    if (!this.visible || !map || !this.lieux.length || this.etat === "failed") return;
    if (this.etat === "new") {
      this.etat = this.init(gl) ? "ok" : "failed";
      if (this.etat === "failed") {
        this.onFail?.();
        return;
      }
    }
    const z = map.getZoom();
    if (Math.abs(z - this.zoomFait) > 0.001) this.charger(gl, z);
    const calme = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const monte = calme ? 1 : Math.min(1, (performance.now() - this.debut) / MONTE_MS);
    const { clientWidth: w, clientHeight: h } = map.getCanvas();
    const mat = new Float32Array(args.defaultProjectionData.mainMatrix as ArrayLike<number>);
    const c = map.getCenter();
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.STENCIL_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this.prog);
    gl.bindVertexArray(this.vao);
    gl.uniformMatrix4fv(this.loc.u_matrix, false, mat);
    gl.uniform2f(this.loc.u_ecran, w, h);
    gl.uniform1f(this.loc.u_monte, monte);
    gl.uniform1f(this.loc.u_recul, mat[3] * mercX(c.lng) + mat[7] * mercY(c.lat) + mat[15]);
    gl.uniform1f(this.loc.u_sombre, this.sombre ? 1 : 0);
    gl.uniform3fv(this.loc.u_teintes, this.teintes.flatMap(rgb));
    for (const ombre of [1, 0]) {
      gl.uniform1f(this.loc.u_ombre, ombre);
      gl.drawElementsInstanced(gl.TRIANGLES, NR * NS * 6, gl.UNSIGNED_SHORT, 0, this.nb);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.bindVertexArray(null);
    this.drawn = true;
    if (monte < 1) map.triggerRepaint();
  }
}
