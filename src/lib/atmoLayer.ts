// L'indice ATMO en jetons empilés, dessiné en direct sur la carte graphique (WebGL2). Les plaques sont posées
// à plat sur le sol ; les jetons montent vers le haut de l'écran, si bien que les piles se lisent en volume
// sans incliner la carte. Du fond vers l'avant : épaisseur des plaques, plaques, ombres, jetons.
import type { CustomLayerInterface, CustomRenderMethodInput, Map as MLMap } from "maplibre-gl";
import { type AtmoPol, centreMaille, couleurClasse, indexMailles, type Maille, pile } from "./atmoCarte.ts";
import { compileProgram, mercX, mercY } from "./flowLayer.ts";

/** En fraction de la largeur d'une maille */
const RAYON = 0.31;
const ETAGE = 0.29;
const ZOOM_PLEIN = 7.6; // au-delà, les piles grossissent bien moins vite que la carte : on lit le fond entre elles
const GROSSIT = 1.25;
const MONTE_MS = 800;
const PARTAGE_PX = 64; // de près, une maille se partage en quatre dès que ses filles gardent cette largeur

const VS_PLAQUE = `#version 300 es
precision highp float;
layout(location=0) in vec2 a_centre;
layout(location=1) in vec3 a_teinte;
uniform mat4 u_matrix;
uniform vec2 u_ecran;
uniform float u_rayon;
uniform float u_bas; // épaisseur, en pixels vers le bas de l'écran
out vec2 v_p;
flat out vec3 v_teinte;
void main() {
  v_p = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0) * 1.08;
  v_teinte = a_teinte;
  gl_Position = u_matrix * vec4(a_centre + vec2(v_p.x, -v_p.y) * u_rayon, 0.0, 1.0);
  gl_Position.y -= u_bas * 2.0 / u_ecran.y * gl_Position.w;
}`;
const FS_PLAQUE = `#version 300 es
precision highp float;
in vec2 v_p;
flat in vec3 v_teinte;
uniform float u_socle;
uniform float u_opacite;
uniform float u_sombre;
uniform float u_deca; // décalage du socle, en rayons
out vec4 o;
float hexa(vec2 p) { p = abs(p); return max(p.x, p.x * 0.5 + p.y * 0.8660254) - 0.8660254 * 0.965; }
void main() {
  float d = hexa(v_p);
  float px = max(fwidth(d), 1e-4);
  float a = clamp(0.5 - d / px, 0.0, 1.0) * u_opacite;
  // l'épaisseur ne se voit que sous la plaque, jamais à travers elle quand elle devient transparente
  if (u_socle > 0.5) a *= clamp(hexa(v_p - vec2(0.0, u_deca)) / px + 0.5, 0.0, 1.0);
  if (a <= 0.0) discard;
  vec3 c = v_teinte * mix(1.0, 0.8, u_sombre);
  // arête adoucie : claire au nord-ouest, sombre au sud-est
  float arete = smoothstep(-0.14, 0.0, d);
  c *= 1.0 + 0.16 * arete * dot(normalize(v_p + 1e-4), vec2(-0.7, 0.7));
  c *= mix(1.0, 0.55, u_socle);
  o = vec4(c * a, a);
}`;

