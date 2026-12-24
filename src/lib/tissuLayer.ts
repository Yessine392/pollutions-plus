// L'étoffe des pesticides : les achats sont la chaîne (fils verticaux), ce que l'on retrouve au robinet est la trame
// (fils horizontaux). Plus une mesure est forte, plus son fil est gros et foncé ; une commune sans analyse n'a pas de
// trame. Dessinée en direct (WebGL2) à tous les zooms : quand les fils deviennent trop larges, chacun se dédouble, et
// lit alors les communes de plus près. Le quadrillage des communes vient de scripts/rendus/tissu.py.
import type { CustomLayerInterface, CustomRenderMethodInput, Map as MLMap } from "maplibre-gl";
import { FILS } from "./cinqTeintes.ts";
import { compileProgram, mercX, mercY } from "./flowLayer.ts";
import { kmParUnite, repereEn } from "./repere.ts";
import { numeroCommune } from "./tableCommunes.ts";
import { lisse, pxParKm, rgb } from "./volumes.ts";

/** Quadrillage : colonnes, lignes, côté d'une case en km, coin nord-ouest en Lambert 93 (tissu.py) */
export const TRAME = { large: 2528, haut: 2304, km: 0.5625, x0: -60, y1: 7240 };
/** Nombre de réductions par deux : 0,5625 km par fil au plus fin, 18 km au plus large */
export const REDUCTIONS = 5;
/** Un fil est à sa pleine grosseur à ces valeurs : kg de pesticides achetés par km², part de la limite au robinet */
export const PLEIN = { achats: 900, robinet: 1 };
/** Au-delà, une commune ne compte pas plus dans la moyenne de ses voisines */
const PLAFOND = { achats: 3000, robinet: 2 };
/** Finesse de l'étoffe : 0, des fils de 18 km ; chaque unité les partage en deux. Entre deux, un fondu. */
export function finesse(zoom: number, pxKm: number): number {
  const large = 11 + 11 * lisse(5.5, 9, zoom); // pixels, le fil le plus fin que l'on montre
  return Math.max(0, Math.min(12, Math.log2((2 * TRAME.km * 2 ** (REDUCTIONS - 1) * pxKm) / large)));
}
/** Grosseur d'un fil, de 0 à 1 */
export const grosseur = (v: number, plein: number) => Math.min(1, Math.sqrt(Math.max(0, v) / plein));

export type Etoffe = { niveaux: { large: number; haut: number; octets: Uint8Array }[] };
/** Pour chaque case : la grosseur du fil de chaîne puis de trame, de 1 à 255 ; 0 : hors du pays, ou pas d'analyse. */
export function tisser(ids: Uint32Array, large: number, haut: number, achats: Map<string, number>, robinet: Map<string, number>, reductions = REDUCTIONS): Etoffe {
  const table = [achats, robinet].map((m, k) => {
    const t = new Float32Array(202_000).fill(-1);
    const max = k ? PLAFOND.robinet : PLAFOND.achats;
    for (const [c, v] of m) t[numeroCommune(c)] = Math.min(max, v);
    return t;
  });
  const n = large * haut;
  // sommes et nombres de cases : la moyenne d'un fil large est celle de toute la surface qu'il couvre
  let [terre, a, b, nb] = [new Float32Array(n), new Float32Array(n), new Float32Array(n), new Float32Array(n)];
  for (let i = 0; i < n; i++) {
    const c = ids[i];
    if (!c) continue;
    terre[i] = 1;
    a[i] = Math.max(0, table[0][c] ?? 0);
    const v = table[1][c] ?? -1;
    if (v >= 0) [b[i], nb[i]] = [v, 1];
  }
  const niveaux: Etoffe["niveaux"] = [];
  for (let k = 0; ; k++) {
    const octets = new Uint8Array(large * haut * 2);
    const plein = 4 ** k;
    for (let i = 0; i < large * haut; i++) {
      if (terre[i] < plein * 0.4) continue;
      octets[2 * i] = 1 + Math.round(254 * grosseur(a[i] / terre[i], PLEIN.achats));
      if (nb[i]) octets[2 * i + 1] = 1 + Math.round(254 * grosseur(b[i] / nb[i], PLEIN.robinet));
    }
    niveaux.push({ large, haut, octets });
    if (k === reductions) return { niveaux };
    const [l2, h2] = [large >> 1, haut >> 1];
    const reduire = (de: Float32Array<ArrayBuffer>) => {
      const vers = new Float32Array(l2 * h2);
      for (let y = 0; y < h2; y++)
        for (let x = 0; x < l2; x++) {
          const i = 2 * y * large + 2 * x;
          vers[y * l2 + x] = de[i] + de[i + 1] + de[i + large] + de[i + large + 1];
        }
      return vers;
    };
    [terre, a, b, nb] = [terre, a, b, nb].map(reduire);
    [large, haut] = [l2, h2];
  }
}

