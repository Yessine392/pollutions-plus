// Couche personnalisée MapLibre (WebGL2) : des tracés qui s'écoulent. Sert aux rivières (le courant va
// de la source vers l'embouchure) et aux lignes de courant du vent. Le matériau vient de God's Eye View
// (src/lib/gev/flowShader.ts) : une trace colorée, une traînée et une pointe claire qui glissent vers l'aval.
//
// Retravaillé pour Pollutions+ :
// - deux tampons : la géométrie (fixe pour un réseau) et les couleurs. Changer de polluant ne renvoie
//   que les couleurs (16 octets par sommet) à la carte graphique, sans recalculer les tracés ;
// - niveau de détail par la largeur : dézoomé, les petits cours d'eau sortent du cadre dès le nuanceur
//   de sommets (u_cull) au lieu d'encombrer la carte et de coûter des pixels ;
// - animation à 30 images par seconde au plus (comme GEV), arrêtée quand la couche est masquée, l'onglet
//   caché ou le mouvement réduit demandé ; tout l'état GL est créé pendant render() (MapLibre remet son
//   cache d'état à zéro juste après) ;
// - la carte n'est ni inclinée ni tournée : un décalage en pixels est un décalage Mercator fixe, sans
//   projection d'une normale à l'écran.
//
// Géométrie : une bande de triangles par tracé, deux sommets par point, normale moyenne aux coudes
// (onglet borné) : pas de recouvrement entre segments, donc pas de surbrillance aux jointures.
import type { CustomLayerInterface, CustomRenderMethodInput, Map as MLMap } from "maplibre-gl";
import { FLOW_FS, FLOW_VS, GHOST_ALPHA, STEP_SECONDS, TIP_SPEED } from "./gev/flowShader.ts";
import { zoomFade } from "./gev/heightFade.ts";

type RGB = [number, number, number];

export type FlowPath = {
  coords: [number, number][]; // lon, lat
  /** position de chaque point le long du tracé, en périodes de pulsation (croît vers l'aval) */
  along: number[];
  /** couleur rgb 0..1 de chaque point, ou une seule pour tout le tracé */
  colors: RGB[] | RGB;
  /** largeur en pixels (au zoom de référence) de chaque point, ou une seule */
  width: number[] | number;
  /** opacité de la trace fantôme (sans la traînée) */
  ghost?: number;
  phase: number;
  /** adoucir les extrémités (lignes de courant) ; non pour un réseau continu */
  ends?: boolean;
};

export type FlowStyle = {
  tipSpeed: number;
  tail: number;
  tailLen: number;
  tipLen: number;
  endsLen: number;
  glow: boolean;
  /** zoom auquel le tracé commence à s'effacer, et zoom où il a disparu (Infinity : jamais) */
  fadeFull: number;
  fadeNone: number;
  /** largeur : facteur par zoom (interpolé linéairement) */
  widthByZoom: [number, number][];
  minWidth: number;
  /** niveau de détail : largeur de base en dessous de laquelle un tracé est masqué, par zoom */
  cullByZoom?: [number, number][];
  /** force de la pulsation par zoom (absent : pleine à tout zoom) */
  pulseByZoom?: [number, number][];
  /** part de blanc apportée par la traînée (0 dans GEV) */
  tailLight: number;
};

export const RIVER_STYLE: FlowStyle = {
  tipSpeed: 0.22,
  tail: 0.45,
  tailLight: 0.4,
  tailLen: 0.3,
  tipLen: 0.05,
  endsLen: 0,
  glow: true,
  // le réseau HydroRIVERS vient d'un relief à ~500 m : de près, il coupe les méandres. Le tracé net
  // s'efface alors au profit d'un couloir flou (couche « reseau-couloir »), et le vrai lit du fond apparaît
  fadeFull: 10.6,
  fadeNone: 11.8,
  widthByZoom: [
    [4, 0.55],
    [7, 1],
    [10, 1.9],
    [13, 3],
  ],
  minWidth: 0.6,
  pulseByZoom: [
    [5, 0.28],
    [6.5, 0.6],
    [7.5, 1],
  ],
  // France entière : les rivières d'au moins ~15 m³/s ; région : ~2 m³/s ; département : tout
  cullByZoom: [
    [4.5, 2.6],
    [6, 1.7],
    [7.5, 1.05],
    [8.5, 0],
  ],
};

