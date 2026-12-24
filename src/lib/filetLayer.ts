// Le filet des navires, dessiné en direct sur la carte graphique (WebGL2) : des cordes à trois torons, leurs nœuds,
// leur ombre sur l'eau, et la ralingue à flotteurs qui suit la limite des eaux françaises. Net à tout zoom. En
// approchant, le filet se resserre deux fois : ses cordes s'affinent pendant qu'une nappe plus serrée pousse à leur
// place, jusqu'à une maille par case de l'inventaire (géométrie : filet.ts).
import type { CustomLayerInterface, CustomRenderMethodInput, Map as MLMap } from "maplibre-gl";
import { compileProgram, mercX, mercY } from "./flowLayer.ts";
import { type Filet, filetLoin, filetPres, rayonCorde } from "./filet.ts";
import { type NaviresData, PLACES, RAMPE, placeNavires } from "./navires.ts";

/** Les trois nappes, de la plus lâche à la plus serrée : épaisseur des cordes (km pour km), et zooms où l'une cède à la suivante */
const GROSSEURS = [2, 1, 0.42];
export const ZOOMS_SERRE: [number, number][] = [
  [5.9, 6.6],
  [7.1, 7.9],
];
const ZOOM_PLEIN = 8.6; // au-delà, les cordes ne grossissent presque plus
const GROSSIT = 1.22;
const LANCER_MS = 1500;
const FLOTTANTS = 12;

const VS = `#version 300 es
precision highp float;
precision highp int;
layout(location=0) in vec4 a_ab;    // les deux bouts, en Mercator
layout(location=1) in vec2 a_rayon; // en Mercator aussi
layout(location=2) in vec3 a_c0;
layout(location=3) in vec3 a_c1;
uniform mat4 u_matrix;
uniform vec2 u_ecran;
uniform vec3 u_ech;    // pixels par unité de rayon, rayon minimal en pixels, facteur d'apparition
uniform float u_lancer;
uniform float u_recul;
uniform int u_forme;   // 0 : corde, 1 : nœud, 2 : flotteur
uniform float u_ombre;
out vec2 v_p;
flat out vec4 v_f;     // rayons aux deux bouts, longueur en pixels
flat out vec3 v_c0;
flat out vec3 v_c1;
const vec2 COEUR = vec2(0.5066, 0.3535); // le milieu du pays : le filet s'ouvre depuis la terre
float ouvre(vec2 p) {
  float k = clamp(u_lancer * 1.75 - length(p - COEUR) / 0.036 * 0.75, 0.0, 1.0);
  return 1.0 - pow(1.0 - k, 3.0);
}
vec4 pose(vec2 p, float k) { return u_matrix * vec4(COEUR + (p - COEUR) * (0.88 + 0.12 * k), 0.0, 1.0); }
void main() {
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  float ka = ouvre(a_ab.xy), kb = u_forme == 0 ? ouvre(a_ab.zw) : ka;
  vec4 A = pose(a_ab.xy, ka), B = pose(a_ab.zw, kb);
  vec2 a = A.xy / A.w * u_ecran * 0.5, b = B.xy / B.w * u_ecran * 0.5;
  vec2 r = max(a_rayon * u_ech.x, vec2(u_ech.y)) * u_ech.z * vec2(ka, kb) * min(1.5, u_recul / A.w);
  v_c0 = a_c0;
  v_c1 = a_c1;
  vec2 d = b - a;
  float l = length(d);
  d = l > 1e-4 ? d / l : vec2(1.0, 0.0);
  vec2 n = vec2(-d.y, d.x);
  float R = max(r.x, r.y);
  gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
  if (R < 0.12 || A.w <= 0.0 || B.w <= 0.0) return;
  float haut = u_ombre * (R * 1.25 + 0.6); // la corde est tendue au-dessus de l'eau
  vec2 dec = vec2(0.72, -0.62) * haut;
  if (u_forme == 0) {
    v_f = vec4(r, l, R);
    v_p = vec2(q.x * l, (q.y * 2.0 - 1.0) * (R * 1.12 + 1.0 + haut * 0.35));
    vec2 s = a + d * v_p.x + n * v_p.y + dec;
    gl_Position = vec4(s / u_ecran * 2.0, 0.0, 1.0);
  } else {
    float bord = R * (u_forme == 1 ? 1.62 : 2.5) + 1.0 + haut * 0.35;
    v_f = vec4(R, atan(d.y, d.x), a_ab.x * 91234.5, R);
    v_p = (q * 2.0 - 1.0) * bord;
    gl_Position = vec4((a + v_p + dec) / u_ecran * 2.0, 0.0, 1.0);
  }
}`;

