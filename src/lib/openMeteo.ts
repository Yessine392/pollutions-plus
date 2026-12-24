// Appels à Open-Meteo. Le quota gratuit (600 points par minute) se compte par adresse IP, et le serveur du site
// partage la sienne avec d'autres : un refus « Minutely API request limit exceeded » se lève en moins d'une minute.
const ATTENTES = [20, 25, 25]; // secondes

const pause = (s: number) => new Promise<void>((ok) => setTimeout(ok, s * 1000));

/** Réponse JSON d'Open-Meteo ; patiente quand le quota de la minute est dépassé, échoue tout de suite sinon. */
export async function openMeteo<T>(url: string, attendre: (s: number) => Promise<void> = pause): Promise<T> {
  for (let essai = 0; ; essai++) {
    const res = await fetch(url);
    if (res.ok) return res.json();
    const message = await res.text();
    if (res.status !== 429 || !/minutely/i.test(message) || essai >= ATTENTES.length) throw new Error(`Open-Meteo ${res.status}: ${message}`);
    await attendre(ATTENTES[essai]);
  }
}
