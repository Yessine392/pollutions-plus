// « Côté pile, côté face » : la France en tissu à sequins réversibles, dessinée en direct (WebGL2). Chaque sequin
// pivote sur sa couture : couché vers le bas, les nitrates ont baissé ; vers le haut, ils ont monté ; debout, rien
// n'a changé. De loin, un treillis de 10 km lit la moyenne des points voisins ; de près, chaque point de mesure
// porte son propre sequin, à taille d'écran, et le tissu s'éclaircit pour laisser lire la carte.
//
// Tissu, ombres et sequins (avec profondeur) sont dessinés hors écran, avec lissage des bords ; l'image est posée
// sur la carte et resservie tant que l'on se déplace dans son emprise. Tailles, couleurs, treillis : evolution.ts.
import type { CustomLayerInterface, CustomRenderMethodInput, Map as MLMap } from "maplibre-gl";
import { COUTURE, inclinaison, KM, type LigneEvolution, MIN_POINTS, PAS_KM, RAYON, rayonPoint, type Sequin, teinteEcart, ecart, ZOOM_POINTS } from "./evolution.ts";
import { compileProgram, mercX, mercY } from "./flowLayer.ts";
import { textureMasque, type MasqueFrance } from "./franceMask.ts";

const COTES = 28; // côtés du disque
const MARGE = 0.12; // dépassement de l'image autour de l'écran, de chaque côté
const VAGUE_MS = 1300; // le temps que la vague traverse le pays
const BASCULE_MS = 850; // puis qu'un sequin se couche
const ZOOM_BORD = 6.8; // les sequins font alors une dizaine de pixels
const FLOTTANTS = 8; // par sequin : place (2), rayon en pixels, inclinaison, couleur (3), 1 : piqûre nue

