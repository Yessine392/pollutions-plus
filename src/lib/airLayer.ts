// Champ de l'air calculé sur la carte graphique (WebGL2). La grille du modèle (une valeur tous les 0,7°)
// part telle quelle dans une petite texture ; chaque pixel de l'écran refait l'interpolation bicubique
// (la même que sampleGridSmooth, donc la même valeur que sous le curseur). Avant, une image de 520 pixels
// était étirée sur tout l'écran : couleurs et lignes de niveau devenaient floues en zoomant.
//
// - deux heures dans la texture (rouge : avant, vert : après) : la lecture glisse de l'une à l'autre ;
// - découpe au contour du pays ; au-delà, le champ continue en transparence puis s'éteint ;
// - marches douces entre les paliers de la légende, lignes de niveau, trait franc sur la valeur guide.
import type { CustomLayerInterface, CustomRenderMethodInput, Map as MLMap } from "maplibre-gl";
import { compileProgram, mercX, mercY } from "./flowLayer.ts";
import { textureMasque, type MasqueFrance } from "./franceMask.ts";
import type { AirGrid } from "./grid.ts";

const VS = `#version 300 es
precision highp float;
uniform mat4 u_matrix;
uniform vec4 u_rect; // x0, y0, x1, y1 Mercator
out vec2 v_m;
void main() {
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  v_m = mix(u_rect.xy, u_rect.zw, c);
  gl_Position = u_matrix * vec4(v_m, 0.0, 1.0);
}`;

const FS = `#version 300 es
precision highp float;
in vec2 v_m;
uniform highp sampler2D u_grid;
uniform sampler2D u_lut;
uniform sampler2D u_mask;
uniform vec4 u_geo;      // lon0, lat0, pas lon, pas lat
uniform vec4 u_maskRect;
uniform float u_clip;
uniform float u_mix;
uniform float u_top;
uniform float u_guide;
uniform float u_opacity;
uniform float u_bands[7];
out vec4 o;
const float PI = 3.141592653589793;

vec4 poids(float s) {
  float s2 = s * s, s3 = s2 * s;
  return 0.5 * vec4(-s + 2.0 * s2 - s3, 2.0 - 5.0 * s2 + 3.0 * s3, s + 4.0 * s2 - 3.0 * s3, s3 - s2);
}
float valeur(vec2 g) {
  ivec2 n = textureSize(u_grid, 0);
  vec2 b = min(floor(g), vec2(n) - 2.0);
  vec4 wx = poids(g.x - b.x), wy = poids(g.y - b.y);
  vec2 v = vec2(0.0);
  for (int j = 0; j < 4; j++)
    for (int i = 0; i < 4; i++)
      v += wx[i] * wy[j] * texelFetch(u_grid, clamp(ivec2(b) + ivec2(i - 1, j - 1), ivec2(0), n - 1), 0).rg;
  return max(0.0, mix(v.x, v.y, u_mix));
}
float trait(float v, float niveau, float largeur, float pente) {
  return 1.0 - smoothstep(largeur * 0.5, largeur * 0.5 + 1.0, abs(v - niveau) / pente);
}
void main() {
  float lon = v_m.x * 360.0 - 180.0;
  float lat = degrees(2.0 * atan(exp((0.5 - v_m.y) * 2.0 * PI)) - PI * 0.5);
  vec2 g = (vec2(lon, lat) - u_geo.xy) / u_geo.zw;
  float v = valeur(g);
  float pente = max(fwidth(v), 1e-5);

  vec3 rgb = texture(u_lut, vec2(clamp(v / u_top, 0.0, 1.0), 0.5)).rgb;
  // marche douce : chaque palier part un peu plus sombre qu'il ne finit, on compte les niveaux d'un coup d'œil
  float marche = 0.0;
  for (int i = 0; i < 6; i++)
    if (v >= u_bands[i] && v < u_bands[i + 1]) marche = (v - u_bands[i]) / (u_bands[i + 1] - u_bands[i]);
  rgb *= 0.9 + 0.16 * marche;

  float lignes = 0.0;
  for (int i = 1; i < 6; i++) if (abs(u_bands[i] - u_guide) > 1e-3) lignes = max(lignes, trait(v, u_bands[i], 0.5, pente));
  rgb = mix(rgb, vec3(1.0), lignes * 0.22);
  // trop plat pour porter une ligne : elle s'étalerait en tache
  float franc = smoothstep(0.0, 0.0006, pente / u_guide);
  float guide = trait(v, u_guide, 1.5, pente) * franc;
  rgb = mix(rgb, vec3(1.0, 0.98, 0.94), guide * 0.85);

  float a = 0.6 + 0.3 * min(1.0, v / u_guide);
  a = max(a, guide * 0.95);

  vec2 m = (v_m - u_maskRect.xy) / (u_maskRect.zw - u_maskRect.xy);
  bool dansEmprise = all(greaterThan(m, vec2(0.0))) && all(lessThan(m, vec2(1.0)));
  float dedans = dansEmprise ? texture(u_mask, m).r : 0.0;
  float proche = dansEmprise ? textureLod(u_mask, m, 6.0).r * 0.5 + textureLod(u_mask, m, 7.0).r * 0.5 : 0.0;
  vec2 bord = min(g, vec2(textureSize(u_grid, 0) - 1) - g);
  float fondu = smoothstep(0.0, 2.2, min(bord.x, bord.y));
  float dehors = mix(1.0, 0.42 * smoothstep(0.0, 0.5, proche), u_clip);
  a *= mix(dehors, 1.0, dedans) * fondu * u_opacity;
  o = vec4(rgb * a, a);
}`;

