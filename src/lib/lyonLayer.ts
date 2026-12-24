// Lyon rue par rue, dessinée en direct sur la carte graphique (WebGL2) : le relief, les ponts et chaque immeuble à
// sa vraie hauteur. La pollution de la rue éclaire le bas des façades et s'éteint en montant, comme une braise.
// Repère de la scène : mètres autour du centre (lyon.ts). Le produit des matrices se fait en double précision ici,
// la carte graphique ne reçoit que des mètres : rien ne tremble de près.
import type { CustomLayerInterface, CustomRenderMethodInput, Map as MLMap } from "maplibre-gl";
import { compileProgram } from "./flowLayer.ts";
import { type Couche, COUCHES, type Grille, type LyonInfos, repereLyon, tableTeintes, valeurEn, type Ville } from "./lyon.ts";

const VAGUE_MS = 2400;
const FONDU_MS = 700;
const FORME_MS = 800;
const PAR_LOT = 256; // immeubles dessinés d'un coup, écartés ensemble hors de l'écran

const COMMUN = `
uniform vec4 u_emprise;   // ouest, sud, est, nord
uniform float u_vague;    // 0 : rien ; 1 : tout est levé
uniform float u_volume;   // 0 : à plat ; 1 : en 3D
float bord(vec2 p) { vec2 d = min(p - u_emprise.xy, u_emprise.zw - p); return smoothstep(0.0, 260.0, min(d.x, d.y)); }
// la vague part du sud-ouest
float leve(vec2 p) {
  vec2 q = (p - u_emprise.xy) / (u_emprise.zw - u_emprise.xy);
  return clamp(u_vague * 1.55 - (q.x + q.y) * 0.275, 0.0, 1.0);
}`;
const VS_SOL = `#version 300 es
precision highp float;
layout(location=0) in vec3 a_pos;   // mètres
layout(location=1) in vec3 a_norm;  // pente x, pente y, 1 sur un pont
uniform mat4 u_matrix;
${COMMUN}
out vec3 v_pos;
out vec3 v_norm;
out float v_leve;
void main() {
  v_leve = smoothstep(0.0, 0.7, leve(a_pos.xy));
  v_norm = vec3(a_norm.xy * u_volume, a_norm.z);
  v_pos = a_pos;
  gl_Position = u_matrix * vec4(a_pos.xy, a_pos.z * u_volume + a_norm.z * (1.0 - u_volume) * 0.4, 1.0);
}`;
const VS_IMMEUBLE = `#version 300 es
precision highp float;
layout(location=0) in vec4 a_pos;   // x et y en quarts de mètre, altitude et pied en décimètres
uniform mat4 u_matrix;
${COMMUN}
out vec3 v_pos;                     // position debout, pour l'orientation des murs
out float v_haut;                   // mètres au-dessus du pied
out float v_leve;
void main() {
  vec2 p = a_pos.xy * 0.25;
  float t = leve(p);
  float u = 1.0 - t;
  // un léger dépassement avant de se poser
  float k = t >= 1.0 ? 1.0 : 1.0 - u * u * u * (1.0 - 1.9 * t);
  v_leve = smoothstep(0.0, 0.35, t);
  float pied = a_pos.w * 0.1;
  v_haut = (a_pos.z - a_pos.w) * 0.1;
  float h = v_haut * k * bord(p);
  v_pos = vec3(p, pied + v_haut);
  // à plat, le toit reste juste au-dessus du sol : le plan de la ville garde ses contours
  gl_Position = u_matrix * vec4(p, mix(min(v_haut, 0.8), pied + h, u_volume), 1.0);
}`;
const FS = (immeuble: boolean) => `#version 300 es
precision highp float;
in vec3 v_pos;
in float v_leve;
${immeuble ? "in float v_haut;" : "in vec3 v_norm;"}
${COMMUN}
uniform sampler2D u_no2;
uniform sampler2D u_bruit;
uniform sampler2D u_masques; // eau, sols, ombre portée
uniform sampler2D u_teintes;
uniform int u_de;
uniform int u_vers;
uniform float u_mele;
uniform float u_sombre;
uniform float u_loin;     // 1 vue d'ensemble, 0 dans la rue
uniform float u_choisi;
uniform vec3 u_fond;
out vec4 o;
float champ(int c, vec2 uv) { return c == 0 ? texture(u_no2, uv).r : c == 1 ? texture(u_bruit, uv).r : texture(u_masques, uv).g; }
vec4 teinte(int c, vec2 uv) { return texture(u_teintes, vec2((champ(c, uv) * 255.0 + 0.5) / 256.0, (float(c) + 0.5) / 3.0)); }
vec4 pollution(vec2 p) {
  vec2 uv = vec2((p.x - u_emprise.x) / (u_emprise.z - u_emprise.x), (u_emprise.w - p.y) / (u_emprise.w - u_emprise.y));
  return mix(teinte(u_de, uv), teinte(u_vers, uv), u_mele);
}
const vec3 SOLEIL = vec3(-0.52, 0.45, 0.726);
void main() {
  vec2 uv = vec2((v_pos.x - u_emprise.x) / (u_emprise.z - u_emprise.x), (u_emprise.w - v_pos.y) / (u_emprise.w - u_emprise.y));
  float sols = u_de == 2 ? 1.0 - u_mele : 0.0;
  if (u_vers == 2) sols = max(sols, u_mele);
  vec3 c;
${
  immeuble
    ? `
  vec3 n = normalize(cross(dFdx(v_pos), dFdy(v_pos)));
  float toit = smoothstep(0.6, 0.8, abs(n.z));
  vec3 pierre = mix(vec3(0.965, 0.945, 0.905), vec3(0.235, 0.228, 0.262), u_sombre);
  // le mur regarde vers l'extérieur : c'est de ce côté que se trouve la rue
  vec2 dehors = length(n.xy) > 0.01 ? normalize(n.xy) : vec2(0.0);
  float face = dot(dehors, SOLEIL.xy);
  vec4 rue = pollution(v_pos.xy + dehors * 7.0);
  float etages = 1.0 - 0.12 * (1.0 - smoothstep(0.25, 0.7, fwidth(v_haut))) * smoothstep(0.72, 0.8, fract(v_haut / 3.1));
  vec3 mur = pierre * mix(0.80 + 0.20 * face, 0.55 + 0.25 * face, u_sombre) * etages;
  // la lueur monte de la rue ; de loin, elle prend plus de façade pour rester visible
  float monte = exp(-max(v_haut, 0.0) / mix(17.0, 26.0, u_loin)) * pow(rue.a, 0.75);
  vec3 eclaire = mix(rue.rgb * mix(0.92 + 0.08 * face, 1.05, u_sombre), rue.rgb * 1.12, 1.0 - u_sombre);
  mur = mix(mur, eclaire, clamp(monte * mix(0.9, 1.05, u_sombre), 0.0, 1.0));
  vec4 dessous = pollution(v_pos.xy);
  vec3 dalle = pierre * mix(1.0, 1.18, u_sombre);
  // vus de haut, les toits prennent un peu de la teinte de leur rue
  dalle = mix(dalle, dessous.rgb, dessous.a * (0.10 + 0.24 * u_loin + 0.35 * (1.0 - u_volume) + 0.25 * sols));
  c = mix(mur, dalle, toit);
  c = mix(c, mix(vec3(0.05, 0.42, 0.45), vec3(0.45, 0.95, 0.9), u_sombre), u_choisi * (0.55 + 0.25 * toit));`
    : `
  vec3 m = texture(u_masques, uv).rgb;
  float eau = smoothstep(0.35, 0.65, m.r) * (1.0 - v_norm.z);
  vec4 rue = pollution(v_pos.xy);
  c = rue.rgb;
  vec3 n = normalize(vec3(-v_norm.xy * 1.2, 1.0));
  c *= mix(1.0, clamp(dot(n, SOLEIL) / SOLEIL.z, mix(0.8, 0.6, u_sombre), 1.12), u_volume);
  c *= 1.0 - m.b * mix(0.20, 0.28, u_sombre) * (1.0 - 0.6 * rue.a) * mix(0.4, 1.0, u_volume) * (1.0 - v_norm.z);
  c = mix(c, c * 1.06 + 0.02, v_norm.z);
  vec3 fleuve = mix(vec3(0.70, 0.785, 0.80), vec3(0.075, 0.105, 0.155), u_sombre);
  c = mix(c, mix(fleuve, rue.rgb, rue.a * 0.16), eau);`
}
  float a = bord(v_pos.xy) * v_leve;
  ${immeuble ? "if (a < 0.02) discard;" : ""}
  o = vec4(mix(u_fond, c, a), 1.0);
}`;