/** Les valeurs de GEV pour le vent (TIP_SPEED, GHOST_ALPHA, 0.64 / 0.32 / 0.045 / 0.055). */
export const WIND_STYLE: FlowStyle = {
  tipSpeed: TIP_SPEED,
  tail: 0.64,
  tailLight: 0,
  tailLen: 0.32,
  tipLen: 0.045,
  endsLen: 0.055,
  glow: false,
  fadeFull: 7.5,
  fadeNone: 10,
  widthByZoom: [
    [4, 1],
    [9, 1.6],
  ],
  minWidth: 0.8,
};

const GEO_ATTRS = [
  ["a_pos", 2],
  ["a_normal", 2],
  ["a_side", 1],
  ["a_along", 1],
  ["a_frac", 1],
  ["a_phase", 1],
  ["a_width", 1],
] as const;
const GEO_STRIDE = 9; // flottants par sommet (géométrie)
const UNIFORMS = [
  "u_matrix",
  "u_unitsPerPx",
  "u_widthScale",
  "u_minWidth",
  "u_cull",
  "u_time",
  "u_tipSpeed",
  "u_tail",
  "u_tailLen",
  "u_tipLen",
  "u_fade",
  "u_glow",
  "u_endsLen",
  "u_tailLight",
  "u_pulse",
  "u_trace",
] as const;

export const mercX = (lon: number) => (lon + 180) / 360;
export const mercY = (lat: number) => {
  const s = Math.sin((lat * Math.PI) / 180);
  return 0.5 - (0.25 * Math.log((1 + s) / (1 - s))) / Math.PI;
};

export function compileProgram(gl: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram | null {
  const prog = gl.createProgram();
  for (const [type, src] of [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fs],
  ] as const) {
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      console.error(gl.getShaderInfoLog(sh));
      return null;
    }
    gl.attachShader(prog, sh);
  }
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    console.error(gl.getProgramInfoLog(prog));
    return null;
  }
  return prog;
}

/** Interpolation linéaire par morceaux d'une table [zoom, valeur], bornée aux extrémités. */
export function byZoom(table: [number, number][], z: number): number {
  if (z <= table[0][0]) return table[0][1];
  for (let k = 1; k < table.length; k++) {
    const [z0, v0] = table[k - 1];
    const [z1, v1] = table[k];
    if (z <= z1) return v0 + ((z - z0) / (z1 - z0)) * (v1 - v0);
  }
  return table[table.length - 1][1];
}

/** Sommets (géométrie) et indices des tracés. */
export function buildFlowGeometry(paths: FlowPath[]): { vertices: Float32Array; indices: Uint32Array } {
  let nv = 0;
  let ni = 0;
  for (const p of paths) {
    if (p.coords.length < 2) continue;
    nv += p.coords.length * 2;
    ni += (p.coords.length - 1) * 6;
  }
  const vertices = new Float32Array(nv * GEO_STRIDE);
  const indices = new Uint32Array(ni);
  let v = 0;
  let i = 0;
  for (const p of paths) {
    const n = p.coords.length;
    if (n < 2) continue;
    const xs = new Float64Array(n);
    const ys = new Float64Array(n);
    for (let k = 0; k < n; k++) {
      xs[k] = mercX(p.coords[k][0]);
      ys[k] = mercY(p.coords[k][1]);
    }
    let total = 0;
    for (let k = 1; k < n; k++) total += Math.hypot(xs[k] - xs[k - 1], ys[k] - ys[k - 1]);
    total ||= 1;
    let cum = 0;
    const base = v / GEO_STRIDE;
    let pnx = 0;
    let pny = 0;
    for (let k = 0; k < n; k++) {
      if (k > 0) cum += Math.hypot(xs[k] - xs[k - 1], ys[k] - ys[k - 1]);
      // normale du segment suivant (ou du précédent au dernier point)
      let snx = pnx;
      let sny = pny;
      if (k < n - 1) {
        const dx = xs[k + 1] - xs[k];
        const dy = ys[k + 1] - ys[k];
        const l = Math.hypot(dx, dy) || 1;
        snx = -dy / l;
        sny = dx / l;
      }
      if (k === 0) {
        pnx = snx;
        pny = sny;
      }
      let nx = pnx + snx;
      let ny = pny + sny;
      const l = Math.hypot(nx, ny);
      if (l < 1e-6) {
        nx = snx;
        ny = sny;
      } else {
        nx /= l;
        ny /= l;
        // onglet : 1 / cos(demi-angle), borné à 1,6 (le halo, 4,5 fois plus large, ferait des épines)
        const m = Math.min(1.6, 1 / Math.max(0.5, nx * snx + ny * sny));
        nx *= m;
        ny *= m;
      }
      pnx = snx;
      pny = sny;
      const w = typeof p.width === "number" ? p.width : p.width[k];
      const frac = p.ends ? cum / total : 0.5;
      for (const side of [-1, 1]) {
        vertices[v++] = xs[k];
        vertices[v++] = ys[k];
        vertices[v++] = nx;
        vertices[v++] = ny;
        vertices[v++] = side;
        vertices[v++] = p.along[k];
        vertices[v++] = frac;
        vertices[v++] = p.phase;
        vertices[v++] = w;
      }
      if (k < n - 1) {
        const a = base + k * 2;
        indices[i++] = a;
        indices[i++] = a + 1;
        indices[i++] = a + 2;
        indices[i++] = a + 1;
        indices[i++] = a + 3;
        indices[i++] = a + 2;
      }
    }
  }
  return { vertices, indices };
}

