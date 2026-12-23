import type { Map as MLMap } from "maplibre-gl";
import type { AirGrid } from "./grid";

type Wind = NonNullable<AirGrid["wind"]>;

const VS = `
attribute vec3 a; // x, y en pixels ; alpha
uniform vec2 u_size;
varying float v_a;
void main() {
  v_a = a.z;
  gl_Position = vec4(a.x / u_size.x * 2.0 - 1.0, 1.0 - a.y / u_size.y * 2.0, 0.0, 1.0);
}`;
const FS = `
precision mediump float;
varying float v_a;
uniform vec3 u_color;
void main() { gl_FragColor = vec4(u_color * v_a, v_a); }`;

const MAX = 16000;

// Particules portées par le vent, rendues en WebGL sur un canvas posé au-dessus de la carte.
// La simulation se fait en coordonnées Mercator (0..1) : la carte n'est ni tournée ni inclinée,
// le passage à l'écran est donc une simple mise à l'échelle.
export class WindLayer {
  private gl: WebGLRenderingContext | null;
  private prog: WebGLProgram | null = null;
  private buf: WebGLBuffer | null = null;
  private data = new Float32Array(MAX * 6); // 2 sommets (x, y, alpha) par particule
  private px = new Float32Array(MAX); // position Mercator
  private py = new Float32Array(MAX);
  private age = new Float32Array(MAX);
  private life = new Float32Array(MAX);
  private n = 0;
  private raf = 0;
  private wind: Wind | null = null;
  private t = 0;
  private running = false;
  private w = 1;
  private h = 1;
  private dpr = 1;
  // table Mercator → indice de latitude dans la grille du vent (évite un atan(exp()) par particule)
  private yLut: Float32Array | null = null;
  private yLut0 = 0;
  private yLut1 = 1;
  // présence du pays autour d'un point : au large, le vent se fait discret pour laisser lire la France
  private pays: ((x: number, y: number) => number) | null = null;
  // densité adaptative : baisse si une image prend trop de temps (téléphones modestes)
  private density = 1;
  private cost = 0;
  /** encre des traînées : blanc bleuté sur fond sombre, violet profond sur le papier */
  private encre: [number, number, number] = [0.93, 0.97, 1];
  private force = 1;
  private onMove = () => this.clear();
  private onResize = () => this.resize();

  constructor(
    private map: MLMap,
    private canvas: HTMLCanvasElement,
  ) {
    this.gl = canvas.getContext("webgl", { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: true });
    this.init();
    this.resize();
    map.on("move", this.onMove);
    map.on("resize", this.onResize);
  }

