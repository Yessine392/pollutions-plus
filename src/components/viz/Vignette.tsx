// Vignettes de la galerie : des pictogrammes de chaque forme, dessinés à la main.
// Ce sont des illustrations de la forme, pas des données.
const C = ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#9887ef"];
const W = 240, H = 120;

// suite pseudo-aléatoire fixe : le même dessin au serveur et au navigateur
const alea = (n: number) => {
  let s = n * 9301 + 49297;
  return () => ((s = (s * 9301 + 49297) % 233280) / 233280);
};

const formes: Record<string, () => React.ReactNode> = {
  tuiles: () => {
    const r = alea(3);
    const cases: [number, number][] = [[3, 0], [4, 0], [2, 1], [3, 1], [4, 1], [5, 1], [1, 2], [2, 2], [3, 2], [4, 2], [5, 2], [6, 2], [2, 3], [3, 3], [4, 3], [5, 3], [3, 4], [4, 4], [5, 4]];
    return cases.map(([c, l], i) => (
      <g key={i} transform={`translate(${42 + c * 22},${7 + l * 22})`}>
        {[0, 1, 2, 3, 4].map((b) => (
          <rect key={b} x={b * 3.8} width={3.9} height={19} fill="#38bdf8" opacity={0.15 + 0.85 * Math.min(1, r() * 0.6 + b * 0.1)} />
        ))}
      </g>
    ));
  },
  cretes: () =>
    [0, 1, 2, 3, 4].map((i) => {
      const y = 38 + i * 18, m = 70 + i * 22, h = 34 - i * 2;
      return <path key={i} d={`M20,${y}C${m - 40},${y} ${m - 24},${y - h} ${m},${y - h}S${m + 46},${y} ${m + 96},${y}L220,${y}`} fill="#070b12" stroke="#38bdf8" strokeWidth={1.6} fillOpacity={1} opacity={0.95} />;
    }),
  essaim: () => {
    const r = alea(11);
    return Array.from({ length: 90 }, (_, i) => {
      const t = r();
      const x = 24 + (t * 0.55 + r() * 0.45 * t) * 190 + r() * 20;
      const ep = Math.max(4, 44 * Math.sin(Math.min(1, x / 150) * Math.PI) ** 1.3);
      return <circle key={i} cx={x} cy={60 + (r() - 0.5) * 2 * ep} r={2.6} fill={C[Math.floor(r() * 5)]} />;
    });
  },
  mosaique: () =>
    ([[20, 12, 92, 96, 0], [116, 12, 62, 56, 1], [182, 12, 38, 56, 2], [116, 72, 40, 36, 3], [160, 72, 34, 36, 4], [198, 72, 22, 36, 5]] as number[][]).map(([x, y, w, h, c], i) => (
      <rect key={i} x={x} y={y} width={w} height={h} rx={4} fill={C[c]} opacity={0.75} />
    )),
  fleuve: () =>
    [0, 1, 2, 3].map((i) => {
      const e = [16, 12, 9, 6][i], o = [0, 16, 28, 37][i];
      const y0 = 30 + o, y1 = 46 + o * 0.55;
      return <path key={i} d={`M16,${y0}C80,${y0 - 14} 150,${y1 + 6} 224,${y1}L224,${y1 + e * 0.55}C150,${y1 + e * 0.55 + 8} 80,${y0 + e + 14} 16,${y0 + e}Z`} fill={C[i]} opacity={0.85} stroke="#070b12" strokeWidth={1.5} />;
    }),
  nuage: () => {
    const r = alea(5);
    return (
      <>
        <path d="M30,104H222M30,104V14" stroke="rgba(255,255,255,.2)" fill="none" />
        {Array.from({ length: 34 }, (_, i) => {
          const t = r();
          return <circle key={i} cx={40 + t * 170} cy={96 - t * 60 - (r() - 0.3) * 30} r={3.4} fill="#38bdf8" opacity={0.9} />;
        })}
      </>
    );
  },
  classement: () => {
    const lignes = [[1, 1, 2, 3, 3], [2, 3, 3, 2, 1], [3, 2, 1, 1, 2], [4, 4, 5, 5, 4], [5, 5, 4, 4, 5]];
    return lignes.map((l, i) => {
      const pts = l.map((rg, j) => [26 + j * 47, 4 + rg * 19]);
      let d = `M${pts[0][0]},${pts[0][1]}`;
      for (let j = 1; j < pts.length; j++) {
        const m = (pts[j - 1][0] + pts[j][0]) / 2;
        d += `C${m},${pts[j - 1][1]} ${m},${pts[j][1]} ${pts[j][0]},${pts[j][1]}`;
      }
      return <path key={i} d={d} fill="none" stroke={i === 1 ? "#5eead4" : "rgba(255,255,255,.25)"} strokeWidth={i === 1 ? 3.5 : 2} strokeLinecap="round" />;
    });
  },
  gaufres: () =>
    Array.from({ length: 8 * 17 }, (_, i) => {
      const c = i < 5 ? "#f43f5e" : i < 22 ? "#fbbf24" : i < 78 ? "#38bdf8" : "#3b5068";
      return <rect key={i} x={20 + (i % 17) * 12} y={14 + Math.floor(i / 17) * 12} width={10} height={10} rx={2} fill={c} />;
    }),
  voisins: () => {
    const teintes = ["#e3cb9f", "#ddbf8c", "#c99b62", "#ad7440", "#5a3422", "#15100f"];
    const rangs = [[0, 0, 1, 1, 2], [0, 1, 1, 0, 2, 3], [1, 0, 1, 2, 4], [1, 1, 2, 4, 5, 3], [2, 1, 1, 3, 4]];
    return rangs.flatMap((l, j) =>
      l.map((t, i) => {
        const [x, y] = [48 + i * 28 + (l.length === 5 ? 14 : 0), 16 + j * 23];
        const fr = (j === 1 || j === 2) && i > 0 && i < 3;
        return (
          <g key={`${j}-${i}`}>
            <circle cx={x} cy={y} r={11.5} fill="#f8f4ea" stroke={fr ? "#3b7be0" : "#aeb5b8"} strokeWidth={3} />
            <circle cx={x} cy={y} r={7.6} fill={teintes[t]} />
          </g>
        );
      }),
    );
  },
  bulles: () =>
    ([[70, 52, 30, 4], [118, 40, 20, 4], [150, 72, 26, 4], [108, 84, 16, 4], [186, 44, 13, 4], [42, 92, 11, 4], [196, 86, 9, 4]] as number[][]).map(([x, y, r], i) => (
      <circle key={i} cx={x} cy={y} r={r} fill="#e24d8b" fillOpacity={0.45} stroke="#e24d8b" strokeWidth={1.4} />
    )),
  rideau: () => (
    <>
      <rect x={20} y={14} width={100} height={92} rx={6} fill="#338ced" opacity={0.35} />
      <rect x={120} y={14} width={100} height={92} rx={6} fill="#fbbf24" opacity={0.4} />
      <line x1={120} x2={120} y1={8} y2={112} stroke="#fff" strokeWidth={2} />
      <circle cx={120} cy={60} r={9} fill="#fff" />
    </>
  ),
  calendrier: () => {
    const r = alea(8);
    return Array.from({ length: 6 * 16 }, (_, i) => {
      const col = i % 16;
      const saison = Math.max(0, Math.sin(((col % 12) / 12) * Math.PI * 2 - 0.6));
      return <rect key={i} x={22 + col * 12.5} y={16 + Math.floor(i / 16) * 15} width={10.5} height={12} rx={2} fill="#22d3ee" opacity={0.12 + 0.88 * Math.min(1, saison * r() * 1.5)} />;
    });
  },
  visite: () => (
    <>
      <path d="M30,92C70,20 120,110 160,50S210,40 214,30" fill="none" stroke="#9887ef" strokeWidth={2} strokeDasharray="2 7" strokeLinecap="round" />
      {[[30, 92], [98, 66], [160, 50], [214, 30]].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={i === 3 ? 8 : 5} fill="#9887ef" stroke="#070b12" strokeWidth={2} />
      ))}
    </>
  ),
  croisee: () => {
    const pal = ["#2a3448", "#3d6a8f", "#38bdf8", "#7a4a6a", "#7b6a9a", "#7fa3e0", "#e24d8b", "#d77bc0", "#e8d4ff"];
    return pal.map((c, i) => <rect key={i} x={75 + (i % 3) * 31} y={76 - Math.floor(i / 3) * 31} width={29} height={29} rx={4} fill={c} />);
  },
};

export function Vignette({ id }: { id: string }) {
  const f = formes[id];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block w-full" aria-hidden>
      {f ? f() : null}
    </svg>
  );
}
