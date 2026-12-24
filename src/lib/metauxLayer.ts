// « Le métal dans la terre », dessiné en direct sur la carte graphique (WebGL2) : un sol craquelé en plaques de
// 16 km, une par prélèvement, et le métal coulé dans chacune. Brillant : au-dessus de l'ordinaire de la région.
//
// Trois passes hors écran : la hauteur du sol, celle du métal (la plus haute l'emporte là où deux coulées se
// touchent), puis l'éclairage, qui lit les deux. L'image obtenue est posée sur la carte et resservie tant que
// l'on se déplace dans son emprise ; elle est refaite, nette, dès que l'échelle change. De près, le sol
// s'éclaircit pour laisser lire la carte et le métal reste. Tailles et placement : metaux.ts.
import type { CustomLayerInterface, CustomRenderMethodInput, Map as MLMap } from "maplibre-gl";
import { compileProgram, mercX, mercY } from "./flowLayer.ts";
import { textureMasque, type MasqueFrance } from "./franceMask.ts";
import { type Coulee, grille, pxParKm } from "./metaux.ts";

type RGB = [number, number, number];
const N = 32; // carreaux du maillage qui porte les coordonnées de la grille : courbure négligeable entre deux
const GX = 80; // emprise de la grille RMQS, en mailles
const GY = 180;
const MARGE = 0.12; // dépassement de l'image autour de l'écran, de chaque côté
const VAGUE_MS = 1100; // le temps que la vague traverse le pays
const POUSSE_MS = 750; // puis qu'une coulée prenne sa taille

const VS_SOL = `#version 300 es
precision highp float;
layout(location=0) in vec4 a_v; // place dans l'image (0 à 1), grille par rapport à u_base
out vec2 v_uv;
out vec2 v_g;
void main() { v_uv = a_v.xy; v_g = a_v.zw; gl_Position = vec4(a_v.xy * 2.0 - 1.0, 0.0, 1.0); }`;

// Hauteurs en km. Sortie : hauteur, distance à la fente, plaque mesurée (0 ou 1), pays (0 à 1)
const FS_SOL = `#version 300 es
precision highp float;
in vec2 v_uv;
in vec2 v_g;
uniform ivec2 u_base;
uniform float u_maille; // taille d'une maille à l'écran, en pixels de l'image
uniform sampler2D u_presence;
uniform sampler2D u_mask;
uniform vec4 u_pays; // place de l'image dans le masque
out vec4 o;
float h2(ivec2 p) {
  uvec2 q = uvec2(p) * uvec2(1597334673u, 3812015801u);
  uint n = (q.x ^ q.y) * 1597334673u;
  n ^= n >> 15; n *= 2246822519u; n ^= n >> 13;
  return float(n & 0xffffffu) / 16777215.0;
}
// bruit ancré au terrain : f motifs par maille, entier, pour rester juste loin de l'origine
float bruit(int f, int graine) {
  vec2 p = v_g * float(f);
  vec2 i = floor(p), t = p - i;
  t = t * t * (3.0 - 2.0 * t);
  ivec2 c = ivec2(i) + u_base * f + graine * 7919;
  return mix(mix(h2(c), h2(c + ivec2(1, 0)), t.x), mix(h2(c + ivec2(0, 1)), h2(c + ivec2(1, 1)), t.x), t.y) - 0.5;
}
void main() {
  // bord des plaques ondulé, puis distance à la fente entre deux mailles
  vec2 onde = 0.34 * vec2(bruit(2, 1), bruit(2, 2)) + 0.17 * vec2(bruit(5, 3), bruit(5, 4)) + 0.07 * vec2(bruit(13, 5), bruit(13, 6));
  vec2 g = v_g + onde;
  vec2 c = floor(g + 0.5);
  vec2 d = abs(g - c);
  float bord = (0.5 - max(d.x, d.y)) * 16.0;
  ivec2 m = ivec2(c) + u_base;
  float la = all(greaterThanEqual(m, ivec2(0))) && all(lessThan(m, ivec2(${GX}, ${GY}))) ? texelFetch(u_presence, m, 0).r : 0.0;
  // grain : les motifs plus fins qu'un pixel et demi s'effacent au lieu de scintiller
  float grain = 0.0, am = 0.42;
  int f = 9;
  for (int k = 0; k < 7; k++) {
    float net = smoothstep(1.5, 4.0, u_maille / float(f));
    if (net > 0.0) grain += am * net * bruit(f, 20 + k);
    f *= 2; am *= 0.55;
  }
  float px = 16.0 / u_maille;
  float fente = smoothstep(0.22, max(0.85, 0.22 + px * 1.2), bord);
  float h = la > 0.5
    ? -2.2 + fente * (2.2 + 0.8 * exp(-max(bord - 0.7, 0.0) / 1.6) + grain + 0.5 * bruit(3, 40))
    : -0.7 + 0.5 * grain;
  vec2 q = mix(u_pays.xy, u_pays.zw, v_uv);
  float pays = all(greaterThan(q, vec2(0.0))) && all(lessThan(q, vec2(1.0))) ? texture(u_mask, q).r : 0.0;
  o = vec4(h, bord, la, pays);
}`;

