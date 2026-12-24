// Silhouette de la France en image, tirée du même contour que le voile (france.json) : les champs calculés
// sur la carte graphique s'y découpent au pixel, le vent et les valeurs semées savent s'ils sont dedans.
import { type Etats, resumer } from "./blocs.ts";
import { OMBRAGE } from "./socle.ts";
import { contourFrance } from "./masque.ts";

export type MasqueFrance = {
  /** blanc dans le pays, noir dehors ; emprise Mercator `rect` */
  canvas: HTMLCanvasElement;
  /** x0, y0, x1, y1 en Mercator normalisé (0..1, y vers le sud) */
  rect: [number, number, number, number];
  /** présence du pays autour d'un point Mercator, très adoucie : 1 au cœur, 0,5 sur la côte, 0 au large */
  doux: (x: number, y: number) => number;
  /** où sont la terre et la mer, en gros (calculé au premier appel) */
  etats: () => Etats;
};

const T = 2048;
const N = 96;
const mercX = (lon: number) => (lon + 180) / 360;
const mercY = (lat: number) => 0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI);

const masques = new Map<string, Promise<MasqueFrance | null>>();

/** `emprise` : la métropole par défaut, ou celle d'un territoire d'outre-mer. */
export function masqueFrance(emprise: readonly [number, number, number, number] = OMBRAGE): Promise<MasqueFrance | null> {
  const cle = emprise.join();
  const deja = masques.get(cle);
  if (deja) return deja;
  const masque = contourFrance().then((polys) => {
    if (!polys) {
      masques.delete(cle); // réseau coupé : on pourra réessayer
      return null;
    }
    const [o, s, e, n] = emprise;
    const rect: MasqueFrance["rect"] = [mercX(o), mercY(n), mercX(e), mercY(s)];
    const [x0, y0, x1, y1] = rect;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = T;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillRect(0, 0, T, T);
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    for (const p of polys)
      p[0].forEach(([lon, lat], i) => {
        const x = ((mercX(lon) - x0) / (x1 - x0)) * T;
        const y = ((mercY(lat) - y0) / (y1 - y0)) * T;
        if (i) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      });
    ctx.fill();

    // version réduite par moitiés successives (une seule réduction sauterait des pixels)
    let petit = canvas;
    for (let t = T / 2; t > N; t = Math.ceil(t / 2)) petit = reduire(petit, t);
    petit = reduire(petit, N);
    const px = petit.getContext("2d")!.getImageData(0, 0, N, N).data;
    const v = (i: number, j: number) => (i < 0 || j < 0 || i >= N || j >= N ? 0 : px[(j * N + i) * 4] / 255);
    const doux = (x: number, y: number) => {
      const fx = ((x - x0) / (x1 - x0)) * N - 0.5;
      const fy = ((y - y0) / (y1 - y0)) * N - 0.5;
      const i = Math.floor(fx);
      const j = Math.floor(fy);
      const tx = fx - i;
      const ty = fy - j;
      return (v(i, j) * (1 - tx) + v(i + 1, j) * tx) * (1 - ty) + (v(i, j + 1) * (1 - tx) + v(i + 1, j + 1) * tx) * ty;
    };
    let etats: Etats | null = null;
    return { canvas, rect, doux, etats: () => (etats ??= resumer(ctx.getImageData(0, 0, T, T).data, T, T / 8)) };
  });
  masques.set(cle, masque);
  return masque;
}

function reduire(src: HTMLCanvasElement, t: number) {
  const c = document.createElement("canvas");
  c.width = c.height = t;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, 0, 0, t, t);
  return c;
}

/** Envoie la silhouette dans une texture à mipmaps (les niveaux hauts servent de version floue). */
export function textureMasque(gl: WebGL2RenderingContext, m: MasqueFrance): WebGLTexture | null {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  // MapLibre règle ces états de dépôt pour ses propres images : on les fixe, on les rend neutres
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, m.canvas);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return tex;
}
