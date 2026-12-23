import type { Map as MLMap } from "maplibre-gl";
import type { AirGrid } from "./grid";

type Wind = NonNullable<AirGrid["wind"]>;
export type Emitter = { lon: number; lat: number; w: number; rank: number }; // w : poids 0..1 (racine des rejets)

const MAX = 5000;
const mercX = (lon: number) => (lon + 180) / 360;
const mercY = (lat: number) => 0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI);

// Panaches : des bouffées partent des plus gros émetteurs et dérivent avec le vent réel du moment.
// C'est une illustration (direction du vent et poids des rejets sont réels, la forme du panache ne l'est pas),
// pas un modèle de dispersion.
export class PlumeLayer {
  private ctx: CanvasRenderingContext2D | null;
  private px = new Float32Array(MAX);
  private py = new Float32Array(MAX);
  private age = new Float32Array(MAX);
  private life = new Float32Array(MAX);
  private size = new Float32Array(MAX);
  private hue = new Float32Array(MAX);
  private n = 0;
  private raf = 0;
  private running = false;
  private wind: Wind | null = null;
  private t = 0;
  private emitters: Emitter[] = [];
  private sprites: HTMLCanvasElement[] = [];
  private w = 1;
  private h = 1;
  private onResize = () => this.resize();

  constructor(
    private map: MLMap,
    private canvas: HTMLCanvasElement,
    papier = false,
  ) {
    this.ctx = canvas.getContext("2d");
    // quatre teintes, de l'ambre au magenta, comme les disques de la vue Industrie
    // sur le papier, la même encre violette que les disques
    for (const c of papier ? ["150,92,178", "134,58,170", "112,44,150", "84,28,122"] : ["251,146,60", "249,105,77", "244,63,94", "217,70,239"]) {
      const s = document.createElement("canvas");
      s.width = s.height = 64;
      const g = s.getContext("2d")!;
      const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      grd.addColorStop(0, `rgba(${c},0.2)`);
      grd.addColorStop(0.4, `rgba(${c},0.07)`);
      grd.addColorStop(1, `rgba(${c},0)`);
      g.fillStyle = grd;
      g.fillRect(0, 0, 64, 64);
      this.sprites.push(s);
    }
    this.resize();
    map.on("resize", this.onResize);
  }

  setWind(w: Wind | null, t: number) {
    this.wind = w;
    this.t = t;
  }

  setEmitters(e: Emitter[]) {
    this.emitters = e;
    this.n = 0;
  }

  setActive(on: boolean) {
    if (on === this.running) return;
    this.running = on;
    this.canvas.style.opacity = on ? "1" : "0";
    if (on) this.raf = requestAnimationFrame(this.frame);
    else {
      cancelAnimationFrame(this.raf);
      this.ctx?.clearRect(0, 0, this.canvas.width, this.canvas.height);
      this.n = 0;
    }
  }

  destroy() {
    this.setActive(false);
    this.map.off("resize", this.onResize);
  }

  private resize() {
    const r = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = Math.max(1, r.width);
    this.h = Math.max(1, r.height);
    this.canvas.width = Math.round(this.w * dpr);
    this.canvas.height = Math.round(this.h * dpr);
    this.ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private sample(lon: number, lat: number, out: Float32Array): boolean {
    const w = this.wind;
    if (!w) return false;
    const u = w.u[this.t];
    const v = w.v[this.t];
    if (!u || !v) return false;
    const nx = w.lons.length;
    const ny = w.lats.length;
    const fx = Math.max(0, Math.min(nx - 1, (lon - w.lons[0]) / (w.lons[1] - w.lons[0])));
    const fy = Math.max(0, Math.min(ny - 1, (lat - w.lats[0]) / (w.lats[1] - w.lats[0])));
    const x0 = Math.min(Math.floor(fx), nx - 2);
    const y0 = Math.min(Math.floor(fy), ny - 2);
    const tx = fx - x0;
    const ty = fy - y0;
    const i = y0 * nx + x0;
    out[0] = u[i] * (1 - tx) * (1 - ty) + u[i + 1] * tx * (1 - ty) + u[i + nx] * (1 - tx) * ty + u[i + nx + 1] * tx * ty;
    out[1] = v[i] * (1 - tx) * (1 - ty) + v[i + 1] * tx * (1 - ty) + v[i + nx] * (1 - tx) * ty + v[i + nx + 1] * tx * ty;
    return true;
  }

  private frame = () => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.frame);
    const ctx = this.ctx;
    if (!ctx) return;
    const { map, w, h } = this;
    const world = 512 * 2 ** map.getZoom();
    const c = map.getCenter();
    const x0 = mercX(c.lng) - w / 2 / world;
    const y0 = mercY(c.lat) - h / 2 / world;
    ctx.clearRect(0, 0, w, h);
    if (!this.emitters.length) return;

    // naissances : les émetteurs visibles soufflent en proportion de leur poids
    const uv = new Float32Array(2);
    for (const e of this.emitters) {
      const ex = mercX(e.lon);
      const ey = mercY(e.lat);
      const sx = (ex - x0) * world;
      const sy = (ey - y0) * world;
      if (sx < -80 || sy < -80 || sx > w + 80 || sy > h + 80) continue;
      if (Math.random() > 0.06 + 0.4 * e.w || this.n >= MAX) continue;
      const i = this.n++;
      this.px[i] = ex;
      this.py[i] = ey;
      this.age[i] = 0;
      this.life[i] = 110 + Math.random() * 130 * (0.4 + e.w);
      this.size[i] = 4 + 10 * e.w;
      this.hue[i] = Math.min(3, Math.floor(e.rank * 4));
    }

    ctx.globalCompositeOperation = "lighter";
    const k = 0.11 / world; // dérive par image pour 1 m/s : le panache s'étire sur quelques dizaines de pixels
    for (let i = 0; i < this.n; i++) {
      const a = ++this.age[i] / this.life[i];
      if (a >= 1) {
        // on remplace par la dernière particule
        const j = --this.n;
        this.px[i] = this.px[j];
        this.py[i] = this.py[j];
        this.age[i] = this.age[j];
        this.life[i] = this.life[j];
        this.size[i] = this.size[j];
        this.hue[i] = this.hue[j];
        i--;
        continue;
      }
      const lon = this.px[i] * 360 - 180;
      const lat = (Math.atan(Math.exp((0.5 - this.py[i]) * 2 * Math.PI)) * 360) / Math.PI - 90;
      if (this.sample(lon, lat, uv)) {
        // vent réel, plus une petite agitation qui élargit le panache en s'éloignant
        const jit = (0.35 + a) * 0.9;
        this.px[i] += (uv[0] + (Math.random() - 0.5) * jit * 3) * k + (0.25 * (Math.random() - 0.5)) / world;
        this.py[i] -= (uv[1] + (Math.random() - 0.5) * jit * 3) * k + (0.25 * (Math.random() - 0.5)) / world;
      }
      const sx = (this.px[i] - x0) * world;
      const sy = (this.py[i] - y0) * world;
      const r = this.size[i] * (0.5 + 2.2 * a);
      if (sx < -r || sy < -r || sx > w + r || sy > h + r) continue;
      ctx.globalAlpha = Math.min(1, a * 8) * (1 - a) ** 1.5 * 0.9;
      ctx.drawImage(this.sprites[this.hue[i]], sx - r, sy - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  };
}