const VS_METAL = `#version 300 es
precision highp float;
layout(location=0) in vec4 a_c; // place dans l'image (0 à 1), rayon en km, brillant
layout(location=1) in vec2 a_g; // graine, croissance
uniform vec2 u_kmuv; // un km dans l'image
out vec2 v_p;
flat out vec3 v_f;
void main() {
  float r = a_c.z * a_g.y;
  v_p = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0) * (r * 1.4 + 2.0);
  v_f = vec3(r, a_c.w, a_g.x);
  gl_Position = r < 0.02 ? vec4(2.0, 2.0, 0.0, 1.0) : vec4((a_c.xy + v_p * u_kmuv) * 2.0 - 1.0, 0.0, 1.0);
}`;
// Sortie : hauteur, hauteur si brillant, proximité du bord vue du sol (fusion par maximum)
const FS_METAL = `#version 300 es
precision highp float;
in vec2 v_p;
flat in vec3 v_f;
out vec4 o;
void main() {
  float r = v_f.x, t = atan(v_p.y, v_p.x), rho = 1.0, aire = 1.0;
  const float A[5] = float[5](0.10, 0.075, 0.05, 0.03, 0.02);
  for (int n = 0; n < 5; n++) {
    float a = A[n] * (0.5 + 0.7 * fract(v_f.z * (3.7 + float(n) * 5.3)));
    rho += a * cos(float(n + 2) * t + 6.2832 * fract(v_f.z * (17.1 + float(n) * 11.9)));
    aire += a * a * 0.5;
  }
  float bord = r * rho / sqrt(aire); // contour irrégulier, aire conservée
  float d = length(v_p);
  float u = d / bord;
  float h = u < 1.0 ? (0.35 + (0.75 + 0.13 * r) * mix(1.0, 1.25, v_f.y) * sqrt(1.0 - pow(u, 2.2))) * smoothstep(0.0, 0.5, r) : 0.0;
  // surface martelée, à l'échelle de la coulée
  vec2 q = v_p / max(r, 0.5) * 3.1 + v_f.z * 50.0;
  h *= 1.0 + 0.022 * (sin(q.x * 1.7 + sin(q.y * 2.3)) + sin(q.y * 2.1 + 1.3 * sin(q.x * 1.3 + 2.0))) * smoothstep(1.0, 0.6, u);
  o = vec4(h, h * v_f.y, exp(-max(d - bord, 0.0) / 0.6), 1.0);
}`;