const FS = `#version 300 es
precision highp float;
precision highp int;
in vec2 v_p;
flat in vec4 v_f;
flat in vec3 v_c0;
flat in vec3 v_c1;
uniform int u_forme;
uniform float u_ombre;
uniform float u_sombre;
uniform vec3 u_rampe[6];
out vec4 o;
const float PLACES[6] = float[6](${PLACES.map((p) => p.toFixed(2)).join(", ")});
/** Couleur d'une corde ou d'un nœud : une place sur l'échelle (vert négatif), ou une couleur toute faite */
vec3 couleur(vec3 c) {
  if (c.g >= 0.0) return c;
  int i = 1;
  while (i < 5 && PLACES[i] < c.r) i++;
  return mix(u_rampe[i - 1], u_rampe[i], clamp((c.r - PLACES[i - 1]) / (PLACES[i] - PLACES[i - 1]), 0.0, 1.0));
}
const vec3 SOLEIL = normalize(vec3(-0.55, 0.52, 0.66));
vec3 eclaire(vec3 c, vec3 n, float creux) {
  float jour = max(dot(n, SOLEIL), 0.0);
  float ciel = 0.5 + 0.5 * n.z;
  c *= (0.42 + 0.34 * ciel + 0.62 * jour) * creux;
  return c + pow(max(dot(reflect(-SOLEIL, n), vec3(0.0, 0.0, 1.0)), 0.0), 14.0) * 0.16;
}
void ombre(float a) {
  a *= mix(0.32, 0.5, u_sombre);
  o = vec4(mix(vec3(0.10, 0.22, 0.26), vec3(0.0, 0.01, 0.03), u_sombre) * a, a);
}
void main() {
  if (u_forme == 0) {
    float t = clamp(v_p.x / max(v_f.z, 1e-3), 0.0, 1.0);
    float r = mix(v_f.x, v_f.y, t);
    if (r < 0.05) discard;
    float doux = u_ombre * (0.8 + r * 0.45);
    if (u_ombre > 0.5) {
      ombre((1.0 - smoothstep(r - doux * 0.5, r + doux, abs(v_p.y))) * min(1.0, r * 1.4));
      return;
    }
    // tours de toron depuis le bout : le pas suit le rayon, qui varie le long de la corde
    float dr = v_f.y - v_f.x;
    float tours = abs(dr) < 0.02 * v_f.w ? v_p.x / r : v_f.z * log(r / max(v_f.x, 1e-3)) / dr;
    float net = smoothstep(1.3, 3.2, r);
    float y = clamp(v_p.y / r, -1.0, 1.0);
    float th = asin(y);
    float u = fract(3.0 * (th / 6.2832 + tours / 5.5)) * 2.0 - 1.0; // place dans le toron, de -1 à 1
    float bombe = sqrt(max(0.0, 1.0 - u * u * 0.94));
    float rb = r * mix(1.0, 0.86 + 0.2 * bombe, net);
    float a = clamp(rb - abs(v_p.y) + 0.5, 0.0, 1.0) * min(1.0, r * 1.6);
    if (a <= 0.0) discard;
    vec3 n = vec3(-u * 0.55 * net, y * 0.92 + u * 0.38 * net, sqrt(max(0.0, 1.0 - y * y)) + 0.12);
    // le repère de la corde revient dans celui de l'écran
    vec2 d = normalize(vec2(dFdx(v_p.x), dFdy(v_p.x)));
    n = normalize(vec3(d * n.x + vec2(-d.y, d.x) * n.y, n.z));
    // les fibres, visibles seulement de très près
    float fibre = sin((u * 5.0 + th * 2.0) * 3.1416) * 0.05 * smoothstep(7.0, 16.0, r);
    vec3 c = eclaire(couleur(mix(v_c0, v_c1, t)), n, mix(1.0, 0.5 + 0.5 * bombe, net) + fibre);
    o = vec4(clamp(c, 0.0, 1.0) * a, a);
    return;
  }
  float r = v_f.x;
  if (u_forme == 1) {
    float R = r * 1.5;
    float l = length(v_p);
    if (u_ombre > 0.5) {
      ombre((1.0 - smoothstep(R * 0.7, R * 1.25 + 0.5, l)) * min(1.0, r * 1.4));
      return;
    }
    float g = v_f.z, net = smoothstep(1.6, 3.6, r);
    float ca = cos(g), sa = sin(g);
    vec2 p = mat2(ca, sa, -sa, ca) * v_p / R;
    float z = sqrt(max(0.0, 1.0 - dot(p, p)));
    // deux tours de corde croisés : celui du dessus passe en travers
    bool dessus = abs(p.y + 0.12 * p.x) < 0.42;
    float u = dessus ? (p.y + 0.12 * p.x) / 0.42 : fract((p.x * 0.96 - 0.1 * p.y) * 1.55 + 0.5) * 2.0 - 1.0;
    float toron = dessus ? p.x : p.y;
    float bombe = sqrt(max(0.0, 1.0 - u * u * 0.95));
    float strie = 0.5 + 0.5 * sin((toron * 7.0 + u * 1.6) * 3.1416);
    float a = clamp(R * mix(1.0, 0.95 + 0.06 * bombe, net) - l + 0.5, 0.0, 1.0) * min(1.0, r * 1.6);
    if (a <= 0.0) discard;
    vec2 pente = (dessus ? vec2(0.12, 1.0) : vec2(0.96, -0.1)) * u * 0.6 * net;
    vec2 m = p * 0.85 + pente;
    vec3 n = normalize(vec3(mat2(ca, -sa, sa, ca) * m, z + 0.15));
    float creux = mix(1.0, (0.52 + 0.48 * bombe) * (0.86 + 0.14 * strie) * (dessus ? 1.06 : 0.9), net);
    o = vec4(clamp(eclaire(couleur(v_c0), n, creux), 0.0, 1.0) * a, a);
    return;
  }
  // flotteur : un ellipsoïde verni, enfilé sur la ralingue
  float ca = cos(v_f.y), sa = sin(v_f.y);
  vec2 p = mat2(ca, -sa, sa, ca) * v_p / vec2(r * 2.3, r * 1.4);
  float l = length(p);
  if (u_ombre > 0.5) {
      ombre(1.0 - smoothstep(0.7, 1.35, l));
      return;
    }
  float a = clamp((1.0 - l) * r * 1.4 + 0.5, 0.0, 1.0);
  if (a <= 0.0) discard;
  float z = sqrt(max(0.0, 1.0 - l * l));
  vec3 n = normalize(vec3(mat2(ca, sa, -sa, ca) * (p * vec2(0.6, 1.0)), z + 0.05));
  vec3 c = eclaire(v_c0, n, 1.0);
  c = mix(c, vec3(1.0), smoothstep(0.93, 0.985, dot(n, normalize(SOLEIL + vec3(0.0, 0.0, 1.0)))) * 0.75);
  o = vec4(clamp(c, 0.0, 1.0) * a, a);
}`;

