import type { Map as MLMap } from "maplibre-gl";
import type { AirGrid } from "./grid";

type Wind = NonNullable<AirGrid["wind"]>;
type P = { lon: number; lat: number; age: number; life: number };

// Particules portées par le vent, dessinées sur un canvas posé au-dessus de la carte.
export class WindLayer {
  private ctx: CanvasRenderingContext2D;
  private parts: P[] = [];
  private raf = 0;
  private wind: Wind | null = null;
  private t = 0;
  private running = false;
  private onMove = () => this.clear();
  private onResize = () => this.resize();

  constructor(
    private map: MLMap,
    private canvas: HTMLCanvasElement,
  ) {
    this.ctx = canvas.getContext("2d")!;
    this.resize();
    map.on("move", this.onMove);
    map.on("resize", this.onResize);
  }

  setWind(w: Wind | null, t: number) {
    this.wind = w;
    this.t = t;
  }

  setActive(on: boolean) {
    if (on === this.running) return;
    this.running = on;
    this.canvas.style.opacity = on ? "1" : "0";
    if (on) {
      this.clear();
      this.raf = requestAnimationFrame(this.frame);
    } else cancelAnimationFrame(this.raf);
  }

  destroy() {
    this.setActive(false);
    this.map.off("move", this.onMove);
    this.map.off("resize", this.onResize);
  }

  private resize() {
    const r = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(r.width * dpr);
    this.canvas.height = Math.round(r.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.clear();
  }

  private clear() {
    const r = this.canvas.getBoundingClientRect();
    this.ctx.clearRect(0, 0, r.width, r.height);
  }

  private sample(lon: number, lat: number): [number, number] | null {
    const w = this.wind;
    if (!w) return null;
    const u = w.u[this.t];
    const v = w.v[this.t];
    if (!u || !v) return null;
    const nx = w.lons.length;
    const ny = w.lats.length;
    const fx = (lon - w.lons[0]) / (w.lons[1] - w.lons[0]);
    const fy = (lat - w.lats[0]) / (w.lats[1] - w.lats[0]);
    if (fx < 0 || fy < 0 || fx > nx - 1 || fy > ny - 1) return null;
    const x0 = Math.min(Math.floor(fx), nx - 2);
    const y0 = Math.min(Math.floor(fy), ny - 2);
    const tx = fx - x0;
    const ty = fy - y0;
    const i = y0 * nx + x0;
    const mix = (a: number[]) =>
      a[i] * (1 - tx) * (1 - ty) + a[i + 1] * tx * (1 - ty) + a[i + nx] * (1 - tx) * ty + a[i + nx + 1] * tx * ty;
    return [mix(u), mix(v)];
  }

  private spawn(p: P, b: { w: number; e: number; s: number; n: number }) {
    p.lon = b.w + Math.random() * (b.e - b.w);
    p.lat = b.s + Math.random() * (b.n - b.s);
    p.age = 0;
    p.life = 40 + Math.random() * 80;
  }

  private frame = () => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.frame);
    const w = this.wind;
    if (!w) return;
    const { ctx, map } = this;
    const r = this.canvas.getBoundingClientRect();
    const mb = map.getBounds();
    const b = {
      w: Math.max(mb.getWest(), w.lons[0]),
      e: Math.min(mb.getEast(), w.lons[w.lons.length - 1]),
      s: Math.max(mb.getSouth(), w.lats[0]),
      n: Math.min(mb.getNorth(), w.lats[w.lats.length - 1]),
    };
    if (b.e <= b.w || b.n <= b.s) return;

    const target = Math.round(Math.min(2600, Math.max(500, (r.width * r.height) / 520)));
    while (this.parts.length < target) {
      const p = { lon: 0, lat: 0, age: 0, life: 0 };
      this.spawn(p, b);
      p.age = Math.random() * p.life;
      this.parts.push(p);
    }
    this.parts.length = target;

    // les traînées s'effacent progressivement
    ctx.globalCompositeOperation = "destination-out";
    ctx.fillStyle = "rgba(0,0,0,0.07)";
    ctx.fillRect(0, 0, r.width, r.height);
    ctx.globalCompositeOperation = "source-over";
    ctx.lineWidth = 1.1;
    ctx.lineCap = "round";

    const degPerPx = 360 / (512 * 2 ** map.getZoom());
    const k = 0.22; // pixels par image pour 1 m/s
    for (const p of this.parts) {
      const uv = this.sample(p.lon, p.lat);
      if (!uv || p.age++ > p.life) {
        this.spawn(p, b);
        continue;
      }
      const a = map.project([p.lon, p.lat]);
      p.lon += uv[0] * k * degPerPx;
      p.lat += uv[1] * k * degPerPx * Math.cos((p.lat * Math.PI) / 180);
      const c = map.project([p.lon, p.lat]);
      const sp = Math.hypot(uv[0], uv[1]);
      const fade = Math.min(1, p.age / 10, (p.life - p.age) / 10);
      ctx.strokeStyle = `rgba(255,255,255,${(0.25 + Math.min(0.5, sp / 16)) * fade})`;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(c.x, c.y);
      ctx.stroke();
    }
  };
}