const UNIFORMES = ["u_matrix", "u_emprise", "u_vague", "u_volume", "u_no2", "u_bruit", "u_masques", "u_teintes", "u_de", "u_vers", "u_mele", "u_sombre", "u_loin", "u_choisi", "u_fond"] as const;
type Prog = { p: WebGLProgram; l: Record<(typeof UNIFORMES)[number], WebGLUniformLocation | null> };

/** Relief et ponts en un seul maillage : position, pente, drapeau de pont. */
export function maillageSol(ville: Ville, infos: LyonInfos): { pts: Float32Array; tri: Uint32Array } {
  const { l, h, v } = ville.alt;
  const [o, , , n] = infos.emprise;
  const pas = infos.pas.sol;
  const sommets = infos.ponts.reduce((s, p) => s + (p.length - 1) / 3, 0);
  const segments = sommets - infos.ponts.length;
  const pts = new Float32Array((l * h + sommets * 2) * 6);
  const tri = new Uint32Array(((l - 1) * (h - 1) + segments) * 6);
  const z = (i: number, j: number) => v[Math.max(0, Math.min(h - 1, j)) * l + Math.max(0, Math.min(l - 1, i))] / 10;
  let [k, t] = [0, 0];
  for (let j = 0; j < h; j++)
    for (let i = 0; i < l; i++, k++) {
      pts.set([o + (i + 0.5) * pas, n - (j + 0.5) * pas, z(i, j), (z(i + 1, j) - z(i - 1, j)) / (2 * pas), (z(i, j - 1) - z(i, j + 1)) / (2 * pas), 0], k * 6);
      if (i === l - 1 || j === h - 1) continue;
      tri.set([k, k + l, k + 1, k + 1, k + l, k + l + 1], t);
      t += 6;
    }
  for (const p of infos.ponts)
    for (let q = 1; q < p.length; q += 3) {
      // en travers de la direction moyenne des deux tronçons : les joints ne bâillent pas
      const [av, ap] = [Math.max(1, q - 3), Math.min(p.length - 3, q + 3)];
      const d = Math.hypot(p[ap] - p[av], p[ap + 1] - p[av + 1]) || 1;
      const [ux, uy] = [((p[av + 1] - p[ap + 1]) / d) * (p[0] / 2), ((p[ap] - p[av]) / d) * (p[0] / 2)];
      // un pont est fait de tronçons séparés : chacun déborde un peu sur le suivant
      const bout = q === 1 ? -1.5 : q + 3 >= p.length ? 1.5 : 0;
      const [x, y, zp] = [p[q] + (bout * (p[ap] - p[av])) / d, p[q + 1] + (bout * (p[ap + 1] - p[av + 1])) / d, p[q + 2]];
      pts.set([x + ux, y + uy, zp, 0, 0, 1, x - ux, y - uy, zp, 0, 0, 1], k * 6);
      if (q + 3 < p.length) {
        tri.set([k, k + 1, k + 2, k + 2, k + 1, k + 3], t);
        t += 6;
      }
      k += 2;
    }
  return { pts, tri };
}

