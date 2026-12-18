// Partagé entre le serveur et les composants de l'historique jour par jour.

export type Serie = { debut: string; v: (number | null)[] };
export const HIST_POLS = ["pm25", "pm10", "no2", "o3", "o3max"] as const;
export type HistPol = (typeof HIST_POLS)[number];

// Repères journaliers de l'OMS (lignes directrices 2021, valeurs sur 24 h ; l'ozone est fixé sur 8 h,
// on le compare ici au maximum horaire, plus sévère).
export const HIST_LABEL: Record<HistPol, { court: string; nom: string; oms: number; color: string }> = {
  pm25: { court: "PM2.5", nom: "Particules fines PM2.5", oms: 15, color: "#5eead4" },
  pm10: { court: "PM10", nom: "Particules PM10", oms: 45, color: "#38bdf8" },
  no2: { court: "NO₂", nom: "Dioxyde d'azote", oms: 25, color: "#fb923c" },
  o3: { court: "O₃", nom: "Ozone (moyenne du jour)", oms: 100, color: "#a78bfa" },
  o3max: { court: "O₃ max", nom: "Ozone (pointe horaire du jour)", oms: 100, color: "#c084fc" },
};

export const dayAdd = (iso: string, k: number) => new Date(Date.parse(iso) + k * 864e5).toISOString().slice(0, 10);

/** Ne garde que les `jours` derniers jours d'une série (et retire les null de queue). */
export function tail(s: Serie | undefined, jours: number): Serie | null {
  if (!s || !s.v.length) return null;
  let end = s.v.length;
  while (end > 0 && s.v[end - 1] == null) end--;
  if (!end) return null;
  const start = Math.max(0, end - jours);
  return { debut: dayAdd(s.debut, start), v: s.v.slice(start, end) };
}

/** Moyenne glissante centrée sur `w` jours (au moins la moitié des jours mesurés). */
export function rolling(v: (number | null)[], w = 30): (number | null)[] {
  const h = Math.floor(w / 2);
  return v.map((_, i) => {
    let s = 0;
    let n = 0;
    for (let k = Math.max(0, i - h); k <= Math.min(v.length - 1, i + h); k++) {
      const x = v[k];
      if (x != null) {
        s += x;
        n++;
      }
    }
    return n >= w / 2 ? s / n : null;
  });
}

/** Nombre de jours au-dessus du repère OMS, sur les jours mesurés. */
export function joursAuDessus(v: (number | null)[], seuil: number) {
  let n = 0;
  let mesures = 0;
  for (const x of v) {
    if (x == null) continue;
    mesures++;
    if (x > seuil) n++;
  }
  return { n, mesures };
}