const VS_JETON = `#version 300 es
precision highp float;
layout(location=0) in vec2 a_centre;
layout(location=1) in vec2 a_z;   // pied et tête, en étages
layout(location=2) in vec3 a_teinte;
layout(location=3) in float a_graine;
uniform mat4 u_matrix;
uniform vec2 u_ecran;
uniform vec2 u_taille; // rayon et étage, en pixels
uniform float u_monte;
uniform float u_recul;
uniform float u_ombre;
out vec2 v_p;
flat out vec3 v_teinte;
flat out vec4 v_forme; // rayon, pied, tête, premier de la pile
void main() {
  float g = clamp(u_monte * 1.7 - a_graine * 0.7, 0.0, 1.0);
  g = 1.0 - pow(1.0 - g, 3.0);
  gl_Position = u_matrix * vec4(a_centre, 0.0, 1.0);
  float k = min(1.6, u_recul / gl_Position.w); // carte inclinée : plus petits au loin
  float r = u_taille.x * k * g;
  vec2 z = a_z * u_taille.y * k * g;
  v_teinte = a_teinte;
  v_forme = vec4(r, z, a_z.x);
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  if (r < 0.2) { gl_Position = vec4(2.0, 2.0, 0.0, 1.0); return; }
  // l'ombre part du pied vers le sud-est, le jeton monte
  v_p = u_ombre > 0.5
    ? mix(vec2(-r - 2.0, -r - 2.0 - z.y * 0.45), vec2(r + 2.0 + z.y * 0.75, r + 2.0), q)
    : mix(vec2(-r - 1.0, z.x - r - 1.0), vec2(r + 1.0, z.y + r + 1.0), q);
  gl_Position.xy += v_p * 2.0 / u_ecran * gl_Position.w;
}`;
const FS_JETON = `#version 300 es
precision highp float;
in vec2 v_p;
flat in vec3 v_teinte;
flat in vec4 v_forme;
uniform float u_ombre;
uniform float u_sombre;
out vec4 o;
void main() {
  float r = v_forme.x, z0 = v_forme.y, z1 = v_forme.z;
  if (u_ombre > 0.5) {
    vec2 b = vec2(0.75, -0.45) * z1;
    float t = clamp(dot(v_p, b) / max(dot(b, b), 1e-4), 0.0, 1.0);
    float a = (1.0 - smoothstep(r * 0.7, r * 1.15 + 1.0, length(v_p - b * t))) * mix(0.30, 0.45, u_sombre);
    o = vec4(0.0, 0.0, 0.0, a);
    return;
  }
  // silhouette : le disque balayé du pied à la tête
  float bord = length(vec2(v_p.x, v_p.y - clamp(v_p.y, z0, z1))) - r;
  float a = clamp(0.5 - bord, 0.0, 1.0);
  if (a <= 0.0) discard;
  vec2 h = vec2(v_p.x, v_p.y - z1);
  float dt = length(h) - r;
  float dessus = clamp(0.5 - dt, 0.0, 1.0);
  float nx = clamp(v_p.x / r, -1.0, 1.0);
  // flanc : éclairé à l'ouest, assombri au pied et à la jonction avec le jeton du dessous
  float pied = v_p.y - (z0 - sqrt(max(r * r - v_p.x * v_p.x, 0.0)));
  vec3 flanc = v_teinte * (0.70 - 0.22 * nx - 0.12 * nx * nx) * mix(0.72, 1.0, smoothstep(0.0, 0.35 * r + 0.5, pied));
  // dessus : clair, avec un filet de lumière au nord-ouest
  float anneau = smoothstep(-0.30 * r - 0.5, -0.3, dt);
  vec3 haut = v_teinte * (1.02 + 0.05 * dot(h / r, vec2(-0.7, 0.7)));
  haut = mix(haut, haut + 0.30 * (1.0 - haut), anneau * smoothstep(-0.1, 0.9, dot(normalize(h + 1e-4), vec2(-0.7, 0.7))));
  haut *= 1.0 - 0.16 * anneau * smoothstep(0.0, 1.0, dot(normalize(h + 1e-4), vec2(0.7, -0.7)));
  vec3 c = mix(flanc, haut, dessus) * mix(1.0, 0.92, u_sombre);
  o = vec4(clamp(c, 0.0, 1.0) * a, a);
}`;

const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

type Prog = { p: WebGLProgram; loc: Record<string, WebGLUniformLocation | null> };