type Lot = { de: number; n: number; b: [number, number, number, number, number, number] };

export class LyonLayer implements CustomLayerInterface {
  readonly type = "custom" as const;
  readonly renderingMode = "3d" as const;
  readonly id = "lyon";
  /** 1 une fois la ville levée */
  vague = 0;
  /** 1 en 3D, 0 à plat */
  volume = 1;
  drawn = false;
  choisi = -1;
  /** distance de la caméra au centre de l'écran, dans l'unité du `w` de projeter() */
  recul = 1;
  private couche: Couche;
  private avantCouche: Couche;
  private mele = 1;
  private plat: boolean;
  private map: MLMap | null = null;
  private etat: "new" | "ok" | "failed" = "new";
  private sol: Prog | null = null;
  private bati: Prog | null = null;
  private vaos: (WebGLVertexArrayObject | null)[] = [];
  private tampons: (WebGLBuffer | null)[] = [];
  private textures: (WebGLTexture | null)[] = [];
  private nSol = 0;
  private lots: Lot[] = [];
  private matrice: Float64Array | null = null;
  private t = 0;
  private readonly repere: ReturnType<typeof repereLyon>;
  private readonly ville: Ville;
  private readonly infos: LyonInfos;
  private readonly sombre: boolean;
  private readonly fond: [number, number, number];
  private readonly onFail?: () => void;
  /** appelé après chaque image : les étiquettes suivent la ville */
  onImage?: () => void;

