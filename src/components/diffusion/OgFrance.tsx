// Carte de France des images de partage : départements en filigrane, celui de la fiche allumé, un point pour la commune.
export function OgFrance({
  paths,
  highlight,
  point,
  color,
  size,
}: {
  paths: { code: string; d: string }[];
  highlight?: string[];
  point?: [number, number] | null;
  color: string;
  size: number;
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 1000 1000">
      {paths.map((p) => {
        const on = highlight?.includes(p.code);
        return (
          <path
            key={p.code}
            d={p.d}
            fill={on ? color : "rgba(148,163,184,0.10)"}
            fillOpacity={on ? 0.75 : 1}
            stroke={on ? "#ffffff" : "rgba(148,163,184,0.35)"}
            strokeWidth={on ? 3 : 1.5}
          />
        );
      })}
      {point && (
        <>
          <circle cx={point[0]} cy={point[1]} r={46} fill={color} fillOpacity={0.25} />
          <circle cx={point[0]} cy={point[1]} r={22} fill={color} fillOpacity={0.45} />
          <circle cx={point[0]} cy={point[1]} r={11} fill="#ffffff" />
        </>
      )}
    </svg>
  );
}