export class AtmoLayer implements CustomLayerInterface {
  readonly type = "custom" as const;
  readonly renderingMode = "2d" as const;
  readonly id: string;
  visible = false;
  drawn = false;
  private map: MLMap | null = null;
  private etat: "new" | "ok" | "failed" = "new";
  private plaque: Prog | null = null;
  private jeton: Prog | null = null;
  private vaos: (WebGLVertexArrayObject | null)[] = [];
  private vbos: (WebGLBuffer | null)[] = [];
  private mailles: Maille[] = [];
  private pas = 0;
  private trouver: ReturnType<typeof indexMailles> = () => null;
  private jetons = 0;
  private plaques = 0;
  private niveau = 0; // partages successifs des mailles
  private zone: [number, number, number, number] | null = null; // emprise Mercator des mailles partagées
  private sale = false;
  private cap = 0; // orientation pour laquelle les piles sont rangées du fond vers l'avant
  private debut = 0;
  private teintes: Record<AtmoPol, string> | null = null;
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
    for (const b of this.vbos) gl.deleteBuffer(b);
    for (const v of this.vaos) gl.deleteVertexArray(v);
    for (const p of [this.plaque, this.jeton]) if (p) gl.deleteProgram(p.p);
  }
  setVisible(v: boolean) {
    if (v === this.visible) return;
    this.visible = v;
    this.drawn = false;
    this.debut = performance.now();
    this.map?.triggerRepaint();
  }
  setMailles(m: Maille[], pas: number, teintes: Record<AtmoPol, string>) {
    this.mailles = m;
    this.pas = pas;
    this.teintes = teintes;
    this.trouver = indexMailles(m, pas);
    this.sale = true;
    this.debut = performance.now();
    this.map?.triggerRepaint();
  }
  /** La maille sous un point de la carte. */
  sous(lon: number, lat: number): Maille | null {
    return this.visible ? this.trouver(mercX(lon), mercY(lat)) : null;
  }

  private init(gl: WebGL2RenderingContext): boolean {
    const faire = (vs: string, fs: string, noms: string[]): Prog | null => {
      const p = compileProgram(gl, vs, fs);
      return p && { p, loc: Object.fromEntries(noms.map((n) => [n, gl.getUniformLocation(p, n)])) };
    };
    this.plaque = faire(VS_PLAQUE, FS_PLAQUE, ["u_matrix", "u_ecran", "u_rayon", "u_bas", "u_socle", "u_opacite", "u_sombre", "u_deca"]);
    this.jeton = faire(VS_JETON, FS_JETON, ["u_matrix", "u_ecran", "u_taille", "u_monte", "u_recul", "u_ombre", "u_sombre"]);
    if (!this.plaque || !this.jeton) return false;
    this.vaos = [gl.createVertexArray(), gl.createVertexArray()];
    this.vbos = [gl.createBuffer(), gl.createBuffer()];
    [[2, 3], [2, 2, 3, 1]].forEach((champs, k) => {
      gl.bindVertexArray(this.vaos[k]);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbos[k]);
      const pas = champs.reduce((a, b) => a + b, 0) * 4;
      let de = 0;
      champs.forEach((n, i) => {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, n, gl.FLOAT, false, pas, de);
        gl.vertexAttribDivisor(i, 1);
        de += n * 4;
      });
    });
    return true;
  }

  /** Mailles à dessiner : celles du fichier, ou de près leurs filles, deux fois plus fines à chaque partage,
   * dans la partie visible seulement. Une fille garde la valeur de sa mère : la donnée n'est pas plus fine. */
  private aDessiner(): Maille[] {
    if (!this.niveau || !this.zone) return this.mailles;
    const pas = this.pas / 2 ** this.niveau;
    const rang = (pas * Math.sqrt(3)) / 2;
    const [x0, y0, x1, y1] = this.zone;
    const out: Maille[] = [];
    for (let j = Math.ceil(y0 / rang); j <= y1 / rang; j++)
      for (let i = Math.floor(x0 / pas); i <= x1 / pas; i++) {
        const [x, y] = centreMaille(i, j, pas);
        const m = this.trouver(x, y);
        // au bord du pays, le centre le plus proche peut être trop loin
        if (m && Math.hypot(m.x - x, m.y - y) < this.pas * 0.578) out.push({ ...m, x, y });
      }
    return out;
  }
  /** Choisit le partage des mailles pour cette vue ; recharge si elle en sort. */
  private ajuster(map: MLMap, z: number) {
    const n = Math.max(0, Math.min(6, Math.floor(Math.log2((this.pas * 512 * 2 ** z) / PARTAGE_PX))));
    const b = map.getBounds();
    const v = [mercX(b.getWest()), mercY(b.getNorth()), mercX(b.getEast()), mercY(b.getSouth())] as const;
    const e = this.zone;
    if (n === this.niveau && (!n || (e && v[0] >= e[0] && v[1] >= e[1] && v[2] <= e[2] && v[3] <= e[3]))) return;
    const [mx, my] = [(v[2] - v[0]) * 0.3, (v[3] - v[1]) * 0.3];
    this.niveau = n;
    this.zone = [v[0] - mx, v[1] - my, v[2] + mx, v[3] + my];
    this.sale = true;
  }

  private charger(gl: WebGL2RenderingContext) {
    // du fond vers l'avant de l'écran : une pile cache celles de derrière
    const a = (this.cap * Math.PI) / 180;
    const [ux, uy] = [-Math.sin(a), Math.cos(a)];
    const m = [...this.aDessiner()].sort((p, q) => p.x * ux + p.y * uy - (q.x * ux + q.y * uy));
    const t = this.teintes!;
    const plaques: number[] = [];
    const jetons: number[] = [];
    m.forEach((c, i) => {
      plaques.push(c.x, c.y, ...rgb(couleurClasse(c.indice)));
      for (const j of pile(c)) jetons.push(c.x, c.y, j.z0, j.z1, ...rgb(j.pol === "chapeau" ? couleurClasse(j.classe) : t[j.pol]), (i * 0.618034) % 1);
    });
    this.jetons = jetons.length / 8;
    this.plaques = m.length;
    [plaques, jetons].forEach((d, k) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbos[k]);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.STATIC_DRAW);
    });
    this.sale = false;
  }

  render(gl: WebGL2RenderingContext, args: CustomRenderMethodInput) {
    const { map } = this;
    if (!this.visible || !map || !this.mailles.length || this.etat === "failed") return;
    if (this.etat === "new") {
      this.etat = this.init(gl) ? "ok" : "failed";
      if (this.etat === "failed") {
        this.onFail?.();
        return;
      }
    }
    const cap = Math.round(map.getBearing() / 15) * 15;
    if (cap !== this.cap) {
      this.cap = cap;
      this.sale = true;
    }
    const z = map.getZoom();
    this.ajuster(map, z);
    if (this.sale) this.charger(gl);
    const pasFin = this.pas / 2 ** this.niveau;

    const large = Math.min(this.pas * 512 * 2 ** Math.min(z, ZOOM_PLEIN) * GROSSIT ** Math.max(0, z - ZOOM_PLEIN), pasFin * 512 * 2 ** z);
    const calme = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const monte = calme ? 1 : Math.min(1, (performance.now() - this.debut) / MONTE_MS);
    const { clientWidth: w, clientHeight: h } = map.getCanvas();
    const mat = new Float32Array(args.defaultProjectionData.mainMatrix as ArrayLike<number>);
    const c = map.getCenter();
    const sombre = this.sombre ? 1 : 0;
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.STENCIL_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    const P = this.plaque!;
    gl.useProgram(P.p);
    gl.bindVertexArray(this.vaos[0]);
    gl.uniformMatrix4fv(P.loc.u_matrix, false, mat);
    gl.uniform2f(P.loc.u_ecran, w, h);
    gl.uniform1f(P.loc.u_rayon, pasFin / Math.sqrt(3));
    gl.uniform1f(P.loc.u_deca, (large * 0.13) / ((pasFin * 512 * 2 ** z) / Math.sqrt(3)));
    gl.uniform1f(P.loc.u_sombre, sombre);
    // de près, la plaque s'efface pour laisser lire les rues et les noms
    gl.uniform1f(P.loc.u_opacite, 1 - 0.5 * Math.max(0, Math.min(1, (z - 8) / 2)));
    for (const socle of [1, 0]) {
      gl.uniform1f(P.loc.u_socle, socle);
      gl.uniform1f(P.loc.u_bas, socle ? large * 0.13 : 0);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.plaques);
    }

    if (this.jetons) {
      const J = this.jeton!;
      gl.useProgram(J.p);
      gl.bindVertexArray(this.vaos[1]);
      gl.uniformMatrix4fv(J.loc.u_matrix, false, mat);
      gl.uniform2f(J.loc.u_ecran, w, h);
      gl.uniform2f(J.loc.u_taille, large * RAYON, large * ETAGE);
      gl.uniform1f(J.loc.u_monte, monte);
      gl.uniform1f(J.loc.u_recul, mat[3] * mercX(c.lng) + mat[7] * mercY(c.lat) + mat[15]);
      gl.uniform1f(J.loc.u_sombre, sombre);
      for (const ombre of [1, 0]) {
        gl.uniform1f(J.loc.u_ombre, ombre);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.jetons);
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.bindVertexArray(null);
    this.drawn = true;
    if (monte < 1) map.triggerRepaint();
  }
}