  private init() {
    const gl = this.gl;
    if (!gl) return;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      this.gl = null;
      return;
    }
    this.prog = p;
    this.buf = gl.createBuffer();
    gl.useProgram(p);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    const loc = gl.getAttribLocation(p, "a");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
  }

  setWind(w: Wind | null, t: number) {
    if (w && w !== this.wind) {
      const mercY = (lat: number) => 0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI);
      const n = 4096;
      this.yLut0 = mercY(w.lats[w.lats.length - 1]);
      this.yLut1 = mercY(w.lats[0]);
      this.yLut = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const y = this.yLut0 + ((this.yLut1 - this.yLut0) * i) / (n - 1);
        const lat = (Math.atan(Math.exp((0.5 - y) * 2 * Math.PI)) * 360) / Math.PI - 90;
        this.yLut[i] = (lat - w.lats[0]) / (w.lats[1] - w.lats[0]);
      }
    }
    this.wind = w;
    this.t = t;
  }

  setPays(f: ((x: number, y: number) => number) | null) {
    this.pays = f;
  }

  setPapier(on: boolean) {
    this.encre = on ? [0.16, 0.08, 0.3] : [0.93, 0.97, 1];
    this.force = on ? 0.62 : 1;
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
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = Math.max(1, r.width);
    this.h = Math.max(1, r.height);
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    this.gl?.viewport(0, 0, this.canvas.width, this.canvas.height);
    this.clear();
  }

  private clear() {
    this.gl?.clear(this.gl.COLOR_BUFFER_BIT);
  }

  // Vent interpolé en un point donné en Mercator normalisé (x, y entre 0 et 1)
  private sample(x: number, y: number, out: Float32Array): boolean {
    const w = this.wind!;
    const u = w.u[this.t];
    const v = w.v[this.t];
    const lut = this.yLut;
    if (!u || !v || !lut) return false;
    const nx = w.lons.length;
    const ny = w.lats.length;
    const fx = (x * 360 - 180 - w.lons[0]) / (w.lons[1] - w.lons[0]);
    const ly = ((y - this.yLut0) / (this.yLut1 - this.yLut0)) * (lut.length - 1);
    if (!(ly >= 0 && ly <= lut.length - 1)) return false;
    const l0 = Math.min(Math.floor(ly), lut.length - 2);
    const fy = lut[l0] + (lut[l0 + 1] - lut[l0]) * (ly - l0);
    if (fx < 0 || fy < 0 || fx > nx - 1 || fy > ny - 1) return false;
    const x0 = Math.min(Math.floor(fx), nx - 2);
    const y0 = Math.min(Math.floor(fy), ny - 2);
    const tx = fx - x0;
    const ty = fy - y0;
    const i = y0 * nx + x0;
    const a = (1 - tx) * (1 - ty);
    const b = tx * (1 - ty);
    const c = (1 - tx) * ty;
    const d = tx * ty;
    out[0] = u[i] * a + u[i + 1] * b + u[i + nx] * c + u[i + nx + 1] * d;
    out[1] = v[i] * a + v[i + 1] * b + v[i + nx] * c + v[i + nx + 1] * d;
    return true;
  }

  private frame = () => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.frame);
    const gl = this.gl;
    const wind = this.wind;
    if (!gl || !wind || !this.prog) return;
    const { map, w, h } = this;

    // fenêtre visible en Mercator normalisé
    const world = 512 * 2 ** map.getZoom();
    const c = map.getCenter();
    const mercY = (lat: number) => 0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI);
    const cx = (c.lng + 180) / 360;
    const cy = mercY(c.lat);
    const x0 = cx - w / 2 / world;
    const y0 = cy - h / 2 / world;
    // zone d'apparition : la fenêtre, limitée à l'emprise des données
    const bx0 = Math.max(x0, (wind.lons[0] + 180) / 360);
    const bx1 = Math.min(x0 + w / world, (wind.lons[wind.lons.length - 1] + 180) / 360);
    const by0 = Math.max(y0, mercY(wind.lats[wind.lats.length - 1]));
    const by1 = Math.min(y0 + h / world, mercY(wind.lats[0]));
    if (bx1 <= bx0 || by1 <= by0) return;

    const started = performance.now();
    const visible = (((bx1 - bx0) * world * ((by1 - by0) * world)) / 70) * this.density;
    const target = Math.round(Math.min(MAX, Math.max(1500, visible)));
    const spawn = (i: number) => {
      this.px[i] = bx0 + Math.random() * (bx1 - bx0);
      this.py[i] = by0 + Math.random() * (by1 - by0);
      this.age[i] = 0;
      this.life[i] = 50 + Math.random() * 90;
    };
    for (let i = this.n; i < target; i++) {
      spawn(i);
      this.age[i] = Math.random() * this.life[i];
    }
    this.n = target; // si la densité baisse, les particules en trop sont simplement abandonnées

    // emprise complète des données : les traînées s'éteignent en approchant de ses bords
    const ex0 = (wind.lons[0] + 180) / 360;
    const ex1 = (wind.lons[wind.lons.length - 1] + 180) / 360;
    const ey0 = mercY(wind.lats[wind.lats.length - 1]);
    const ey1 = mercY(wind.lats[0]);
    const marge = (ex1 - ex0) * 0.12;
    const k = 0.2 / world; // déplacement Mercator par image pour 1 m/s
    const uv = new Float32Array(2);
    const d = this.data;
    let o = 0;
    for (let i = 0; i < this.n; i++) {
      const x = this.px[i];
      const y = this.py[i];
      if (this.age[i]++ > this.life[i] || !this.sample(x, y, uv)) {
        spawn(i);
        continue;
      }
      const nx = x + uv[0] * k;
      const ny = y - uv[1] * k;
      this.px[i] = nx;
      this.py[i] = ny;
      const sp = Math.sqrt(uv[0] * uv[0] + uv[1] * uv[1]);
      const fade = Math.min(1, this.age[i] / 12, (this.life[i] - this.age[i]) / 12);
      const bord = Math.max(0, Math.min(1, Math.min(x - ex0, ex1 - x, y - ey0, ey1 - y) / marge));
      const lieu = this.pays ? 0.22 + 0.78 * Math.min(1, this.pays(x, y) * 1.6) : 1;
      const a = (0.16 + Math.min(0.5, sp / 18)) * fade * bord * lieu * this.force;
      d[o++] = (x - x0) * world;
      d[o++] = (y - y0) * world;
      d[o++] = a;
      d[o++] = (nx - x0) * world;
      d[o++] = (ny - y0) * world;
      d[o++] = a;
    }

    gl.useProgram(this.prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.uniform2f(gl.getUniformLocation(this.prog, "u_size"), w, h);
    const col = gl.getUniformLocation(this.prog, "u_color");

    // 1) les traînées s'estompent : on retire une petite quantité fixe à chaque image (jusqu'à zéro, sans rémanence)
    gl.blendEquation(gl.FUNC_REVERSE_SUBTRACT);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.uniform3f(col, 1, 1, 1);
    const f = 0.022;
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, f, w, 0, f, 0, h, f, w, 0, f, w, h, f, 0, h, f]), gl.DYNAMIC_DRAW);
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    // 2) nouveaux segments
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform3f(col, ...this.encre);
    gl.bufferData(gl.ARRAY_BUFFER, d.subarray(0, o), gl.DYNAMIC_DRAW);
    gl.drawArrays(gl.LINES, 0, o / 3);

    // moyenne glissante du temps de calcul : au-delà de 6 ms par image, moins de particules ; sous 3 ms, on remonte
    this.cost = this.cost * 0.9 + (performance.now() - started) * 0.1;
    if (this.cost > 6 && this.density > 0.3) this.density *= 0.97;
    else if (this.cost < 3 && this.density < 1) this.density = Math.min(1, this.density * 1.01);
  };
}