const VS_TISSU = `#version 300 es
out vec2 v_uv;
void main() { v_uv = vec2(gl_VertexID & 1, gl_VertexID >> 1); gl_Position = vec4(v_uv * 2.0 - 1.0, 0.0, 1.0); }`;
const FS_TISSU = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_mask;
uniform vec4 u_pays;   // place de l'image dans le masque
uniform vec2 u_taille; // image, en pixels
uniform vec2 u_ancre;  // trame ancrée au terrain
uniform vec3 u_tissu;
uniform float u_voile;
out vec4 o;
float pays(vec2 p) {
  vec2 q = mix(u_pays.xy, u_pays.zw, p);
  return all(greaterThan(q, vec2(0.0))) && all(lessThan(q, vec2(1.0))) ? smoothstep(0.42, 0.58, texture(u_mask, q).r) : 0.0;
}
float h2(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  float a = pays(v_uv);
  vec2 p = floor((v_uv * u_taille + u_ancre) / 2.0);
  float trame = 0.93 + 0.09 * h2(p) + 0.03 * sin(p.x * 3.14159) * sin(p.y * 3.14159);
  // le tissu est posé sur la carte : une ombre fine au sud-est de ses bords
  float ombre = pays(v_uv + vec2(-3.0, 3.0) / u_taille) * (1.0 - a) * 0.28;
  a *= u_voile;
  o = vec4(u_tissu * trame * a, a + ombre * u_voile);
}`;

// Repère des sequins : x vers l'est, y vers le nord, z vers l'œil, en pixels de l'image
const VS_SEQUIN = `#version 300 es
precision highp float;
layout(location=0) in vec2 a_p;  // sommet du disque de rayon 1
layout(location=1) in vec4 a_s;  // couture (0 à 1), rayon, inclinaison
layout(location=2) in vec4 a_c;  // couleur, 1 : piqûre nue
uniform vec2 u_taille;
uniform bool u_ombre;
out vec2 v_p;
flat out vec4 v_c;
flat out vec2 v_i; // sinus et cosinus de l'inclinaison
void main() {
  float r = a_s.z, s = sin(a_s.w), c = cos(a_s.w);
  float q = (a_p.y + ${COUTURE}) * r;
  vec3 p = a_c.w > 0.5 ? vec3(a_p * r * 0.13, 0.0) : vec3(a_p.x * r, q * s, q * c + 0.02 * r);
  if (u_ombre) p = vec3(p.xy + vec2(0.62, -0.20) * p.z, 0.0);
  // deux voisins aussi inclinés se touchent : l'un passe franchement devant l'autre
  p.z += float(gl_InstanceID & 1) * 0.05 * r;
  v_p = a_p; v_c = a_c; v_i = vec2(s, c);
  gl_Position = (r < 0.2 || (u_ombre && a_c.w > 0.5)) ? vec4(2.0, 2.0, 0.0, 1.0)
    : vec4((a_s.xy + p.xy / u_taille) * 2.0 - 1.0, 0.9 - 1.8 * clamp(p.z / 400.0, 0.0, 1.0), 1.0);
}`;
const FS_SEQUIN = `#version 300 es
precision highp float;
in vec2 v_p;
flat in vec4 v_c;
flat in vec2 v_i;
uniform bool u_ombre;
uniform float u_sombre;
uniform vec3 u_tissu;
uniform float u_voile;
out vec4 o;
const vec3 SOLEIL = normalize(vec3(-0.62, 0.10, 0.78));
// ciel en bandes : c'est lui que le sequin reflète
float ciel(vec3 r) {
  float v = mix(0.10, 0.42, smoothstep(-0.5, 0.6, r.x * -0.8 + r.z * 0.5));
  v += 1.25 * smoothstep(0.10, 0.0, abs(r.x + 0.47));
  return v + 0.55 * smoothstep(0.07, 0.0, abs(r.x - 0.36));
}
void main() {
  if (u_ombre) { o = vec4(0.0, 0.0, 0.0, mix(0.16, 0.30, u_sombre)); return; }
  if (v_c.w > 0.5) { o = vec4(u_tissu * 0.62 * u_voile, u_voile); return; }
  float sens = v_i.x < 0.0 ? -1.0 : 1.0;
  float plat = abs(v_i.x);
  vec3 d = vec3(0.0, v_i.x, v_i.y);          // vers le bout libre
  vec3 n = vec3(0.0, -sens * v_i.y, plat);   // face visible
  float r2 = dot(v_p, v_p);
  n = normalize(n + (0.10 + 0.42 * r2) * (v_p.x * vec3(1.0, 0.0, 0.0) + v_p.y * d)); // léger bombé
  float jour = max(dot(n, SOLEIL), 0.0);
  vec3 r = reflect(vec3(0.0, 0.0, -1.0), n);
  vec3 teinte = pow(v_c.rgb, vec3(2.2));
  // près de la couture, le sequin passe sous ses voisins
  float creux = mix(1.0, mix(0.42, 1.0, smoothstep(-1.0, -0.05, v_p.y)), smoothstep(0.25, 0.9, plat));
  float e = ciel(r);
  vec3 c = teinte * (0.34 + 0.70 * jour + 0.42 * e) * creux;
  c += mix(teinte, vec3(1.0), 0.6) * (pow(max(dot(r, SOLEIL), 0.0), 40.0) * 0.55 + 0.10 * e * e) * creux;
  c *= mix(1.0, 0.80, smoothstep(0.86, 1.0, sqrt(r2)));
  c = 1.08 * (1.0 - exp(-1.25 * c));
  o = vec4(pow(min(c, vec3(1.0)), vec3(1.0 / 2.2)), 1.0);
}`;

const VS_POSE = `#version 300 es
uniform vec4 u_coins[4];
out vec2 v_uv;
void main() { v_uv = vec2(gl_VertexID & 1, gl_VertexID >> 1); gl_Position = u_coins[gl_VertexID]; }`;
const FS_POSE = `#version 300 es
precision mediump float;
in vec2 v_uv;
uniform sampler2D u_image;
uniform sampler2D u_mask;
uniform vec4 u_pays;
uniform bool u_bord; // seulement ce qui déborde du pays
out vec4 o;
void main() {
  o = texture(u_image, v_uv);
  if (!u_bord) return;
  vec2 q = mix(u_pays.xy, u_pays.zw, v_uv);
  if (all(greaterThan(q, vec2(0.0))) && all(lessThan(q, vec2(1.0)))) o *= 1.0 - smoothstep(0.6, 0.75, texture(u_mask, q).r);
}`;

/** Avancée de la vague au passage d'un point (Mercator) : de la Bretagne à la Corse, 0 à 1. */
const avance = (x: number, y: number) => Math.max(0, Math.min(1, (x - mercX(-5.2)) / 0.041 / 2 + (y - mercY(51.1)) / 0.041 / 2));
/** Le sequin dépasse un peu sa position, puis y revient. */
const bascule = (t: number) => {
  const u = Math.max(0, Math.min(1, t)) - 1;
  return 1 + u * u * (2.2 * u + 1.2);
};
const palier = (a: number, b: number, v: number) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const TISSU = { clair: [205, 191, 167], sombre: [46, 41, 43] };

type Vue = { x0: number; y0: number; x1: number; y1: number; zoom: number };

export class SequinsLayer implements CustomLayerInterface {
  readonly type = "custom" as const;
  readonly renderingMode = "2d" as const;
  readonly id: string;
  /** Couche à poser au-dessus du voile de la France détachée, qui couperait les sequins au trait de côte ; le reste
   * passe dessous, sous les noms de villes. */
  readonly bord: CustomLayerInterface;
  visible = false;
  drawn = false;
  state: "new" | "ok" | "failed" = "new";
  /** sequins de la dernière image */
  dessines = 0;
  private map: MLMap | null = null;
  private readonly sombre: boolean;
  private readonly onFail?: () => void;
  private points: LigneEvolution[] = [];
  private sequins: Sequin[] = [];
  private masque: MasqueFrance | null = null;
  private masqueNeuf = false;
  private debut = 0;
  private aFaire = true;
  private nette = false; // l'image en place est à la pleine finesse
  private vue: Vue | null = null;
  private taille: [number, number] = [0, 0];
  private progs: Record<string, WebGLProgram> = {};
  private loc: Record<string, WebGLUniformLocation | null> = {};
  private image: WebGLTexture | null = null;
  private mask: WebGLTexture | null = null;
  private rendus: (WebGLRenderbuffer | null)[] = [];
  private fbos: (WebGLFramebuffer | null)[] = [];
  private tampons: (WebGLBuffer | null)[] = [];
  private vaos: (WebGLVertexArrayObject | null)[] = [];

  constructor(id: string, sombre: boolean, onFail?: () => void) {
    this.id = id;
    this.bord = { id: `${id}-bord`, type: "custom", renderingMode: "2d", render: (gl, args) => this.peindre(gl as WebGL2RenderingContext, args, true) };
    this.sombre = sombre;
    this.onFail = onFail;
  }
  onAdd(map: MLMap) {
    this.map = map;
  }
  onRemove(_map: MLMap, gl: WebGL2RenderingContext) {
    for (const p of Object.values(this.progs)) gl.deleteProgram(p);
    for (const t of [this.image, this.mask]) gl.deleteTexture(t);
    for (const r of this.rendus) gl.deleteRenderbuffer(r);
    for (const f of this.fbos) gl.deleteFramebuffer(f);
    for (const b of this.tampons) gl.deleteBuffer(b);
    for (const v of this.vaos) gl.deleteVertexArray(v);
  }
  setVisible(v: boolean) {
    if (v === this.visible) return;
    this.visible = v;
    this.drawn = false;
    if (v) this.lancer();
    this.map?.triggerRepaint();
  }
  setMasque(m: MasqueFrance | null) {
    if (m === this.masque) return;
    this.masque = m;
    this.masqueNeuf = true;
    this.aFaire = true;
    this.map?.triggerRepaint();
  }
  /** Nouveau jeu de points : les sequins repartent debout et se couchent en vague. */
  setPoints(points: LigneEvolution[], sequins: Sequin[]) {
    this.points = points;
    this.sequins = sequins;
    this.lancer();
    this.map?.triggerRepaint();
  }
  private lancer() {
    this.debut = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? -1e9 : performance.now();
    this.aFaire = true;
  }

  private init(gl: WebGL2RenderingContext): boolean {
    for (const [nom, [vs, fs]] of Object.entries({ tissu: [VS_TISSU, FS_TISSU], sequin: [VS_SEQUIN, FS_SEQUIN], pose: [VS_POSE, FS_POSE] })) {
      const p = compileProgram(gl, vs, fs);
      if (!p) return false;
      this.progs[nom] = p;
      for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number; i < n; i++) {
        const u = gl.getActiveUniform(p, i)!.name;
        this.loc[`${nom}.${u}`] = gl.getUniformLocation(p, u);
      }
    }
    this.fbos = [gl.createFramebuffer(), gl.createFramebuffer()];
    this.rendus = [gl.createRenderbuffer(), gl.createRenderbuffer()];
    this.tampons = [gl.createBuffer(), gl.createBuffer()];
    this.vaos = [gl.createVertexArray(), gl.createVertexArray()];
    const disque = [0, 0];
    for (let i = 0; i <= COTES; i++) disque.push(Math.cos((i / COTES) * 2 * Math.PI), Math.sin((i / COTES) * 2 * Math.PI));
    gl.bindVertexArray(this.vaos[0]);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.tampons[0]);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(disque), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.tampons[1]);
    for (const i of [1, 2]) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, FLOTTANTS * 4, (i - 1) * 16);
      gl.vertexAttribDivisor(i, 1);
    }
    gl.bindVertexArray(null);
    return true;
  }

  /** Image et tampons à la taille voulue : bords lissés (4 ou 2 prises) et profondeur. */
  private preparer(gl: WebGL2RenderingContext, L: number, H: number): boolean {
    this.taille = [L, H];
    this.image ??= gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.image);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, L, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
    const prises = Math.min(gl.getParameter(gl.MAX_SAMPLES) as number, L * H > 5e6 ? 2 : 4);
    for (const [i, format] of [gl.RGBA8, gl.DEPTH_COMPONENT24].entries()) {
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.rendus[i]);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, prises, format, L, H);
    }
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbos[1]);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.image, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbos[0]);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, this.rendus[0]);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.rendus[1]);
    return ok && gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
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
    if (couvre && Math.abs(zoom - v.zoom) < (map.isZooming() ? 0.2 : 0.001)) return false;
    const k = 1 + 2 * MARGE;
    this.vue = { x0: x - dx * k, y0: y - dy * k, x1: x + dx * k, y1: y + dy * k, zoom };
    return true;
  }

  prerender(gl: WebGL2RenderingContext) {
    const { map } = this;
    if (!this.visible || !map || !this.points.length || !this.masque || this.state === "failed") return;
    if (this.state === "new") this.state = this.init(gl) ? "ok" : "failed";
    const t = performance.now();
    const bouge = t - this.debut < VAGUE_MS + BASCULE_MS;
    const net = !bouge && !map.isZooming();
    const change = this.state === "ok" && this.cadrer();
    if (this.state === "ok" && (change || this.aFaire || bouge || (net && !this.nette))) {
      if (this.dessiner(gl, t, net)) this.nette = net;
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

  /** Sequins visibles, en pixels de l'image. */
  private poser(t: number, pxMonde: number): Float32Array {
    const { x0, y0, x1, y1, zoom } = this.vue!;
    const d: number[] = [];
    const ajouter = (x: number, y: number, r: number, v: number, nu: boolean) => {
      const bord = (2 * r) / pxMonde;
      if (r < 0.2 || x < x0 - bord || x > x1 + bord || y < y0 - bord || y > y1 + bord) return;
      const [cr, cg, cb] = teinteEcart(v, this.sombre);
      const a = inclinaison(v) * bascule((t - this.debut - avance(x, y) * VAGUE_MS) / BASCULE_MS);
      d.push((x - x0) / (x1 - x0), (y1 - y) / (y1 - y0), r, a, cr / 255, cg / 255, cb / 255, nu ? 1 : 0);
    };
    // le treillis cède la place aux points de mesure entre les deux échelles
    const loin = 1 - palier(ZOOM_POINTS - 0.35, ZOOM_POINTS, zoom);
    const r = RAYON * PAS_KM * KM * pxMonde * loin;
    for (const s of this.sequins) ajouter(s.x, s.y, r, s.v, s.n < MIN_POINTS);
    const pres = palier(ZOOM_POINTS - 0.25, ZOOM_POINTS + 0.1, zoom);
    const rp = (rayonPoint(zoom) * pxMonde * pres) / (512 * 2 ** zoom);
    for (const p of this.points) ajouter(mercX(p[3]), mercY(p[4]), rp, ecart(p), false);
    return new Float32Array(d);
  }

  private dessiner(gl: WebGL2RenderingContext, t: number, net: boolean): boolean {
    const v = this.vue!;
    const { clientWidth: w, clientHeight: h } = this.map!.getCanvas();
    // en mouvement, une image moins fine suffit et reste fluide ; la dernière est nette
    const dpr = Math.min(window.devicePixelRatio || 1, net ? 2 : 1);
    const k = (1 + 2 * MARGE) * dpr;
    const [L, H] = [Math.min(4096, Math.ceil(w * k)), Math.min(4096, Math.ceil(h * k))];
    if ((L !== this.taille[0] || H !== this.taille[1]) && !this.preparer(gl, L, H)) return false;
    gl.activeTexture(gl.TEXTURE0);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    if (this.masqueNeuf) {
      gl.deleteTexture(this.mask);
      this.mask = textureMasque(gl, this.masque!);
      this.masqueNeuf = false;
    }
    const pxMonde = L / (v.x1 - v.x0);
    const donnees = this.poser(t, pxMonde);
    this.dessines = donnees.length / FLOTTANTS;
    const u = (n: string) => this.loc[n];
    const tissu = TISSU[this.sombre ? "sombre" : "clair"].map((c) => c / 255) as [number, number, number];
    const voile = 1 - 0.8 * palier(ZOOM_POINTS - 1, ZOOM_POINTS + 1.5, v.zoom);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbos[0]);
    gl.viewport(0, 0, L, H);
    gl.disable(gl.STENCIL_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.DEPTH_TEST);
    gl.colorMask(true, true, true, true);
    gl.depthMask(true);
    gl.depthRange(0, 1);
    gl.clearColor(0, 0, 0, 0);
    gl.clearDepth(1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    gl.useProgram(this.progs.tissu);
    gl.bindVertexArray(this.vaos[1]);
    gl.bindTexture(gl.TEXTURE_2D, this.mask);
    gl.uniform1i(u("tissu.u_mask"), 0);
    gl.uniform4f(u("tissu.u_pays"), ...this.placeMasque(v));
    gl.uniform2f(u("tissu.u_taille"), L, H);
    gl.uniform2f(u("tissu.u_ancre"), Math.round((v.x0 * pxMonde) % 1024), Math.round((-v.y1 * pxMonde) % 1024) + 1024);
    gl.uniform3f(u("tissu.u_tissu"), ...tissu);
    gl.uniform1f(u("tissu.u_voile"), voile);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    gl.useProgram(this.progs.sequin);
    gl.bindVertexArray(this.vaos[0]);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.tampons[1]);
    gl.bufferData(gl.ARRAY_BUFFER, donnees, gl.DYNAMIC_DRAW);
    gl.uniform2f(u("sequin.u_taille"), L, H);
    gl.uniform1f(u("sequin.u_sombre"), this.sombre ? 1 : 0);
    gl.uniform3f(u("sequin.u_tissu"), ...tissu);
    gl.uniform1f(u("sequin.u_voile"), voile);
    gl.uniform1i(u("sequin.u_ombre"), 1);
    gl.drawArraysInstanced(gl.TRIANGLE_FAN, 0, COTES + 2, this.dessines);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.uniform1i(u("sequin.u_ombre"), 0);
    gl.drawArraysInstanced(gl.TRIANGLE_FAN, 0, COTES + 2, this.dessines);
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);

    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.fbos[0]);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.fbos[1]);
    gl.blitFramebuffer(0, 0, L, H, 0, 0, L, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return true;
  }

  /** Place de l'image dans le masque du pays : ouest, sud, est, nord. */
  private placeMasque(v: Vue): [number, number, number, number] {
    const [x0, y0, x1, y1] = this.masque!.rect;
    return [(v.x0 - x0) / (x1 - x0), (v.y1 - y0) / (y1 - y0), (v.x1 - x0) / (x1 - x0), (v.y0 - y0) / (y1 - y0)];
  }

  render(gl: WebGL2RenderingContext, args: CustomRenderMethodInput) {
    this.peindre(gl, args, false);
  }
  private peindre(gl: WebGL2RenderingContext, args: CustomRenderMethodInput, bord: boolean) {
    const v = this.vue;
    if (!this.visible || !v || this.state !== "ok" || !this.points.length || !this.masque) return;
    // de loin, la coupe ne se voit pas, et la bande mordrait les noms des villes du littoral
    if (bord && this.map!.getZoom() < ZOOM_BORD) return;
    const m = args.defaultProjectionData.mainMatrix as ArrayLike<number>;
    // coins projetés en double précision : l'image ne tremble pas, même de très près
    const coins = [
      [v.x0, v.y1],
      [v.x1, v.y1],
      [v.x0, v.y0],
      [v.x1, v.y0],
    ].flatMap(([x, y]) => [0, 1, 2, 3].map((i) => m[i] * x + m[4 + i] * y + m[12 + i]));
    gl.useProgram(this.progs.pose);
    gl.bindVertexArray(this.vaos[1]);
    gl.uniform4fv(this.loc["pose.u_coins[0]"], new Float32Array(coins));
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.image);
    gl.uniform1i(this.loc["pose.u_image"], 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.mask);
    gl.uniform1i(this.loc["pose.u_mask"], 1);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform4f(this.loc["pose.u_pays"], ...this.placeMasque(v));
    gl.uniform1i(this.loc["pose.u_bord"], bord ? 1 : 0);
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