/** Couleurs (rgb + opacité de la trace) par sommet, dans l'ordre de buildFlowGeometry. */
export function buildFlowColors(paths: FlowPath[]): Float32Array {
  let nv = 0;
  for (const p of paths) if (p.coords.length >= 2) nv += p.coords.length * 2;
  const out = new Float32Array(nv * 4);
  let o = 0;
  for (const p of paths) {
    const n = p.coords.length;
    if (n < 2) continue;
    const one = !Array.isArray(p.colors[0]);
    const g = p.ghost ?? GHOST_ALPHA;
    for (let k = 0; k < n; k++) {
      const c = (one ? p.colors : (p.colors as RGB[])[k]) as RGB;
      for (let s = 0; s < 2; s++) {
        out[o++] = c[0];
        out[o++] = c[1];
        out[o++] = c[2];
        out[o++] = g;
      }
    }
  }
  return out;
}

export class FlowLayer implements CustomLayerInterface {
  readonly type = "custom" as const;
  readonly renderingMode = "2d" as const;
  private map: MLMap | null = null;
  private prog: WebGLProgram | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private geo: WebGLBuffer | null = null;
  private col: WebGLBuffer | null = null;
  private ibo: WebGLBuffer | null = null;
  private count = 0;
  /** tracés à envoyer ; `geometry` faux : seules les couleurs changent */
  private pending: { paths: FlowPath[]; geometry: boolean } | null = null;
  private geomKey: unknown = undefined;
  private visible = false;
  private raf = 0;
  private last = 0;
  private time = 0;
  private loc: Partial<Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null>> = {};
  private reduced = false;
  private failed = false;
  private lod = true;
  /** [zoom, opacité] de la trace : effacée de loin quand les faisceaux de fils la remplacent */
  private trace: [number, number][] | null = null;

  readonly id: string;
  private style: FlowStyle;

  constructor(id: string, style: FlowStyle) {
    this.id = id;
    this.style = style;
  }

