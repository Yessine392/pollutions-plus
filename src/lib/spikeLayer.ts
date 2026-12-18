import type { Map as MLMap } from "maplibre-gl";

export type Spike = { lon: number; lat: number; v: number };

const mercX = (lon: number) => (lon + 180) / 360;
const mercY = (lat: number) => 0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI);

// Aiguilles : un trait vertical fin par site industriel, dont la hauteur est proportionnelle
// à ses rejets déclarés. Dessin plat (pas de perspective ni de relief), redessiné à chaque mouvement.
export class SpikeLayer {
  private ctx: CanvasRenderingContext2D | null;
  private spikes: { x: number; y: number; v: number }[] = [];
  private max = 1;
  private active = false;
  private grow = 0; // 0 → 1 : les aiguilles poussent à l'affichage
  private raf = 0;
  private w = 1;
  private h = 1;
  private onResize = () => {
    this.resize();
    this.draw();
  };
  private onRender = () => this.draw();

  constructor(
    private map: MLMap,
    private canvas: HTMLCanvasElement,
  ) {
    this.ctx = canvas.getContext("2d");
    this.resize();
    map.on("resize", this.onResize);
    map.on("render", this.onRender);
  }

  setData(s: Spike[]) {
    // du nord au sud : une aiguille du sud passe devant celles qui sont derrière elle
    this.spikes = s
      .filter((p) => p.v > 0)
      .map((p) => ({ x: mercX(p.lon), y: mercY(p.lat), v: p.v }))
      .sort((a, b) => a.y - b.y);
    this.max = Math.max(1e-9, ...this.spikes.map((p) => p.v));
    if (this.active) this.restart();
  }

  setActive(on: boolean) {
    if (on === this.active) return;
    this.active = on;
    this.canvas.style.opacity = on ? "1" : "0";
    if (on) this.restart();
    else {
      cancelAnimationFrame(this.raf);
      this.ctx?.clearRect(0, 0, this.w, this.h);
    }
  }

  destroy() {
    this.setActive(false);
    this.map.off("resize", this.onResize);
    this.map.off("render", this.onRender);
  }

  private restart() {
    cancelAnimationFrame(this.raf);
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.grow = calm ? 1 : 0;
    const t0 = performance.now();
    const step = (now: number) => {
      this.grow = Math.min(1, (now - t0) / 1100);
      this.draw();
      if (this.grow < 1 && this.active) this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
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

  private draw() {
    const ctx = this.ctx;
    if (!ctx || !this.active) return;
    const { map, w, h } = this;
    ctx.clearRect(0, 0, w, h);
    const z = map.getZoom();
    const world = 512 * 2 ** z;
    const c = map.getCenter();
    const x0 = mercX(c.lng) - w / 2 / world;
    const y0 = mercY(c.lat) - h / 2 / world;
    const H = Math.min(h * 0.38, 130 + 28 * Math.max(0, z - 5)); // hauteur de la plus forte aiguille
    const base = Math.max(3.5, Math.min(9, 3 + 1.2 * (z - 4)));
    const ease = 1 - (1 - this.grow) ** 3;
    ctx.globalCompositeOperation = "lighter";
    for (const s of this.spikes) {
      const sx = (s.x - x0) * world;
      const sy = (s.y - y0) * world;
      if (sx < -10 || sx > w + 10 || sy < -10 || sy > h + H) continue;
      const t = s.v / this.max;
      const len = Math.max(2, H * t * ease);
      const g = ctx.createLinearGradient(0, sy, 0, sy - len);
      g.addColorStop(0, `rgba(251,146,60,${0.55 + 0.4 * Math.sqrt(t)})`);
      g.addColorStop(0.6, `rgba(244,63,94,${0.35 + 0.4 * Math.sqrt(t)})`);
      g.addColorStop(1, "rgba(255,228,240,0.9)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(sx - base / 2, sy);
      ctx.lineTo(sx, sy - len);
      ctx.lineTo(sx + base / 2, sy);
      ctx.closePath();
      ctx.fill();
    }
    // pieds lumineux des plus gros sites
    for (const s of this.spikes) {
      const t = s.v / this.max;
      if (t < 0.08) continue;
      const sx = (s.x - x0) * world;
      const sy = (s.y - y0) * world;
      if (sx < -10 || sx > w + 10 || sy < -10 || sy > h + 10) continue;
      ctx.fillStyle = `rgba(253,186,116,${0.25 + 0.5 * t})`;
      ctx.beginPath();
      ctx.arc(sx, sy, base * 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = "source-over";
  }
}