const VS_PLEIN = `#version 300 es
out vec2 v_uv;
void main() { v_uv = vec2(gl_VertexID & 1, gl_VertexID >> 1); gl_Position = vec4(v_uv * 2.0 - 1.0, 0.0, 1.0); }`;
const FS_LUMIERE = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform highp sampler2D u_sol;
uniform highp sampler2D u_metal;
uniform vec2 u_texel;
uniform float u_px;      // pixels de l'image par km de relief
uniform float u_voile;   // opacité du sol
uniform float u_sombre;
uniform vec3 u_vif;
uniform vec3 u_terne;
uniform vec3 u_front;    // avancée de la vague : direction, puis position
out vec4 o;
const vec3 SOLEIL = normalize(vec3(-0.555, 0.616, 0.56));
float pays(vec2 p) { return smoothstep(0.42, 0.58, texture(u_sol, p).a); }
float haut(vec2 p) {
  vec4 s = texture(u_sol, p);
  float m = texture(u_metal, p).r;
  float sol = mix(-3.0, s.r * u_voile, smoothstep(0.42, 0.58, s.a)); // de près, le relief du sol se retire avec lui
  return m > 0.02 ? max(m, sol) : sol;
}
vec3 lin(vec3 c) { return pow(c, vec3(2.2)); }
// ciel en bandes, pour que le métal ait quelque chose à refléter
float ciel(vec3 r) {
  float d = dot(r, normalize(vec3(-0.55, 0.55, 0.63)));
  float v = mix(0.03, 0.20, smoothstep(-0.35, 0.30, d));
  v = mix(v, 0.62, smoothstep(0.25, 0.75, d));
  return mix(v, 1.9, smoothstep(0.84, 0.97, d));
}
void main() {
  vec4 s = texture(u_sol, v_uv);
  vec4 m = texture(u_metal, v_uv);
  float terre = smoothstep(0.42, 0.58, s.a);
  float metal = smoothstep(0.0, 0.3, m.r);
  float h = haut(v_uv);
  vec2 e = u_texel;
  vec3 n = normalize(vec3(
    (haut(v_uv - vec2(e.x, 0.0)) - haut(v_uv + vec2(e.x, 0.0))) * u_px * 0.5,
    (haut(v_uv - vec2(0.0, e.y)) - haut(v_uv + vec2(0.0, e.y))) * u_px * 0.5, 1.0));
  // ombre portée : marche vers le soleil, jusqu'à la hauteur des plus grosses coulées
  float ombre = 0.0;
  float base = metal > 0.5 ? h : (terre > 0.5 ? h : -2.2);
  float pente = SOLEIL.z / length(SOLEIL.xy);
  float loin = max(3.0, 4.2 * u_px / pente);
  vec2 dir = normalize(SOLEIL.xy) * u_texel;
  for (int i = 1; i <= 18; i++) {
    float t = loin * pow(float(i) / 18.0, 1.5);
    float dh = haut(v_uv + dir * t) - base - t * pente / u_px;
    ombre = max(ombre, smoothstep(0.0, 0.22 + 0.05 * t / u_px, dh));
  }
  float front = clamp((u_front.z - dot(v_uv, u_front.xy)) * 7.0, 0.0, 1.0);
  float jour = max(dot(n, SOLEIL), 0.0) * (1.0 - ombre);

  // la terre
  float ton = clamp(0.5 + s.r * 0.34, 0.0, 1.0);
  vec3 c = mix(lin(mix(vec3(0.69, 0.549, 0.424), vec3(0.25, 0.195, 0.165), u_sombre)), lin(mix(vec3(0.878, 0.765, 0.627), vec3(0.43, 0.345, 0.29), u_sombre)), ton);
  c = mix(lin(mix(vec3(0.85, 0.796, 0.698), vec3(0.17, 0.16, 0.18), u_sombre)), c, s.b);
  float creux = s.b * (1.0 - smoothstep(0.1, 0.9, s.g));
  c *= 1.0 - 0.72 * creux;
  c *= 1.0 - 0.45 * m.b * (1.0 - metal);
  c *= 0.42 + 1.12 * jour;
  // le métal : presque tout vient du reflet
  float vif = step(m.r * 0.985, m.g);
  vec3 r = reflect(vec3(0.0, 0.0, -1.0), n);
  vec3 teinte = lin(mix(u_terne, u_vif, vif));
  float eclat = ciel(r) * (1.0 - 0.45 * ombre);
  float reflet = pow(max(dot(r, SOLEIL), 0.0), mix(14.0, 46.0, vif)) * (1.0 - ombre);
  vec3 cm = teinte * (mix(0.34, 0.20, vif) + mix(0.62, 0.95, vif) * eclat + 0.34 * jour) + mix(teinte, vec3(1.0), 0.55) * reflet * mix(0.30, 0.95, vif);
  cm = 1.12 * (1.0 - exp(-1.05 * cm)); // les reflets forts gardent leur modelé
  c = mix(c, cm, metal);

  float voile = mix(u_voile, min(1.0, u_voile * 1.2), creux);
  float a = max(terre * voile * front, metal);
  // sur la mer et sous le sol éclairci, seule l'ombre reste
  float noir = ombre * mix(0.30, 0.55, u_sombre) * (1.0 - a) * mix(1.0, front, terre);
  o = vec4(pow(min(c, vec3(1.0)), vec3(1.0 / 2.2)) * a, a + noir);
}`;

const VS_POSE = `#version 300 es
uniform vec4 u_coins[4];
out vec2 v_uv;
void main() { v_uv = vec2(gl_VertexID & 1, gl_VertexID >> 1); gl_Position = u_coins[gl_VertexID]; }`;
const FS_POSE = `#version 300 es
precision mediump float;
in vec2 v_uv;
uniform sampler2D u_image;
out vec4 o;
void main() { o = texture(u_image, v_uv); }`;

const rgb = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as RGB;
/** Avancée de la vague au passage d'un point (Mercator) : de la Bretagne à la Corse, 0 à 1. */
const avance = (x: number, y: number) => Math.max(0, Math.min(1, (x - mercX(-5.2)) / 0.041 / 2 + (y - mercY(51.1)) / 0.041 / 2));
const lisse = (t: number) => 1 - (1 - Math.max(0, Math.min(1, t))) ** 3;

type Vue = { x0: number; y0: number; x1: number; y1: number; zoom: number };

export class MetauxLayer implements CustomLayerInterface {
  readonly type = "custom" as const;
  readonly renderingMode = "2d" as const;
  readonly id: string;
  visible = false;
  drawn = false;
  state: "new" | "ok" | "failed" = "new";
  private map: MLMap | null = null;
  private readonly sombre: boolean;
  private readonly onFail?: () => void;
  private liste: Coulee[] = [];
  private teintes: [RGB, RGB] = [
    [1, 1, 1],
    [0, 0, 0],
  ];
  private masque: MasqueFrance | null = null;
  private masqueNeuf = false;
  private neuf = false; // liste changée : textures à refaire
  private debut = 0; // début de la croissance du métal
  private debutSol = 0;
  private aFaire = true;
  private nette = false; // l'image en place est à la pleine finesse
  private vue: Vue | null = null;
  private taille: [number, number] = [0, 0];
  private progs: Record<string, WebGLProgram> = {};
  private loc: Record<string, WebGLUniformLocation | null> = {};
  private tex: Record<string, WebGLTexture | null> = {};
  private fbo: WebGLFramebuffer | null = null;
  private tampons: Record<string, WebGLBuffer | null> = {};
  private vaos: Record<string, WebGLVertexArrayObject | null> = {};

  constructor(id: string, sombre: boolean, onFail?: () => void) {
    this.id = id;
    this.sombre = sombre;
    this.onFail = onFail;
  }
  get count() {
    return this.liste.length;
  }
  onAdd(map: MLMap) {
    this.map = map;
  }
  onRemove(_map: MLMap, gl: WebGL2RenderingContext) {
    for (const p of Object.values(this.progs)) gl.deleteProgram(p);
    for (const t of Object.values(this.tex)) gl.deleteTexture(t);
    for (const b of Object.values(this.tampons)) gl.deleteBuffer(b);
    for (const v of Object.values(this.vaos)) gl.deleteVertexArray(v);
    gl.deleteFramebuffer(this.fbo);
  }
  setVisible(v: boolean) {
    if (v === this.visible) return;
    this.visible = v;
    this.drawn = false;
    if (v) this.lancer(true);
    this.map?.triggerRepaint();
  }
  setMasque(m: MasqueFrance | null) {
    if (m === this.masque) return;
    this.masque = m;
    this.masqueNeuf = true;
    this.aFaire = true;
    this.map?.triggerRepaint();
  }
  /** Coulées d'un métal : le sol reste, le nouveau métal y pousse en vague. */
  setCoulees(l: Coulee[], vif: string, terne: string) {
    this.liste = l;
    this.teintes = [rgb(vif), rgb(terne)];
    this.neuf = true;
    this.lancer(false);
    this.map?.triggerRepaint();
  }
  private lancer(sol: boolean) {
    const t = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? -1e9 : performance.now();
    this.debut = t;
    if (sol) this.debutSol = t;
    this.aFaire = true;
  }

  private init(gl: WebGL2RenderingContext): boolean {
    if (!gl.getExtension("EXT_color_buffer_float") && !gl.getExtension("EXT_color_buffer_half_float")) return false;
    const sources = { sol: [VS_SOL, FS_SOL], metal: [VS_METAL, FS_METAL], lumiere: [VS_PLEIN, FS_LUMIERE], pose: [VS_POSE, FS_POSE] };
    for (const [nom, [vs, fs]] of Object.entries(sources)) {
      const p = compileProgram(gl, vs, fs);
      if (!p) return false;
      this.progs[nom] = p;
      for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number; i < n; i++) {
        const u = gl.getActiveUniform(p, i)!.name;
        this.loc[`${nom}.${u}`] = gl.getUniformLocation(p, u);
      }
    }
    this.fbo = gl.createFramebuffer();
    for (const v of ["sol", "metal", "vide"]) this.vaos[v] = gl.createVertexArray();
    for (const b of ["sol", "index", "metal"]) this.tampons[b] = gl.createBuffer();
    gl.bindVertexArray(this.vaos.sol);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.tampons.sol);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
    const idx: number[] = [];
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const a = j * (N + 1) + i;
        idx.push(a, a + 1, a + N + 1, a + 1, a + N + 2, a + N + 1);
      }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.tampons.index);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
    gl.bindVertexArray(this.vaos.metal);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.tampons.metal);
    for (const [i, n, o] of [
      [0, 4, 0],
      [1, 2, 16],
    ]) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, 24, o);
      gl.vertexAttribDivisor(i, 1);
    }
    gl.bindVertexArray(null);
    return true;
  }
  private texture(gl: WebGL2RenderingContext, nom: string, w: number, h: number, flottante: boolean) {
    const t = (this.tex[nom] ??= gl.createTexture());
    gl.bindTexture(gl.TEXTURE_2D, t);
    if (flottante) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    this.reglages(gl, gl.LINEAR);
  }
  private reglages(gl: WebGL2RenderingContext, filtre: number) {
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, filtre);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
  }
  private cible(gl: WebGL2RenderingContext, nom: string): boolean {
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex[nom]!, 0);
    gl.viewport(0, 0, ...this.taille);
    return gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  }
  private lire(gl: WebGL2RenderingContext, unite: number, nom: string, uniforme: string) {
    gl.activeTexture(gl.TEXTURE0 + unite);
    gl.bindTexture(gl.TEXTURE_2D, this.tex[nom] ?? null);
    gl.uniform1i(this.loc[uniforme], unite);
  }

  /** Emprise voulue : l'écran et une marge. L'image en place suffit si elle le couvre, à la bonne échelle. */
  private cadrer(): boolean {
    const map = this.map!;
    const { clientWidth: w, clientHeight: h } = map.getCanvas();
    const zoom = map.getZoom();
    const monde = 512 * 2 ** zoom;
    const c = map.getCenter();
    const [x, y, dx, dy] = [mercX(c.lng), mercY(c.lat), w / monde / 2, h / monde / 2];
    const v = this.vue;
    const couvre = !!v && v.x0 <= x - dx && v.x1 >= x + dx && v.y0 <= y - dy && v.y1 >= y + dy;
    // pendant un zoom, l'image s'étire un peu ; elle est refaite nette à l'arrivée
    const ecart = v ? Math.abs(zoom - v.zoom) : 9;
    if (couvre && ecart < (map.isZooming() ? 0.3 : 0.001)) return false;
    const k = 1 + 2 * MARGE;
    this.vue = { x0: x - dx * k, y0: y - dy * k, x1: x + dx * k, y1: y + dy * k, zoom };
    return true;
  }

  prerender(gl: WebGL2RenderingContext) {
    const { map } = this;
    if (!this.visible || !map || !this.liste.length || !this.masque || this.state === "failed") return;
    if (this.state === "new") this.state = this.init(gl) ? "ok" : "failed";
    const t = performance.now();
    const bouge = t - this.debut < VAGUE_MS + POUSSE_MS || t - this.debutSol < VAGUE_MS + POUSSE_MS;
    const net = !bouge && !map.isZooming();
    const change = this.state === "ok" && this.cadrer();
    if (this.state === "ok" && (change || this.aFaire || bouge || (net && !this.nette))) {
      if (this.dessiner(gl, t, change || this.aFaire, net)) this.nette = net;
      else this.state = "failed";
    }
    if (this.state === "failed") {
      this.onFail?.();
      return;
    }
    // la dernière image de la vague se dessine une fois celle-ci finie
    this.aFaire = bouge;
    if (bouge || map.isZooming()) map.triggerRepaint();
  }

  private dessiner(gl: WebGL2RenderingContext, t: number, sol: boolean, net: boolean): boolean {
    const map = this.map!;
    const v = this.vue!;
    const { clientWidth: w, clientHeight: h } = map.getCanvas();
    // en mouvement, une image moins fine suffit et reste fluide ; la dernière est nette
    const dpr = Math.min(window.devicePixelRatio || 1, net ? 1.75 : 1);
    const k = (1 + 2 * MARGE) * dpr;
    const [L, H] = [Math.min(4096, Math.ceil(w * k)), Math.min(4096, Math.ceil(h * k))];
    if (L !== this.taille[0] || H !== this.taille[1]) {
      this.taille = [L, H];
      gl.activeTexture(gl.TEXTURE0);
      this.texture(gl, "sol", L, H, true);
      this.texture(gl, "metal", L, H, true);
      this.texture(gl, "image", L, H, false);
      sol = true;
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    if (this.neuf) {
      const p = new Uint8Array(GX * GY);
      for (const c of this.liste) p[c.lig * GX + c.col] = 255;
      this.tex.presence ??= gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.tex.presence);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, GX, GY, 0, gl.RED, gl.UNSIGNED_BYTE, p);
      this.reglages(gl, gl.NEAREST);
      this.neuf = false;
      sol = true;
    }
    if (this.masqueNeuf) {
      gl.deleteTexture(this.tex.mask ?? null);
      this.tex.mask = textureMasque(gl, this.masque!);
      this.masqueNeuf = false;
    }
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.STENCIL_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
    gl.colorMask(true, true, true, true);

    const u = (n: string) => this.loc[n];
    const [vx, vy] = [v.x1 - v.x0, v.y1 - v.y0];
    if (sol) {
      // image : bas de la texture au sud
      const [bx, by] = grille(map.getCenter().lng, map.getCenter().lat).map(Math.round);
      const a = new Float32Array((N + 1) ** 2 * 4);
      let o = 0;
      for (let j = 0; j <= N; j++)
        for (let i = 0; i <= N; i++) {
          const x = v.x0 + (vx * i) / N;
          const y = v.y1 - (vy * j) / N;
          const [gx, gy] = grille(x * 360 - 180, (Math.atan(Math.exp((0.5 - y) * 2 * Math.PI)) * 360) / Math.PI - 90);
          a.set([i / N, j / N, gx - bx, gy - by], o);
          o += 4;
        }
      const lat = map.getCenter().lat;
      if (!this.cible(gl, "sol")) return false;
      gl.useProgram(this.progs.sol);
      gl.bindVertexArray(this.vaos.sol);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.tampons.sol);
      gl.bufferData(gl.ARRAY_BUFFER, a, gl.DYNAMIC_DRAW);
      gl.uniform2i(u("sol.u_base"), bx, by);
      gl.uniform1f(u("sol.u_maille"), (L / vx) * (16 / (40075.017 * Math.cos((lat * Math.PI) / 180))));
      const [mx0, my0, mx1, my1] = this.masque!.rect;
      const mu = (x: number) => (x - mx0) / (mx1 - mx0);
      const mv = (y: number) => (y - my0) / (my1 - my0);
      gl.uniform4f(u("sol.u_pays"), mu(v.x0), mv(v.y1), mu(v.x1), mv(v.y0));
      this.lire(gl, 0, "presence", "sol.u_presence");
      this.lire(gl, 1, "mask", "sol.u_mask");
      gl.drawElements(gl.TRIANGLES, N * N * 6, gl.UNSIGNED_SHORT, 0);
    }

    const pxKm = pxParKm(v.zoom) * (L / (vx * 512 * 2 ** v.zoom)); // pixels de l'image par km de coulée
    const d = new Float32Array(this.liste.length * 6);
    this.liste.forEach((c, i) => {
      const g = lisse((t - this.debut - avance(c.x, c.y) * VAGUE_MS) / POUSSE_MS);
      d.set([(c.x - v.x0) / vx, (v.y1 - c.y) / vy, c.r, c.fort ? 1 : 0, (c.ligne * 0.6180339887) % 1, g], i * 6);
    });
    if (!this.cible(gl, "metal")) return false;
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.MAX);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(this.progs.metal);
    gl.bindVertexArray(this.vaos.metal);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.tampons.metal);
    gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW);
    gl.uniform2f(u("metal.u_kmuv"), pxKm / L, pxKm / H);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.liste.length);
    gl.blendEquation(gl.FUNC_ADD);
    gl.disable(gl.BLEND);

    if (!this.cible(gl, "image")) return false;
    gl.useProgram(this.progs.lumiere);
    gl.bindVertexArray(this.vaos.vide);
    this.lire(gl, 0, "sol", "lumiere.u_sol");
    this.lire(gl, 1, "metal", "lumiere.u_metal");
    gl.uniform2f(u("lumiere.u_texel"), 1 / L, 1 / H);
    gl.uniform1f(u("lumiere.u_px"), pxKm);
    gl.uniform1f(u("lumiere.u_voile"), 1 - 0.68 * Math.max(0, Math.min(1, (v.zoom - 8) / 2.8)));
    gl.uniform1f(u("lumiere.u_sombre"), this.sombre ? 1 : 0);
    gl.uniform3f(u("lumiere.u_vif"), ...this.teintes[0]);
    gl.uniform3f(u("lumiere.u_terne"), ...this.teintes[1]);
    // même vague que les coulées, exprimée dans l'image
    const [cx, cy] = [mercX(-5.2), mercY(51.1)];
    const pas = 0.082;
    const passe = ((t - this.debutSol) / VAGUE_MS) * 1.3;
    gl.uniform3f(u("lumiere.u_front"), vx / pas, -vy / pas, passe - (v.x0 - cx) / pas - (v.y1 - cy) / pas);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return true;
  }

  render(gl: WebGL2RenderingContext, args: CustomRenderMethodInput) {
    const v = this.vue;
    if (!this.visible || !v || this.state !== "ok" || !this.liste.length || !this.masque) return;
    const m = args.defaultProjectionData.mainMatrix as ArrayLike<number>;
    // coins projetés en double précision : l'image ne tremble pas, même de très près
    const coins = [
      [v.x0, v.y1],
      [v.x1, v.y1],
      [v.x0, v.y0],
      [v.x1, v.y0],
    ].flatMap(([x, y]) => [0, 1, 2, 3].map((i) => m[i] * x + m[4 + i] * y + m[12 + i]));
    gl.useProgram(this.progs.pose);
    gl.bindVertexArray(this.vaos.vide);
    gl.uniform4fv(this.loc["pose.u_coins[0]"], new Float32Array(coins));
    this.lire(gl, 0, "image", "pose.u_image");
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.STENCIL_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
    this.drawn = true;
  }
}
