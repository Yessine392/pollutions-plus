// Limite de débit de l'API : au plus MAX réponses calculées par minute et par adresse, sur chaque instance.
// Les réponses déjà en cache sur le CDN ne passent pas ici. L'adresse reste en mémoire une minute, jamais enregistrée.
export const MAX_PAR_MINUTE = 60;
const FENETRE = 60_000;
const CLES_MAX = 10_000;

let debut = 0;
const compte = new Map<string, number>();

/** Vrai si cette adresse a dépassé la limite pour la minute en cours. */
export function depasse(adresse: string, maintenant = Date.now()): boolean {
  if (maintenant - debut >= FENETRE || compte.size > CLES_MAX) {
    compte.clear();
    debut = maintenant;
  }
  const n = (compte.get(adresse) ?? 0) + 1;
  compte.set(adresse, n);
  return n > MAX_PAR_MINUTE;
}

/** Réponse 429 si le visiteur va trop vite, sinon null. Vercel écrit lui-même x-real-ip. */
export function tropVite(req: Request): Response | null {
  const ip = req.headers.get("x-real-ip");
  if (!ip || !depasse(ip)) return null;
  return Response.json(
    { erreur: `Trop de requêtes : ${MAX_PAR_MINUTE} par minute au plus. Réessayez dans une minute.` },
    { status: 429, headers: { "retry-after": "60", "cache-control": "no-store", "access-control-allow-origin": "*" } },
  );
}