const UNIFORMES = ["u_matrix", "u_rect", "u_grid", "u_lut", "u_mask", "u_geo", "u_maskRect", "u_clip", "u_mix", "u_top", "u_guide", "u_opacity", "u_bands"] as const;

export type EchelleAir = { bands: number[]; guide: number; color: (v: number) => [number, number, number] };

export class AirLayer implements CustomLayerInterface {
  readonly type = "custom" as const;
  readonly renderingMode = "2d" as const;
  readonly id: string;
  private map: MLMap | null = null;
  private prog: WebGLProgram | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private loc: Partial<Record<(typeof UNIFORMES)[number], WebGLUniformLocation | null>> = {};
  private grille: WebGLTexture | null = null;
  private lut: WebGLTexture | null = null;
  private masqueTex: WebGLTexture | null = null;
  private masque: MasqueFrance | null = null;
  private echec = false;

  private grid: AirGrid | null = null;
  private echelle: EchelleAir | null = null;
  private avant: Float32Array | null = null;
  private apres: Float32Array | null = null;
  private debut = 0;
  private duree = 0;
  private grilleSale = false;
  private lutSale = false;
  private opacite = 0;
  private decoupe = true;

  constructor(id: string) {
    this.id = id;
  }

  onAdd(map: MLMap) {
    this.map = map;
  }

  onRemove(_map: MLMap, gl: WebGL2RenderingContext) {
    for (const t of [this.grille, this.lut, this.masqueTex]) gl.deleteTexture(t);
    gl.deleteVertexArray(this.vao);
    gl.deleteProgram(this.prog);
  }

  setMasque(m: MasqueFrance | null) {
    this.masque = m;
    this.map?.triggerRepaint();
  }

  /** `opacite` 0 : couche éteinte ; `decoupe` : s'arrêter au contour du pays. */
  setRendu(opacite: number, decoupe: boolean) {
    this.opacite = opacite;
    this.decoupe = decoupe;
    this.map?.triggerRepaint();
  }

  private part() {
    return this.duree ? Math.min(1, (performance.now() - this.debut) / this.duree) : 1;
  }