/** `niveau` : la nappe à laquelle il appartient ; null pour la ralingue, toujours là */
type Lot = { donnees: Float32Array; forme: 0 | 1 | 2; niveau: number | null; n: number; vbo?: WebGLBuffer | null };

const lisse = (a: number, b: number, z: number) => {
  const t = Math.max(0, Math.min(1, (z - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Points à intervalle régulier le long d'une ligne (Mercator), avec la direction */
function semer(ligne: [number, number][], pas: number) {
  const p = ligne.map(([lon, lat]) => [mercX(lon), mercY(lat)]);
  const semis: [number, number, number, number][] = [];
  let reste = pas / 2;
  for (let i = 1; i < p.length; i++) {
    const [dx, dy] = [p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]];
    const l = Math.hypot(dx, dy);
    for (; reste < l; reste += pas) semis.push([p[i - 1][0] + (dx * reste) / l, p[i - 1][1] + (dy * reste) / l, dx / l, dy / l]);
    reste -= l;
  }
  return semis;
}

export class FiletLayer implements CustomLayerInterface {
  readonly type = "custom" as const;
  readonly renderingMode = "2d" as const;
  readonly id: string;
  visible = false;
  drawn = false;
  state: "new" | "ok" | "failed" = "new";
  private map: MLMap | null = null;
  private prog: WebGLProgram | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private loc: Record<string, WebGLUniformLocation | null> = {};
  private lots: Lot[] = [];
  private perimes: Lot[] = [];
  private donnee: NaviresData | null = null;
  private debut = 0;
  private readonly sombre: boolean;
  private readonly onFail?: () => void;
  private readonly rampe: Float32Array;

  constructor(id: string, sombre: boolean, onFail?: () => void) {
    this.id = id;
    this.sombre = sombre;
    this.onFail = onFail;
    this.rampe = new Float32Array(RAMPE[sombre ? "sombre" : "papier"].flatMap((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)));
  }
  /** Nombre de cordes, de nœuds et de flotteurs */
  get count() {
    return this.lots.reduce((s, l) => s + l.n, 0);
  }
  onAdd(map: MLMap) {
    this.map = map;
  }
  onRemove(_map: MLMap, gl: WebGL2RenderingContext) {
    for (const l of [...this.lots, ...this.perimes]) if (l.vbo) gl.deleteBuffer(l.vbo);
    gl.deleteVertexArray(this.vao);
    gl.deleteProgram(this.prog);
  }
  setVisible(v: boolean) {
    if (v === this.visible) return;
    this.visible = v;
    this.drawn = false;
    if (v) this.lancer();
    this.map?.triggerRepaint();
  }
  private lancer() {
    this.debut = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : performance.now();
  }
  setDonnees(d: NaviresData) {
    if (d === this.donnee) return;
    this.donnee = d;
    this.perimes.push(...this.lots);
    const papier = !this.sombre;
    const teinte = (v: number) => [placeNavires(v), -1, 0];
    const nappe = (f: Filet, niveau: number): Lot[] => {
      // les cordes les plus chargées passent par-dessus
      const cordes = [...f.cordes].sort((a, b) => f.noeuds[a[0]].v + f.noeuds[a[1]].v - f.noeuds[b[0]].v - f.noeuds[b[1]].v);
      const noeuds = [...f.noeuds].sort((a, b) => a.v - b.v);
      const k = GROSSEURS[niveau];
      const C = new Float32Array(cordes.length * FLOTTANTS);
      cordes.forEach(([i, j], n) => {
        const [a, b] = [f.noeuds[i], f.noeuds[j]];
        C.set([a.x, a.y, b.x, b.y, rayonCorde(a.v) * a.km * k, rayonCorde(b.v) * b.km * k, ...teinte(a.v), ...teinte(b.v)], n * FLOTTANTS);
      });
      const N = new Float32Array(noeuds.length * FLOTTANTS);
      noeuds.forEach((a, n) => N.set([a.x, a.y, a.x, a.y, rayonCorde(a.v) * a.km * k, rayonCorde(a.v) * a.km * k, ...teinte(a.v), ...teinte(a.v)], n * FLOTTANTS));
      return [
        { donnees: C, forme: 0, niveau, n: cordes.length },
        { donnees: N, forme: 1, niveau, n: noeuds.length },
      ];
    };
    // la ralingue et ses flotteurs
    const blanc = papier ? [0.96, 0.94, 0.89] : [0.72, 0.76, 0.8];
    const orange = papier ? [0.95, 0.33, 0.11] : [0.98, 0.42, 0.16];
    const km = 1 / (40075 * Math.cos((46 * Math.PI) / 180));
    const L: number[] = [];
    for (const l of d.limite)
      for (let i = 1; i < l.length; i++) L.push(mercX(l[i - 1][0]), mercY(l[i - 1][1]), mercX(l[i][0]), mercY(l[i][1]), 0.62 * km, 0.62 * km, ...blanc, ...blanc);
    const flotteurs = (pas: number, k: number, niveau: number): Lot => {
      const p = d.limite.flatMap((l) => semer(l, pas * km));
      const F = new Float32Array(p.length * FLOTTANTS);
      p.forEach(([x, y, dx, dy], n) => F.set([x, y, x + dx * 1e-4, y + dy * 1e-4, 1.75 * km * k, 1.75 * km * k, ...orange, ...orange], n * FLOTTANTS));
      return { donnees: F, forme: 2, niveau, n: p.length };
    };
    this.lots = [
      { donnees: new Float32Array(L), forme: 0, niveau: null, n: L.length / FLOTTANTS },
      ...nappe(filetLoin(d, 2), 0),
      ...nappe(filetLoin(d, 1), 1),
      ...nappe(filetPres(d), 2),
      flotteurs(42, 1.7, 0),
      flotteurs(28, 1, 1),
      flotteurs(28 / 3, 0.5, 2),
    ];
    this.lancer();
    this.map?.triggerRepaint();
  }

  private init(gl: WebGL2RenderingContext) {
    this.prog = compileProgram(gl, VS, FS);
    if (!this.prog) return false;
    for (const u of ["u_matrix", "u_ecran", "u_ech", "u_lancer", "u_recul", "u_forme", "u_ombre", "u_sombre", "u_rampe"]) this.loc[u] = gl.getUniformLocation(this.prog, u);
    this.vao = gl.createVertexArray();
    return true;
  }

  render(gl: WebGL2RenderingContext, args: CustomRenderMethodInput) {
    const { map } = this;
    if (!this.visible || !map || !this.lots.length || this.state === "failed") return;
    if (this.state === "new") {
      this.state = this.init(gl) ? "ok" : "failed";
      if (this.state === "failed") {
        this.onFail?.();
        return;
      }
    }
    for (const l of this.perimes.splice(0)) if (l.vbo) gl.deleteBuffer(l.vbo);
    gl.bindVertexArray(this.vao);
    const z = map.getZoom();
    const [s0, s1] = ZOOMS_SERRE.map(([a, b]) => lisse(a, b, z));
    const parts = [1 - s0, s0 * (1 - s1), s1];
    const ech = 512 * 2 ** Math.min(z, ZOOM_PLEIN) * GROSSIT ** Math.max(0, z - ZOOM_PLEIN) * 1.2;
    const lancer = this.debut ? Math.min(1, (performance.now() - this.debut) / LANCER_MS) : 1;
    const { clientWidth: w, clientHeight: h } = map.getCanvas();
    const m = args.defaultProjectionData.mainMatrix as ArrayLike<number>;
    const c = map.getCenter();
    gl.useProgram(this.prog);
    gl.uniformMatrix4fv(this.loc.u_matrix, false, new Float32Array(m));
    gl.uniform1f(this.loc.u_recul, m[3] * mercX(c.lng) + m[7] * mercY(c.lat) + m[15]);
    gl.uniform2f(this.loc.u_ecran, w, h);
    gl.uniform1f(this.loc.u_lancer, lancer);
    gl.uniform1f(this.loc.u_sombre, this.sombre ? 1 : 0);
    gl.uniform3fv(this.loc.u_rampe, this.rampe);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.STENCIL_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    // toutes les ombres d'abord : elles tombent sur l'eau, pas sur les cordes voisines
    for (const ombre of [1, 0]) {
      gl.uniform1f(this.loc.u_ombre, ombre);
      for (const lot of this.lots) {
        const part = lot.niveau === null ? 1 : parts[lot.niveau];
        if (part <= 0.01) continue;
        if (!lot.vbo) {
          lot.vbo = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, lot.vbo);
          gl.bufferData(gl.ARRAY_BUFFER, lot.donnees, gl.STATIC_DRAW);
        } else gl.bindBuffer(gl.ARRAY_BUFFER, lot.vbo);
        [4, 2, 3, 3].reduce((pos, n, i) => {
          gl.enableVertexAttribArray(i);
          gl.vertexAttribPointer(i, n, gl.FLOAT, false, FLOTTANTS * 4, pos);
          gl.vertexAttribDivisor(i, 1);
          return pos + n * 4;
        }, 0);
        gl.uniform1i(this.loc.u_forme, lot.forme);
        gl.uniform3f(this.loc.u_ech, ech, 0.42, part);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, lot.n);
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.bindVertexArray(null);
    this.drawn = true;
    if (lancer < 1) map.triggerRepaint();
  }
}