  constructor(ville: Ville, infos: LyonInfos, o: { sombre: boolean; fond: string; couche: Couche; plat: boolean; onFail?: () => void }) {
    this.ville = ville;
    this.infos = infos;
    this.repere = repereLyon(infos.centre);
    this.sombre = o.sombre;
    this.fond = [1, 3, 5].map((k) => parseInt(o.fond.slice(k, k + 2), 16) / 255) as [number, number, number];
    this.couche = this.avantCouche = o.couche;
    this.plat = o.plat;
    this.volume = o.plat ? 0 : 1;
    this.onFail = o.onFail;
  }
  onAdd(map: MLMap) {
    this.map = map;
  }
  onRemove(_map: MLMap, gl: WebGL2RenderingContext) {
    this.tampons.forEach((b) => gl.deleteBuffer(b));
    this.vaos.forEach((v) => gl.deleteVertexArray(v));
    this.textures.forEach((t) => gl.deleteTexture(t));
    for (const p of [this.sol, this.bati]) if (p) gl.deleteProgram(p.p);
    this.map = null;
  }
  setCouche(c: Couche) {
    if (c === this.couche) return;
    // un changement en plein fondu repart de la couche la plus visible
    if (this.mele >= 0.5) this.avantCouche = this.couche;
    this.couche = c;
    this.mele = 0;
    this.map?.triggerRepaint();
  }
  setPlat(v: boolean) {
    this.plat = v;
    this.map?.triggerRepaint();
  }
  setChoisi(i: number) {
    this.choisi = i;
    this.map?.triggerRepaint();
  }