const COTE = 24; // mailles de l'écran sur lesquelles les kilomètres sont calculés exactement
const VS = `#version 300 es
precision highp float;
layout(location=0) in vec4 a; // place depuis l'origine (Mercator), case la plus fine
uniform mat4 u_matrix;
out vec2 v_case;
void main() { v_case = a.zw; gl_Position = u_matrix * vec4(a.xy, 0.0, 1.0); }`;
const FS = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 v_case;
uniform sampler2D u_etoffe;
uniform float u_finesse;
uniform float u_sombre;
uniform float u_opacite;
uniform vec3 u_chaine[5];
uniform vec3 u_trame[5];
out vec4 o;
const float N = ${REDUCTIONS}.0;
vec3 rampe(vec3 c[5], float t) {
  float x = clamp(t, 0.0, 1.0) * 4.0;
  int i = int(min(x, 3.0));
  return mix(c[i], c[i + 1], x - float(i));
}
// fil de cette case : grosseur (0 à 1) ou -1 s'il n'y en a pas
vec2 fil(vec2 ij, float pas, int lod) {
  vec2 c = (ij + 0.5) * pas / exp2(float(lod));
  ivec2 t = textureSize(u_etoffe, lod);
  if (c.x < 0.0 || c.y < 0.0 || c.x >= float(t.x) || c.y >= float(t.y)) return vec2(-1.0);
  vec2 v = texelFetch(u_etoffe, ivec2(c), lod).rg * 255.0;
  return mix((v - 1.0) / 254.0, vec2(-1.0), lessThan(v, vec2(0.5)));
}
float epais(float t) { return t < 0.0 ? 0.0 : 0.13 + 0.34 * t; }
// deux nappes de fils passées l'une dans l'autre ; rend une couleur prémultipliée
vec4 tissu(float n) {
  float pas = exp2(N - n); // cases fines par fil
  int lod = int(max(0.0, N - n));
  vec2 g = v_case / pas;
  vec2 ij = floor(g), f = g - ij - 0.5; // x vers l'est, y vers le sud
  float px = max(fwidth(v_case.x), fwidth(v_case.y)) / pas; // un pixel, en largeurs de fil
  vec2 ici = fil(ij, pas, lod);
  // le long d'un fil, la grosseur passe sans marche d'une case à la suivante
  vec2 s = vec2(f.x < 0.0 ? -1.0 : 1.0, f.y < 0.0 ? -1.0 : 1.0);
  float a2 = fil(ij + vec2(0.0, s.y), pas, lod).x, b2 = fil(ij + vec2(s.x, 0.0), pas, lod).y;
  vec2 loin = abs(f);
  float ea = mix(epais(ici.x), 0.5 * (epais(ici.x) + epais(a2)), smoothstep(0.0, 0.5, loin.y));
  float eb = mix(epais(ici.y), 0.5 * (epais(ici.y) + epais(b2)), smoothstep(0.0, 0.5, loin.x));
  float ta = ici.x < 0.0 ? a2 : a2 < 0.0 ? ici.x : mix(ici.x, 0.5 * (ici.x + a2), smoothstep(0.0, 0.5, loin.y));
  float tb = ici.y < 0.0 ? b2 : b2 < 0.0 ? ici.y : mix(ici.y, 0.5 * (ici.y + b2), smoothstep(0.0, 0.5, loin.x));
  float ca = ea > 0.02 ? clamp((ea - loin.x) / px + 0.5, 0.0, 1.0) : 0.0;
  float cb = eb > 0.02 ? clamp((eb - loin.y) / px + 0.5, 0.0, 1.0) : 0.0;
  // dessus, dessous : un croisement sur deux
  float sens = mod(ij.x + ij.y, 2.0) < 0.5 ? 1.0 : -1.0;
  float za = sens * cos(3.14159 * f.y), zb = -sens * cos(3.14159 * f.x);
  float devant = clamp((za - zb) * 6.0 + 0.5, 0.0, 1.0); // 1 : la chaîne passe devant
  // relief : fil rond, bosselé, lumière du nord-ouest ; il s'éteint quand les fils ne font plus que quelques pixels
  float net = smoothstep(0.20, 0.07, px);
  float xa = clamp(f.x / max(ea, 0.02), -1.0, 1.0), xb = clamp(f.y / max(eb, 0.02), -1.0, 1.0);
  float la = 1.0 - 0.34 * xa * xa - 0.17 * xa + 0.10 * za + 0.10 * sens * sin(3.14159 * f.y) * -1.0;
  float lb = 1.0 - 0.34 * xb * xb - 0.17 * xb + 0.10 * zb + 0.10 * sens * sin(3.14159 * f.x);
  // torsion des brins, visible de près
  float brin = smoothstep(0.045, 0.02, px);
  la *= 1.0 + 0.10 * brin * sin((g.y * 9.0 + xa * 1.3) * 6.28318);
  lb *= 1.0 + 0.10 * brin * sin((g.x * 9.0 + xb * 1.3) * 6.28318);
  // le fil du dessous est à l'ombre de celui qui le croise
  float ombre = 0.42;
  la *= 1.0 - ombre * (1.0 - devant) * smoothstep(eb + 0.16, eb, loin.y) * step(0.02, eb);
  lb *= 1.0 - ombre * devant * smoothstep(ea + 0.16, ea, loin.x) * step(0.02, ea);
  la = mix(0.94, la, max(net, 0.35));
  lb = mix(0.94, lb, max(net, 0.35));
  vec3 A = rampe(u_chaine, ta) * mix(1.0, 1.06, u_sombre) * la, B = rampe(u_trame, tb) * mix(1.0, 1.06, u_sombre) * lb;
  vec4 r = devant > 0.5 ? mix(vec4(B * cb, cb), vec4(A, 1.0), ca) : mix(vec4(A * ca, ca), vec4(B, 1.0), cb);
  // entre les fils, un peu d'ombre sur le fond
  float pays = max(step(0.0, ici.x), max(ca, cb));
  float jour = pays * (1.0 - r.a) * mix(0.16, 0.42, u_sombre);
  return vec4(clamp(r.rgb, 0.0, 1.0), r.a + jour);
}
void main() {
  float n = floor(u_finesse), t = smoothstep(0.72, 1.0, u_finesse - n);
  vec4 c = tissu(n);
  if (t > 0.0) c = mix(c, tissu(n + 1.0), t);
  if (c.a <= 0.0) discard;
  o = c * u_opacite;
}`;

export class TissuLayer implements CustomLayerInterface {
  readonly type = "custom" as const;
  readonly renderingMode = "2d" as const;
  readonly id: string;
  private map: MLMap | null = null;
  private prog: WebGLProgram | null = null;
  private loc: Record<string, WebGLUniformLocation | null> = {};
  private texture: WebGLTexture | null = null;
  private vbo: WebGLBuffer | null = null;
  private ibo: WebGLBuffer | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private etoffe: Etoffe | null = null;
  private envoyee: Etoffe | null = null;
  private visible = false;
  private debut = 0;
  private readonly sombre: boolean;

  constructor(id: string, sombre: boolean) {
    this.id = id;
    this.sombre = sombre;
  }
  onAdd(map: MLMap) {
    this.map = map;
  }
  onRemove(_m: MLMap, gl: WebGL2RenderingContext) {
    gl.deleteProgram(this.prog);
    gl.deleteTexture(this.texture);
    gl.deleteBuffer(this.vbo);
    gl.deleteBuffer(this.ibo);
    gl.deleteVertexArray(this.vao);
    this.prog = this.texture = this.vbo = this.ibo = this.vao = this.envoyee = null;
  }
  get prete() {
    return !!this.etoffe;
  }
  setEtoffe(e: Etoffe) {
    this.etoffe = e;
    this.debut = performance.now();
    this.map?.triggerRepaint();
  }
  setVisible(v: boolean) {
    if (v === this.visible) return;
    this.visible = v;
    this.map?.triggerRepaint();
  }

  private preparer(gl: WebGL2RenderingContext): boolean {
    if (!this.prog) {
      this.prog = compileProgram(gl, VS, FS);
      if (!this.prog) return false;
      for (const u of ["u_matrix", "u_etoffe", "u_finesse", "u_sombre", "u_opacite", "u_chaine", "u_trame"]) this.loc[u] = gl.getUniformLocation(this.prog, u);
      this.vbo = gl.createBuffer();
      this.ibo = gl.createBuffer();
      this.vao = gl.createVertexArray();
      gl.bindVertexArray(this.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);
      const s = COTE + 1;
      const i: number[] = [];
      for (let y = 0; y < COTE; y++) for (let x = 0; x < COTE; x++) i.push(y * s + x, y * s + x + 1, (y + 1) * s + x, y * s + x + 1, (y + 1) * s + x + 1, (y + 1) * s + x);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(i), gl.STATIC_DRAW);
    }
    if (this.etoffe !== this.envoyee) {
      gl.deleteTexture(this.texture);
      this.texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.texture);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      this.etoffe!.niveaux.forEach((n, k) => gl.texImage2D(gl.TEXTURE_2D, k, gl.RG8, n.large, n.haut, 0, gl.RG, gl.UNSIGNED_BYTE, n.octets));
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, this.etoffe!.niveaux.length - 1);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST_MIPMAP_NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      this.envoyee = this.etoffe;
    }
    return true;
  }

  render(gl: WebGL2RenderingContext, args: CustomRenderMethodInput) {
    const { map } = this;
    if (!map || !this.visible || !this.etoffe) return;
    const b = map.getBounds();
    // hors de métropole, le quadrillage n'existe pas : les aplats y restent
    const [o, e, n, s] = [Math.max(b.getWest(), -6.9), Math.min(b.getEast(), 11.9), Math.min(b.getNorth(), 52.9), Math.max(b.getSouth(), 40.1)];
    if (o >= e || s >= n) return;
    gl.activeTexture(gl.TEXTURE0);
    if (!this.preparer(gl)) return;
    const [x0, x1, y0, y1] = [mercX(o), mercX(e), mercY(n), mercY(s)];
    const [ox, oy] = [(x0 + x1) / 2, (y0 + y1) / 2];
    const r = repereEn(3, 46.5);
    const d = new Float32Array((COTE + 1) ** 2 * 4);
    let k = 0;
    for (let j = 0; j <= COTE; j++)
      for (let i = 0; i <= COTE; i++) {
        const [x, y] = [x0 + ((x1 - x0) * i) / COTE, y0 + ((y1 - y0) * j) / COTE];
        const [a, c] = r.vers(x, y);
        d.set([x - ox, y - oy, (a - TRAME.x0) / TRAME.km, (TRAME.y1 - c) / TRAME.km], k);
        k += 4;
      }
    const m = args.defaultProjectionData.mainMatrix as ArrayLike<number>;
    const mat = new Float32Array(16);
    for (let i = 0; i < 12; i++) mat[i] = m[i];
    for (let i = 0; i < 4; i++) mat[12 + i] = m[i] * ox + m[4 + i] * oy + m[12 + i];
    const z = map.getZoom();
    const f = FILS[this.sombre ? "sombre" : "papier"];
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.STENCIL_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this.prog);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    const { loc } = this;
    gl.uniform1i(loc.u_etoffe, 0);
    gl.uniformMatrix4fv(loc.u_matrix, false, mat);
    gl.uniform1f(loc.u_finesse, finesse(z, pxParKm(z, kmParUnite(46.5))));
    gl.uniform1f(loc.u_sombre, this.sombre ? 1 : 0);
    // l'étoffe apparaît en douceur ; de tout près, elle laisse voir les rues
    const t = lisse(0, 1, (performance.now() - this.debut) / 450);
    gl.uniform1f(loc.u_opacite, t * (1 - 0.35 * lisse(12, 14.5, z)));
    gl.uniform3fv(loc.u_chaine, f.chaine.flatMap(rgb));
    gl.uniform3fv(loc.u_trame, f.trame.flatMap(rgb));
    gl.drawElements(gl.TRIANGLES, COTE * COTE * 6, gl.UNSIGNED_SHORT, 0);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    if (t < 1) map.triggerRepaint();
  }
}

/** Lit le quadrillage : l'identifiant de la commune de chaque case. */
export async function lireQuadrillage(): Promise<Uint32Array> {
  const r = await fetch("/data/rendus/tissu.webp");
  if (!r.ok) throw new Error(String(r.status));
  const img = await createImageBitmap(await r.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  const c = document.createElement("canvas");
  [c.width, c.height] = [img.width, img.height];
  const x = c.getContext("2d", { willReadFrequently: true })!;
  x.drawImage(img, 0, 0);
  const d = x.getImageData(0, 0, img.width, img.height).data;
  img.close();
  const ids = new Uint32Array(d.length / 4);
  for (let i = 0; i < ids.length; i++) ids[i] = (d[4 * i] << 16) | (d[4 * i + 1] << 8) | d[4 * i + 2];
  return ids;
}