  onAdd(map: MLMap) {
    this.map = map;
    this.reduced = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  onRemove(_map: MLMap, gl: WebGL2RenderingContext) {
    cancelAnimationFrame(this.raf);
    gl.deleteBuffer(this.geo);
    gl.deleteBuffer(this.col);
    gl.deleteBuffer(this.ibo);
    gl.deleteVertexArray(this.vao);
    gl.deleteProgram(this.prog);
  }

  /**
   * Nouveaux tracés. `geometryKey` : un objet qui identifie la géométrie (le fichier du réseau, la grille
   * de vent et l'heure…). S'il n'a pas changé depuis l'appel précédent, seules les couleurs sont envoyées.
   */
  setPaths(paths: FlowPath[], geometryKey?: unknown) {
    const same = geometryKey !== undefined && geometryKey === this.geomKey && !this.pending?.geometry;
    this.geomKey = geometryKey;
    this.pending = { paths, geometry: !same };
    this.map?.triggerRepaint();
  }

  /** Niveau de détail (cullByZoom) : utile pour un réseau dense, pas pour quelques grands fleuves. */
  setLod(on: boolean) {
    this.lod = on;
    this.map?.triggerRepaint();
  }

  setTrace(t: [number, number][] | null) {
    this.trace = t;
    this.map?.triggerRepaint();
  }

  setVisible(on: boolean) {
    if (on === this.visible) return;
    this.visible = on;
    cancelAnimationFrame(this.raf);
    if (on && !this.reduced) {
      // GEV : la pointe avance au plus 30 fois par seconde, et ne demande que les images utiles
      const tick = (now: number) => {
        this.raf = requestAnimationFrame(tick);
        if (now - this.last < STEP_SECONDS * 1000) return;
        if (this.last) this.time += Math.min(0.1, (now - this.last) / 1000);
        this.last = now;
        if (!document.hidden && this.count) this.map?.triggerRepaint();
      };
      this.last = 0;
      this.raf = requestAnimationFrame(tick);
    }
    this.map?.triggerRepaint();
  }

  private init(gl: WebGL2RenderingContext) {
    this.prog = compileProgram(gl, FLOW_VS, FLOW_FS);
    if (!this.prog) return;
    for (const u of UNIFORMS) this.loc[u] = gl.getUniformLocation(this.prog, u);
    this.vao = gl.createVertexArray();
    this.geo = gl.createBuffer();
    this.col = gl.createBuffer();
    this.ibo = gl.createBuffer();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.geo);
    let off = 0;
    for (const [name, size] of GEO_ATTRS) {
      const l = gl.getAttribLocation(this.prog, name);
      if (l >= 0) {
        gl.enableVertexAttribArray(l);
        gl.vertexAttribPointer(l, size, gl.FLOAT, false, GEO_STRIDE * 4, off * 4);
      }
      off += size;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.col);
    const lc = gl.getAttribLocation(this.prog, "a_color");
    if (lc >= 0) {
      gl.enableVertexAttribArray(lc);
      gl.vertexAttribPointer(lc, 4, gl.FLOAT, false, 16, 0);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
    gl.bindVertexArray(null);
  }

  private upload(gl: WebGL2RenderingContext) {
    const { paths, geometry } = this.pending!;
    this.pending = null;
    gl.bindVertexArray(this.vao);
    if (geometry) {
      const { vertices, indices } = buildFlowGeometry(paths);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.geo);
      gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
      this.count = indices.length;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.col);
    gl.bufferData(gl.ARRAY_BUFFER, buildFlowColors(paths), gl.DYNAMIC_DRAW);
  }

  render(gl: WebGL2RenderingContext, args: CustomRenderMethodInput) {
    if (!this.visible || !this.map) return;
    if (!this.prog && !this.failed) {
      this.init(gl);
      this.failed = !this.prog;
    }
    if (!this.prog) return;
    if (this.pending) this.upload(gl);
    if (!this.count) return;
    const z = this.map.getZoom();
    const s = this.style;
    const fade = s.fadeNone === Infinity ? 1 : zoomFade(z, s.fadeFull, s.fadeNone);
    if (fade <= 0) return;
    const ws = byZoom(s.widthByZoom, z);
    const L = this.loc;
    gl.useProgram(this.prog);
    gl.bindVertexArray(this.vao);
    gl.uniformMatrix4fv(L.u_matrix!, false, new Float32Array(args.defaultProjectionData.mainMatrix as ArrayLike<number>));
    gl.uniform1f(L.u_unitsPerPx!, 1 / (512 * 2 ** z));
    gl.uniform1f(L.u_minWidth!, s.minWidth);
    gl.uniform1f(L.u_cull!, this.lod && s.cullByZoom ? byZoom(s.cullByZoom, z) : 0);
    gl.uniform1f(L.u_time!, this.reduced ? 0 : this.time);
    gl.uniform1f(L.u_tipSpeed!, s.tipSpeed);
    gl.uniform1f(L.u_tail!, this.reduced ? 0.2 : s.tail);
    gl.uniform1f(L.u_tailLen!, s.tailLen);
    gl.uniform1f(L.u_tipLen!, s.tipLen);
    gl.uniform1f(L.u_fade!, fade);
    gl.uniform1f(L.u_endsLen!, s.endsLen);
    gl.uniform1f(L.u_tailLight!, s.tailLight);
    gl.uniform1f(L.u_pulse!, s.pulseByZoom ? byZoom(s.pulseByZoom, z) : 1);
    gl.uniform1f(L.u_trace!, this.trace ? byZoom(this.trace, z) : 1);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (s.glow) {
      gl.uniform1f(L.u_glow!, 1);
      gl.uniform1f(L.u_widthScale!, ws * 4.5);
      gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_INT, 0);
    }
    gl.uniform1f(L.u_glow!, 0);
    gl.uniform1f(L.u_widthScale!, ws);
    gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(null);
  }
}