  /** Altitude, en mètres, posée au niveau du plan de la carte : celle du quartier regardé, pour que la caméra ne passe pas sous une colline. */
  private niveau(map: MLMap): number {
    const { lng, lat } = map.getCenter();
    const [x, y] = this.repere.versLocal(lng, lat);
    let s = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) s += valeurEn(this.ville.alt, this.infos.emprise, x + i * 120, y + j * 120);
    const pres = Math.max(0, Math.min(1, (map.getZoom() - 13) / 2.5));
    return (170 + (s / 90 - 170) * pres) * this.volume;
  }
  private calculerMatrice(map: MLMap, m: ArrayLike<number>) {
    const { x0, y0, metre } = this.repere;
    const z0 = this.niveau(map) * metre;
    const r = new Float64Array(16);
    for (let l = 0; l < 4; l++) {
      r[l] = m[l] * metre;
      r[4 + l] = -m[4 + l] * metre;
      r[8 + l] = m[8 + l] * metre;
      r[12 + l] = m[l] * x0 + m[4 + l] * y0 - m[8 + l] * z0 + m[12 + l];
    }
    // profondeur à nous : celle de MapLibre coupe ce qui descend sous le plan de la carte
    const { lng, lat } = map.getCenter();
    const [cx, cy] = this.repere.versLocal(lng, lat);
    const loin = (this.recul = r[3] * cx + r[7] * cy + r[11] * this.niveau(map) + r[15]);
    const [pres, fin] = [loin * 0.03, loin * 24];
    const a = (fin + pres) / (fin - pres);
    for (let k = 0; k < 4; k++) r[k * 4 + 2] = r[k * 4 + 3] * a;
    r[14] -= (2 * fin * pres) / (fin - pres);
    this.matrice = r;
  }
  /** Position à l'écran d'un point de la ville (z en mètres d'altitude), ou null derrière la caméra. */
  projeter(x: number, y: number, z: number): { x: number; y: number; w: number } | null {
    const { map, matrice: m } = this;
    if (!map || !m) return null;
    const zz = z * this.volume;
    const w = m[3] * x + m[7] * y + m[11] * zz + m[15];
    if (w <= 0) return null;
    const { clientWidth: l, clientHeight: h } = map.getCanvas();
    return { x: (((m[0] * x + m[4] * y + m[8] * zz + m[12]) / w + 1) * l) / 2, y: ((1 - (m[1] * x + m[5] * y + m[9] * zz + m[13]) / w) * h) / 2, w };
  }
  /** Le regard qui passe par un pixel : de la caméra vers un point à l'altitude `bas`. */
  regard(px: number, py: number, bas: number): [number[], number[]] | null {
    const { map, matrice: m } = this;
    if (!map || !m) return null;
    const { clientWidth: l, clientHeight: h } = map.getCanvas();
    const [nx, ny] = [(px / l) * 2 - 1, 1 - (py / h) * 2];
    const en = (z: number) => {
      const [a, b, c, d] = [m[0] - nx * m[3], m[4] - nx * m[7], m[1] - ny * m[3], m[5] - ny * m[7]];
      const [e, f] = [-(m[8] - nx * m[11]) * z - (m[12] - nx * m[15]), -(m[9] - ny * m[11]) * z - (m[13] - ny * m[15])];
      const det = a * d - b * c;
      const [x, y] = [(e * d - b * f) / det, (a * f - e * c) / det];
      return { p: [x, y, z], w: m[3] * x + m[7] * y + m[11] * z + m[15] };
    };
    const [p0, p1] = [en(bas), en(bas + 50)];
    if (p0.w <= 0 || p0.w <= p1.w) return null;
    const t = p0.w / (p0.w - p1.w);
    return [p0.p.map((v, k) => v + (p1.p[k] - v) * t), p0.p];
  }

  private init(gl: WebGL2RenderingContext): boolean {
    const prog = (vs: string, fs: string): Prog | null => {
      const p = compileProgram(gl, vs, fs);
      return p && { p, l: Object.fromEntries(UNIFORMES.map((n) => [n, gl.getUniformLocation(p, n)])) as Prog["l"] };
    };
    this.sol = prog(VS_SOL, FS(false));
    this.bati = prog(VS_IMMEUBLE, FS(true));
    if (!this.sol || !this.bati) return false;
    const objet = (pts: ArrayBufferView, tri: Uint32Array, attributs: () => void) => {
      const vao = gl.createVertexArray();
      const [v, i] = [gl.createBuffer(), gl.createBuffer()];
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, v);
      gl.bufferData(gl.ARRAY_BUFFER, pts, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, i);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, tri, gl.STATIC_DRAW);
      attributs();
      gl.bindVertexArray(null);
      this.vaos.push(vao);
      this.tampons.push(v, i);
    };
    const m = maillageSol(this.ville, this.infos);
    this.nSol = m.tri.length;
    objet(m.pts, m.tri, () => {
      for (const k of [0, 1]) {
        gl.enableVertexAttribArray(k);
        gl.vertexAttribPointer(k, 3, gl.FLOAT, false, 24, k * 12);
      }
    });
    const { sommets, triangles, debuts, anneaux } = this.ville;
    objet(sommets, triangles, () => {
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 4, gl.SHORT, false, 0, 0);
    });
    for (let i = 0; i < anneaux.de.length; i += PAR_LOT) {
      const f = Math.min(anneaux.de.length, i + PAR_LOT);
      const b: Lot["b"] = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      for (let k = anneaux.de[i] * 4; k < anneaux.a[f - 1] * 4; k += 4) {
        const p = [sommets[k] / 4, sommets[k + 1] / 4, sommets[k + 2] / 10];
        for (let q = 0; q < 3; q++) {
          b[q] = Math.min(b[q], p[q]);
          b[q + 3] = Math.max(b[q + 3], p[q]);
        }
      }
      this.lots.push({ de: debuts[i], n: debuts[f] - debuts[i], b });
    }
    const image = (l: number, h: number, interne: number, format: number, d: Uint8Array, filtre: number) => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, interne, l, h, 0, format, gl.UNSIGNED_BYTE, d);
      for (const [q, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, filtre], [gl.TEXTURE_MAG_FILTER, filtre]]) gl.texParameteri(gl.TEXTURE_2D, q, v);
      this.textures.push(t);
    };
    // MapLibre laisse ses propres réglages d'envoi : lignes serrées, sans retournement ni prémultiplication
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.activeTexture(gl.TEXTURE0);
    const gris = (g: Grille<Uint8Array>) => image(g.l, g.h, gl.R8, gl.RED, g.v, gl.LINEAR);
    gris(this.ville.no2);
    gris(this.ville.bruit);
    const { eau, sols, ombre } = this.ville;
    const masques = new Uint8Array(eau.v.length * 3);
    for (let k = 0; k < eau.v.length; k++) masques.set([eau.v[k], sols.v[k], ombre.v[k]], k * 3);
    image(eau.l, eau.h, gl.RGB8, gl.RGB, masques, gl.LINEAR);
    image(256, COUCHES.length, gl.RGBA8, gl.RGBA, tableTeintes(!this.sombre), gl.LINEAR);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    return true;
  }

  private visible({ b }: Lot): boolean {
    const m = this.matrice!;
    const hors = [0, 0, 0, 0, 0];
    for (let k = 0; k < 8; k++) {
      const [x, y, z] = [b[k & 1 ? 3 : 0], b[k & 2 ? 4 : 1], b[k & 4 ? 5 : 2] * this.volume];
      const [X, Y, W] = [0, 1, 3].map((l) => m[l] * x + m[4 + l] * y + m[8 + l] * z + m[12 + l]);
      if (X < -W) hors[0]++;
      if (X > W) hors[1]++;
      if (Y < -W) hors[2]++;
      if (Y > W) hors[3]++;
      if (W < 0) hors[4]++;
    }
    return !hors.includes(8);
  }

  render(gl: WebGL2RenderingContext, args: CustomRenderMethodInput) {
    const { map } = this;
    if (!map || this.etat === "failed") return;
    if (this.etat === "new") {
      this.etat = this.init(gl) ? "ok" : "failed";
      if (this.etat === "failed") {
        this.onFail?.();
        return;
      }
    }
    const t = performance.now();
    const calme = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // une image lente (chargement, onglet caché) ne fait pas sauter l'animation
    const dt = calme ? Infinity : this.t ? Math.min(60, t - this.t) : 0;
    this.t = t;
    const vers = (v: number, but: number, ms: number) => (but > v ? Math.min(but, v + dt / ms) : Math.max(but, v - dt / ms));
    this.vague = vers(this.vague, 1, VAGUE_MS);
    this.mele = vers(this.mele, 1, FONDU_MS);
    this.volume = vers(this.volume, this.plat ? 0 : 1, FORME_MS);
    this.calculerMatrice(map, args.defaultProjectionData.mainMatrix as ArrayLike<number>);

    gl.disable(gl.STENCIL_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.depthRange(0, 1);
    gl.depthFunc(gl.LEQUAL);
    this.textures.forEach((x, k) => {
      gl.activeTexture(gl.TEXTURE0 + k);
      gl.bindTexture(gl.TEXTURE_2D, x);
    });
    const m = new Float32Array(this.matrice!);
    const loin = Math.max(0, Math.min(1, (15.6 - map.getZoom()) / 2.4));
    const rang = (c: Couche) => COUCHES.findIndex((x) => x.id === c);
    const poser = ({ p, l }: Prog) => {
      gl.useProgram(p);
      gl.uniformMatrix4fv(l.u_matrix, false, m);
      gl.uniform4fv(l.u_emprise, this.infos.emprise);
      gl.uniform1f(l.u_vague, this.vague);
      gl.uniform1f(l.u_volume, this.volume);
      gl.uniform1i(l.u_no2, 0);
      gl.uniform1i(l.u_bruit, 1);
      gl.uniform1i(l.u_masques, 2);
      gl.uniform1i(l.u_teintes, 3);
      gl.uniform1i(l.u_de, rang(this.avantCouche));
      gl.uniform1i(l.u_vers, rang(this.couche));
      gl.uniform1f(l.u_mele, this.mele * this.mele * (3 - 2 * this.mele));
      gl.uniform1f(l.u_sombre, this.sombre ? 1 : 0);
      gl.uniform1f(l.u_loin, loin);
      gl.uniform1f(l.u_choisi, 0);
      gl.uniform3fv(l.u_fond, this.fond);
    };
    poser(this.sol!);
    gl.bindVertexArray(this.vaos[0]);
    gl.drawElements(gl.TRIANGLES, this.nSol, gl.UNSIGNED_INT, 0);
    poser(this.bati!);
    gl.bindVertexArray(this.vaos[1]);
    for (const l of this.lots) if (this.visible(l)) gl.drawElements(gl.TRIANGLES, l.n, gl.UNSIGNED_INT, l.de * 4);
    if (this.choisi >= 0) {
      const { debuts } = this.ville;
      gl.uniform1f(this.bati!.l.u_choisi, 1);
      gl.drawElements(gl.TRIANGLES, debuts[this.choisi + 1] - debuts[this.choisi], gl.UNSIGNED_INT, debuts[this.choisi] * 4);
    }
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
    this.drawn = true;
    this.onImage?.();
    if (this.vague < 1 || this.mele < 1 || this.volume !== (this.plat ? 0 : 1)) map.triggerRepaint();
    else this.t = 0;
  }
}
