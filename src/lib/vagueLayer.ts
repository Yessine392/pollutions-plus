// Apparition des cartes en vague : le pays est pavé d'hexagones qui se soulèvent l'un après l'autre, du sud-ouest
// au nord-est, et retombent en portant la nouvelle carte. Le principe vaut pour toutes les vues, quelle que soit
// leur technique (rendus en tuiles, champs calculés, points, aplats) : on photographie la carte avant, on
// photographie celle qui vient d'être dessinée, et la vague passe de l'une à l'autre. Une case où rien ne change
// (la mer, les voisins) ne bouge pas.
//
// Deux couches : « vague-fond », sous toutes les données, relève le fond nu à l'ouverture du site ; « vague »,
// au-dessus de tout, dessine le passage. Au repos, aucune des deux ne coûte rien.
import type { CustomLayerInterface, CustomRenderMethodInput, Map as MLMap } from "maplibre-gl";
import { compileProgram, mercX, mercY } from "./flowLayer.ts";
import { margeGauche } from "./panneau.ts";

/** Part de la durée que prend une case à se lever puis à se poser */
export const PART_CASE = 0.36;
/** Attente maximale de la nouvelle carte (tuiles, données), puis durée de la vague */
const ATTENTE_MS = { ouverture: 3500, changement: 1800 };
const DUREE_MS = { ordinateur: 1700, telephone: 1300 };
/** Une image lente ne fait pas sauter la vague : elle avance au plus d'autant */
const PAS_MAX_MS = 48;
/** Un appareil qui met plus de temps à dessiner chaque image, plusieurs fois de suite, montre la carte tout de suite */
const LENT_MS = 100;
const LENTES_MAX = 4;
/** Écart de zoom au-delà duquel la photo d'avant ne vaut plus rien */
const ZOOM_ECART = 1.2;

const VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 a_coin;   // sommet de l'hexagone (rayon 1, y vers le haut), 1 : dessus, 0 : pied
layout(location=1) in vec2 a_face;   // 0 : dessus, 1 et 2 : flancs ; distance au centre
layout(location=2) in vec3 a_case;   // centre depuis l'origine (Mercator), retard 0 à 1
uniform mat4 u_matrix;
uniform mat4 u_avant;
uniform vec2 u_ecran;
uniform vec4 u_grille;               // rayon (px), hauteur (px), avancée 0 à 1, part d'une case
uniform vec4 u_pas;                  // un pixel vers la droite, puis vers le haut, en Mercator
uniform int u_passe;                 // 0 : sol (carte d'avant), 1 : ombre, 2 : hexagone levé
uniform sampler2D u_photo0;
uniform sampler2D u_photo1;
out vec3 v_uv;
flat out vec4 v_teinte;
out float v_bord;
flat out float v_opacite;
flat out float v_leve;
vec4 place(vec2 px) { return vec4(a_case.xy + u_pas.xy * px.x + u_pas.zw * px.y, 0.0, 1.0); }
vec2 uv(vec4 p) { return p.xy / p.w * 0.5 + 0.5; }
void main() {
  gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
  v_uv = vec3(0.0); v_teinte = vec4(0.0); v_bord = 0.0; v_opacite = 0.0; v_leve = 0.0;
  float t = clamp((u_grille.z * (1.0 + u_grille.w) - a_case.z) / u_grille.w, 0.0, 1.0);
  if (t >= 1.0 || (u_passe > 0 && t <= 0.0)) return;
  float r = u_grille.x;
  if (u_passe == 0) {
    // en attente, les cases se recouvrent d'un rien : aucun joint ; ensuite elles s'effacent sans se croiser
    vec4 m = place(a_coin.xy * r * (t <= 0.0 ? 1.04 : 1.0));
    gl_Position = u_matrix * m;
    v_uv = (u_avant * m).xyw;
    v_opacite = 1.0 - smoothstep(0.22, 0.72, t);
    return;
  }
  // la case change-t-elle ? sept prises sur chaque photo, une fois par sommet et non par pixel
  float ecart = 0.0;
  vec3 moyenne = vec3(0.0);
  for (int i = 0; i < 7; i++) {
    float a = 1.0472 * float(i);
    vec4 m = place(i == 6 ? vec2(0.0) : vec2(cos(a), sin(a)) * r * 0.58);
    vec3 c0 = textureLod(u_photo0, uv(u_avant * m), 0.0).rgb;
    vec3 c1 = textureLod(u_photo1, uv(u_matrix * m), 0.0).rgb;
    vec3 d = abs(c1 - c0);
    ecart = max(ecart, d.r + d.g + d.b);
    moyenne += c1 / 7.0;
  }
  float ample = smoothstep(0.16, 0.45, ecart);
  if (ample <= 0.0 && u_passe == 1) return;
  // lever franc, pose douce ; à la fin la case a exactement la taille et la place de la carte
  float onde = sin(3.14159 * pow(t, 0.72));
  float z = u_grille.y * ample * onde * onde;
  float s = mix(1.0, mix(0.45, 1.0, smoothstep(0.0, 0.5, t)), ample);
  vec2 q = a_coin.xy * r * s;
  vec4 m = place(q);
  v_uv = (u_matrix * m).xyw;
  v_leve = ample * onde;
  v_opacite = smoothstep(0.0, 0.2, t);
  v_bord = a_face.y;
  gl_Position = u_matrix * m;
  vec2 deca = vec2(0.0, z * a_coin.z);
  if (u_passe == 1) {
    if (a_face.x > 0.5) { gl_Position = vec4(2.0, 2.0, 0.0, 1.0); return; }
    deca = vec2(0.6, -0.36) * z;
    v_opacite = 0.2 * min(1.0, z / 6.0) * (1.0 - smoothstep(0.7, 1.0, t));
  } else if (a_face.x > 0.5) {
    if (z < 0.5) { gl_Position = vec4(2.0, 2.0, 0.0, 1.0); return; }
    v_teinte = vec4(moyenne * (a_face.x > 1.5 ? vec3(0.77, 0.74, 0.71) : vec3(0.90, 0.88, 0.86)), 1.0);
    v_opacite *= smoothstep(0.05, 0.6, z / u_grille.y); // presque posée, la case ne laisse pas de trait
  }
  gl_Position.xy += deca * 2.0 / u_ecran * gl_Position.w;
}`;

const FS = `#version 300 es
precision highp float;
in vec3 v_uv;
flat in vec4 v_teinte;
in float v_bord;
flat in float v_opacite;
flat in float v_leve;
uniform highp int u_passe;
uniform sampler2D u_photo0;
uniform sampler2D u_photo1;
out vec4 o;
void main() {
  if (v_opacite <= 0.0) discard;
  if (u_passe == 1) { o = vec4(0.0, 0.0, 0.0, v_opacite); return; }
  vec2 uv = v_uv.xy / v_uv.z * 0.5 + 0.5;
  if (u_passe == 0) {
    // la carte a bougé depuis : hors de la photo d'avant, on voit déjà la nouvelle
    if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) discard;
    o = vec4(texture(u_photo0, uv).rgb * v_opacite, v_opacite);
    return;
  }
  vec3 c = v_teinte.rgb;
  if (v_teinte.a < 0.5) {
    c = texture(u_photo1, uv).rgb;
    c = mix(c, vec3(1.0), v_leve * (0.07 + 0.3 * smoothstep(0.86, 0.98, v_bord)));
  }
  o = vec4(c * v_opacite, v_opacite);
}`;

const UNIFORMES = ["u_matrix", "u_avant", "u_ecran", "u_grille", "u_pas", "u_passe", "u_photo0", "u_photo1"] as const;

/** Hexagone pointe en haut : le dessus (six triangles) puis les deux flancs tournés vers le sud. */
export function hexagone(): Float32Array {
  const p = Array.from({ length: 6 }, (_, k) => [Math.sin((k * Math.PI) / 3), Math.cos((k * Math.PI) / 3)]);
  const f: number[] = [];
  // les flancs d'abord : le dessus, dessiné ensuite, les couvre
  for (const [a, b, face] of [[4, 3, 1], [3, 2, 2]])
    for (const [k, haut] of [[a, 0], [b, 0], [a, 1], [a, 1], [b, 0], [b, 1]]) f.push(...p[k], haut, face, 1);
  p.forEach((q, k) => f.push(0, 0, 1, 0, 0, ...q, 1, 0, 1, ...p[(k + 1) % 6], 1, 0, 1));
  return new Float32Array(f);
}
const SOMMETS = 30;

/** Pavage de l'écran et de ses abords, du nord au sud : centre (px depuis le milieu, y vers le haut) et retard 0 à 1.
 *  `de`, `vers` : où la vague part et finit (mêmes pixels) ; au-delà, tout passe avec le premier ou le dernier rang. */
export function paver(w: number, h: number, rayon: number, de: [number, number], vers: [number, number]): [number, number, number][] {
  const [dx, dy] = [rayon * Math.sqrt(3), rayon * 1.5];
  const [nx, ny] = [Math.ceil((w * 0.56) / dx), Math.ceil((h * 0.56) / dy)];
  // front en arc de cercle, parti du large, au sud-ouest
  const [ox, oy] = [-w * 0.8, -h * 0.95];
  const l: [number, number, number][] = [];
  for (let j = ny; j >= -ny; j--) for (let i = -nx; i <= nx; i++) l.push([(i + (j & 1 ? 0.5 : 0)) * dx, j * dy, 0]);
  const a = Math.hypot(de[0] - ox, de[1] - oy);
  const b = Math.max(a + 1, Math.hypot(vers[0] - ox, vers[1] - oy));
  for (const c of l) c[2] = Math.max(0, Math.min(1, (Math.hypot(c[0] - ox, c[1] - oy) - a) / (b - a)));
  return l;
}

/** matrice (colonnes) × translation */
function depuis(m: ArrayLike<number>, x: number, y: number): Float32Array {
  const r = Float64Array.from(m);
  for (let i = 0; i < 4; i++) r[12 + i] = m[i] * x + m[4 + i] * y + m[12 + i];
  return new Float32Array(r);
}

export class VagueLayer {
  etat: "repos" | "attente" | "vague" = "repos";
  /** passages terminés, abrégés ou non (tests, débogage) */
  jouees = 0;
  readonly fond: CustomLayerInterface;
  readonly dessus: CustomLayerInterface & { vague: VagueLayer };
  private map: MLMap | null = null;
  private gl: WebGL2RenderingContext | null = null;
  private prog: WebGLProgram | null = null;
  private echec = false;
  private loc: Record<string, WebGLUniformLocation | null> = {};
  private vao: WebGLVertexArrayObject | null = null;
  private vbos: (WebGLBuffer | null)[] = [];
  private photos: (WebGLTexture | null)[] = [null, null];
  private matAvant: Float64Array | null = null;
  private ouverture = false;
  private aPhotographier = false;
  private grille: { n: number; rayon: number; x: number; y: number; zoom: number; pas: [number, number, number, number]; donnees: Float32Array | null } | null = null;
  private images = 0;
  private avancee = 0;
  private derniere = 0;
  private duree = 0;
  private lentes = 0;
  private minuteur: ReturnType<typeof setTimeout> | undefined;
  private readonly pret: () => boolean;
  private readonly voulue: () => boolean;

  /** `pret` : la nouvelle carte est-elle dessinée (données et tuiles) ? `voulue` : les animations sont-elles permises ? */
  constructor(pret: () => boolean, voulue: () => boolean) {
    this.pret = pret;
    this.voulue = voulue;
    const commun = { type: "custom" as const, renderingMode: "2d" as const };
    this.fond = {
      ...commun,
      id: "vague-fond",
      render: (gl, args) => {
        if (this.etat === "repos" || !this.ouverture) return;
        this.photographier(gl as WebGL2RenderingContext, 0);
        this.matAvant = Float64Array.from(args.defaultProjectionData.mainMatrix as ArrayLike<number>);
      },
    };
    this.dessus = {
      ...commun,
      id: "vague",
      vague: this,
      onAdd: (map, gl) => {
        this.map = map;
        this.gl = gl as WebGL2RenderingContext;
      },
      onRemove: () => this.detruire(),
      render: (gl, args) => this.dessiner(gl as WebGL2RenderingContext, args),
    };
  }

  private possible(): MLMap | null {
    const { map } = this;
    if (!map || this.echec || !this.voulue() || document.hidden || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return null;
    // inclinée ou drapée sur le terrain, la carte ne se pave pas à plat
    return map.getTerrain() || map.getPitch() > 1 ? null : map;
  }
  /** Première carte : la vague part du fond nu. */
  ouvrir() {
    if (this.possible()) this.attendre(true);
  }
  /** À appeler juste avant de changer de carte : celle qui est à l'écran sert de départ. */
  partir() {
    const map = this.possible();
    if (!map) return this.finir();
    // l'ouverture n'a encore rien montré : elle attend simplement la nouvelle carte
    if (this.etat === "attente" && this.ouverture) return this.attendre(true);
    this.aPhotographier = true;
    map.redraw();
    if (this.aPhotographier) {
      this.aPhotographier = false;
      return;
    }
    this.attendre(false);
  }

  private attendre(ouverture: boolean) {
    const map = this.map!;
    this.ouverture = ouverture;
    this.etat = "attente";
    this.images = 0;
    this.avancee = 0;
    this.lentes = 0;
    this.pavage(map);
    // une fois la nouvelle carte mise en place (dans la même tâche), donc avant l'image suivante
    queueMicrotask(() => this.remonter());
    const debut = performance.now();
    const limite = ATTENTE_MS[ouverture ? "ouverture" : "changement"];
    clearTimeout(this.minuteur);
    const voir = () => {
      this.remonter();
      // deux images au moins : les tuiles de la nouvelle vue ne sont demandées qu'au dessin suivant
      if ((this.images >= 2 && this.pret()) || performance.now() - debut > limite) {
        this.etat = "vague";
        this.derniere = 0;
        this.duree = window.innerWidth < 640 ? DUREE_MS.telephone : DUREE_MS.ordinateur;
      } else {
        this.minuteur = setTimeout(voir, 60);
        if (this.images >= 2) return;
      }
      map.triggerRepaint();
    };
    this.minuteur = setTimeout(voir, 30);
    map.triggerRepaint();
  }
  /** Des couches s'ajoutent ou se rangent au sommet : la vague repasse devant. */
  private remonter() {
    if (this.map?.getLayer("vague") && this.map.getLayersOrder().at(-1) !== "vague") this.map.moveLayer("vague");
  }
  private finir() {
    clearTimeout(this.minuteur);
    if (this.etat === "repos") return;
    this.etat = "repos";
    this.ouverture = false;
    // deux photos plein écran : rendues dès la fin
    for (const t of this.photos) this.gl?.deleteTexture(t);
    this.photos = [null, null];
    this.map?.triggerRepaint();
  }
  private detruire() {
    this.finir();
    this.vbos.forEach((b) => this.gl?.deleteBuffer(b));
    this.gl?.deleteVertexArray(this.vao);
    this.gl?.deleteProgram(this.prog);
    this.map = this.gl = this.prog = null;
  }

  private pavage(map: MLMap) {
    const { clientWidth: w, clientHeight: h } = map.getCanvas();
    const rayon = Math.max(13, Math.min(20, Math.min(w, h) / 40));
    const c = map.getCenter();
    const px = 1 / (512 * 2 ** map.getZoom());
    const a = (map.getBearing() * Math.PI) / 180;
    const pas: [number, number, number, number] = [Math.cos(a) * px, Math.sin(a) * px, Math.sin(a) * px, -Math.cos(a) * px];
    // du Pays basque à l'Alsace, ou d'un bord à l'autre de l'écran quand on est plus près
    const coin = (ll: [number, number]): [number, number] => {
      const p = map.project(ll);
      return [Math.max(margeGauche(0, 400), Math.min(w, p.x)) - w / 2, h / 2 - Math.max(0, Math.min(h, p.y))];
    };
    const cases = paver(w, h, rayon, coin([-1.8, 43]), coin([8.3, 49.2]));
    const donnees = new Float32Array(cases.flatMap(([x, y, d]) => [pas[0] * x + pas[2] * y, pas[1] * x + pas[3] * y, d]));
    this.grille = { n: cases.length, rayon, x: mercX(c.lng), y: mercY(c.lat), zoom: map.getZoom(), pas, donnees };
  }

  /** Copie ce que la carte a dessiné jusqu'ici. */
  private photographier(gl: WebGL2RenderingContext, i: 0 | 1) {
    gl.activeTexture(gl.TEXTURE0);
    if (!this.photos[i]) {
      this.photos[i] = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.photos[i]);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    } else gl.bindTexture(gl.TEXTURE_2D, this.photos[i]);
    gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, 0);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  private init(gl: WebGL2RenderingContext) {
    this.prog = compileProgram(gl, VS, FS);
    if (!this.prog) return false;
    for (const u of UNIFORMES) this.loc[u] = gl.getUniformLocation(this.prog, u);
    this.vao = gl.createVertexArray();
    this.vbos = [gl.createBuffer(), gl.createBuffer()];
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbos[0]);
    gl.bufferData(gl.ARRAY_BUFFER, hexagone(), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbos[1]);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(2, 1);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    return true;
  }

  private dessiner(gl: WebGL2RenderingContext, args: CustomRenderMethodInput) {
    const matrice = args.defaultProjectionData.mainMatrix as ArrayLike<number>;
    if (this.etat !== "repos") this.passage(gl, matrice);
    // après la vague en cours : un changement au milieu d'une vague repart de l'image exacte à l'écran
    if (this.aPhotographier) {
      this.aPhotographier = false;
      this.photographier(gl, 0);
      this.matAvant = Float64Array.from(matrice);
    }
  }

  private passage(gl: WebGL2RenderingContext, matrice: ArrayLike<number>) {
    const { map, grille: g } = this;
    if (!map || !g || !this.matAvant || !this.photos[0]) return;
    if (!this.prog && !this.init(gl)) {
      this.echec = true;
      setTimeout(() => this.finir(), 0);
      return;
    }
    this.images++;
    if (this.etat === "vague") {
      const t = performance.now();
      if (this.derniere) {
        const ecart = t - this.derniere;
        this.avancee += Math.min(PAS_MAX_MS, ecart) / this.duree;
        this.lentes = ecart > LENT_MS ? this.lentes + 1 : 0;
        if (this.lentes >= LENTES_MAX) this.avancee = 1;
      }
      this.derniere = t;
    }
    if (this.avancee >= 1 || Math.abs(map.getZoom() - g.zoom) > ZOOM_ECART) {
      if (this.avancee >= 1) this.jouees++;
      setTimeout(() => this.finir(), 0); // pas de suppression au milieu d'un dessin
      return;
    }
    const enVague = this.etat === "vague";
    if (enVague) this.photographier(gl, 1);
    gl.useProgram(this.prog);
    gl.bindVertexArray(this.vao);
    if (g.donnees) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbos[1]);
      gl.bufferData(gl.ARRAY_BUFFER, g.donnees, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
      g.donnees = null;
    }
    const { clientWidth: w, clientHeight: h } = map.getCanvas();
    // départ et arrivée en douceur, sans jamais s'arrêter
    const a = this.avancee;
    const doux = a * 0.45 + a * a * (3 - 2 * a) * 0.55;
    const { loc } = this;
    gl.uniformMatrix4fv(loc.u_matrix, false, depuis(matrice, g.x, g.y));
    gl.uniformMatrix4fv(loc.u_avant, false, depuis(this.matAvant, g.x, g.y));
    gl.uniform2f(loc.u_ecran, w, h);
    gl.uniform4f(loc.u_grille, g.rayon, g.rayon * 1.5, enVague ? doux : 0, PART_CASE);
    gl.uniform4f(loc.u_pas, ...g.pas);
    gl.uniform1i(loc.u_photo0, 0);
    gl.uniform1i(loc.u_photo1, 1);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.photos[1] ?? this.photos[0]);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.photos[0]);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.STENCIL_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    for (const passe of enVague ? [0, 1, 2] : [0]) {
      gl.uniform1i(loc.u_passe, passe);
      // le sol et l'ombre n'ont pas de flancs
      const de = passe === 2 ? 0 : 12;
      gl.drawArraysInstanced(gl.TRIANGLES, de, SOMMETS - de, g.n);
    }
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);
    if (enVague) map.triggerRepaint();
  }
}