  /** Passe à une nouvelle heure, en `duree` ms depuis ce qui est affiché (y compris au milieu d'un fondu). */
  setFrame(grid: AirGrid, valeurs: number[], echelle: EchelleAir, memePolluant: boolean, duree: number) {
    const cible = Float32Array.from(valeurs);
    const k = this.part();
    const { avant, apres } = this;
    const suite = memePolluant && duree > 0 && avant && apres && apres.length === cible.length;
    this.avant = suite ? apres.map((v, i) => avant[i] + (v - avant[i]) * k) : cible;
    this.apres = cible;
    this.duree = suite ? duree : 0;
    this.debut = performance.now();
    this.grid = grid;
    this.grilleSale = true;
    if (!memePolluant || !this.echelle) {
      this.echelle = echelle;
      this.lutSale = true;
    }
    this.map?.triggerRepaint();
  }

  private init(gl: WebGL2RenderingContext) {
    this.prog = compileProgram(gl, VS, FS);
    if (!this.prog) {
      this.echec = true;
      return;
    }
    for (const u of UNIFORMES) this.loc[u] = gl.getUniformLocation(this.prog, u);
    this.vao = gl.createVertexArray();
    this.grille = gl.createTexture();
    this.lut = gl.createTexture();
  }

  private texture(gl: WebGL2RenderingContext, tex: WebGLTexture | null, filtre: number, envoyer: () => void) {
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    envoyer();
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filtre);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filtre);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  render(gl: WebGL2RenderingContext, args: CustomRenderMethodInput) {
    if (this.opacite <= 0 || this.echec || !this.grid || !this.apres || !this.avant || !this.echelle) return;
    if (!this.prog) this.init(gl);
    if (!this.prog) return;
    const { lats, lons } = this.grid;
    const nx = lons.length;
    const ny = lats.length;
    const { bands, guide, color } = this.echelle;
    const top = bands[bands.length - 1];

    if (this.grilleSale) {
      this.grilleSale = false;
      const { avant, apres } = this;
      const d = new Float32Array(nx * ny * 2);
      for (let i = 0; i < nx * ny; i++) {
        d[i * 2] = avant[i];
        d[i * 2 + 1] = apres[i];
      }
      this.texture(gl, this.grille, gl.NEAREST, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG32F, nx, ny, 0, gl.RG, gl.FLOAT, d));
    }
    if (this.lutSale) {
      this.lutSale = false;
      const n = 1024;
      const d = new Uint8Array(n * 4);
      for (let i = 0; i < n; i++) d.set([...color((i / (n - 1)) * top), 255], i * 4);
      this.texture(gl, this.lut, gl.LINEAR, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, n, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, d));
    }
    if (this.masque && !this.masqueTex) this.masqueTex = textureMasque(gl, this.masque);

    const L = this.loc;
    gl.useProgram(this.prog);
    gl.bindVertexArray(this.vao);
    [this.grille, this.lut, this.masqueTex].forEach((t, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
    });
    gl.uniform1i(L.u_grid!, 0);
    gl.uniform1i(L.u_lut!, 1);
    gl.uniform1i(L.u_mask!, 2);
    gl.uniformMatrix4fv(L.u_matrix!, false, new Float32Array(args.defaultProjectionData.mainMatrix as ArrayLike<number>));
    gl.uniform4f(L.u_rect!, mercX(lons[0]), mercY(lats[ny - 1]), mercX(lons[nx - 1]), mercY(lats[0]));
    gl.uniform4f(L.u_geo!, lons[0], lats[0], lons[1] - lons[0], lats[1] - lats[0]);
    gl.uniform4f(L.u_maskRect!, ...(this.masque?.rect ?? ([0, 0, 1, 1] as [number, number, number, number])));
    gl.uniform1f(L.u_clip!, this.decoupe && this.masqueTex ? 1 : 0);
    const k = this.part();
    gl.uniform1f(L.u_mix!, k);
    gl.uniform1f(L.u_top!, top);
    gl.uniform1f(L.u_guide!, guide);
    gl.uniform1f(L.u_opacity!, this.opacite);
    gl.uniform1fv(L.u_bands!, bands);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.STENCIL_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
    if (k < 1) this.map?.triggerRepaint();
  }
}
