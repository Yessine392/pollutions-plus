#!/usr/bin/env python3
"""Veille quotidienne : lit le bilan de check_data.py, l'état des dernières collectes GitHub Actions
et la santé des flux en direct du site. Écrit sur la sortie standard un ticket en Markdown s'il y a
un problème, et rien sinon. Bibliothèque standard uniquement.

Usage : python scripts/veille.py rapport.json
Variables : GH_TOKEN et GITHUB_REPOSITORY (état des collectes), SITE (adresse du site en ligne),
CRON_SECRET (lecture du bilan des erreurs du site, /api/obs).
"""
import datetime as dt
import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path
from zoneinfo import ZoneInfo

WORKFLOWS = Path(__file__).resolve().parent.parent / ".github" / "workflows"
DATA = WORKFLOWS.parent.parent / "public" / "data"
SOI = "veille.yml"  # la veille ne se surveille pas elle-même : son échec se voit dans l'onglet Actions


def collectes(dossier=WORKFLOWS):
    """Tous les workflows du dépôt (sauf la veille), avec le nom affiché dans GitHub Actions.
    Lus dans .github/workflows : un nouveau workflow est suivi sans toucher à ce script."""
    out = {}
    for f in sorted(dossier.glob("*.y*ml")):
        if f.name == SOI:
            continue
        nom = f.stem
        for ligne in f.read_text(encoding="utf-8").splitlines():
            if ligne.startswith("name:"):
                nom = ligne[5:].strip().strip('"').strip("'") or nom
                break
        out[f.name] = nom
    return out


UA = {"User-Agent": "pollutions-plus-veille"}


def get(url, headers=None, timeout=90):
    req = urllib.request.Request(url, headers={**UA, **(headers or {})})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.status, r.read()


def problemes_fichiers(path):
    out = []
    try:
        rapport = json.load(open(path, encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        return [f"Bilan du contrôle illisible : {exc}"]
    for name, b in rapport.get("datasets", {}).items():
        for e in b.get("errors", []):
            out.append(f"`{name}` : {e}")
        for e in b.get("a_l_arret", []):
            out.append(f"`{name}` : {e}")
    return out


# Fichiers que chaque collecte réécrit, date « updated » comprise, à chaque passage réussi. Plusieurs collectes
# continuent après une source en panne (continue-on-error) et finissent en vert : seule la date du fichier le trahit.
# data-atmo n'y est pas : elle peut finir sans rien écrire, faute de journée complète (check_data.py la surveille).
# data-feux non plus : son fichier porte la date de la veille, dernier jour complet (check_data.py la surveille aussi).
# data-pollens non plus : rien à écrire hors saison (check_data.py compte les semaines manquantes). data-air-fin écrit
# sur sa propre branche.
FICHIERS = {
    "data-ammoniac.yml": ["ammoniac"],
    "data-azote.yml": ["azote"],
    "data-algues.yml": ["algues", "algues_grille"],
    "data-artif.yml": ["artif", "artif-communes"],
    "data-chlordecone-nitrates.yml": ["chlordecone", "nitrates_zv"],
    "data-dechets.yml": ["dechets"],
    "data-eau.yml": ["eau", "stations"],
    "data-industrie.yml": ["industrie", "sols", "datacenters"],
    "data-lumiere.yml": ["lumiere", "lumiere-communes"],
    "data-medicaments.yml": ["medicaments"],
    "data-mines.yml": ["mines"],
    "data-metaux.yml": ["metaux"],
    "data-nappes.yml": ["nappes"],
    "data-navires.yml": ["navires"],
    "data-niveau-vie.yml": ["niveau_vie"],
    "data-no2.yml": ["no2_sat"],
    "data-parcs.yml": ["parcs"],
    "data-pesticides-air.yml": ["pesticides-air"],
    "data-plages.yml": ["plages"],
    "data-plastique.yml": ["plastique"],
    "data-radio.yml": ["radio"],
    "data-reseau.yml": ["geo/reseau"],
    "data-rivieres.yml": ["rivieres"],
    "data-rocch.yml": ["rocch"],
    "data-seveso.yml": ["seveso", "accidents"],
    "data-sise.yml": ["sise"],
    "data-steu.yml": ["steu"],
    "data-voisins.yml": ["voisins", "voisins-fin"],
    "data-tendances.yml": ["tendances/france"],
    "data-territoire.yml": ["radon", "casias", "sis", "baignade", "pesticides"],
}


def date_fichier(nom, dossier=DATA):
    try:
        return str(json.loads((dossier / f"{nom}.json").read_text(encoding="utf-8")).get("updated") or "")[:10]
    except (OSError, ValueError, AttributeError):
        return ""


def fichiers_inchanges(wf, label, run, date=date_fichier):
    """Collecte finie en vert, mais dont un fichier n'a pas été réécrit : une source a échoué en silence."""
    jour = (run.get("created_at") or "")[:10]
    if run.get("conclusion") != "success" or run.get("event") == "workflow_dispatch":
        return []  # lancée à la main, une collecte peut ne porter que sur quelques couches
    rates = [f for f in FICHIERS.get(wf, []) if date(f) < jour]
    if not rates:
        return []
    noms = ", ".join(f"`{f}` (du {date(f) or 'jour inconnu'})" for f in rates)
    return [f"{label} (`{wf}`) : exécution du {jour} finie sans erreur, mais fichier non renouvelé : {noms}. Une source a sans doute échoué : {run.get('html_url')}"]


def problemes_collectes():
    token, repo = os.environ.get("GH_TOKEN"), os.environ.get("GITHUB_REPOSITORY")
    if not token or not repo:
        return []
    out = []
    h = {"Authorization": f"Bearer {token}", "Accept": "application/vnd.github+json"}
    for wf, label in collectes().items():
        try:
            # branche main seulement : une CI rouge sur une branche de travail n'est pas une panne
            _, raw = get(f"https://api.github.com/repos/{repo}/actions/workflows/{wf}/runs?per_page=1&status=completed&branch=main", h)
        except Exception as exc:  # noqa: BLE001
            out.append(f"{label} : état de la collecte illisible ({exc})")
            continue
        runs = json.loads(raw).get("workflow_runs", [])
        if runs and runs[0].get("conclusion") not in ("success", "skipped"):
            r = runs[0]
            out.append(f"{label} (`{wf}`) : dernière exécution en échec ({r.get('conclusion')}, {r.get('created_at', '')[:10]}) : {r.get('html_url')}")
        elif runs:
            out += fichiers_inchanges(wf, label, runs[0])
    return out


def problemes_site():
    site = os.environ.get("SITE", "https://pollutions-plus.vercel.app").rstrip("/")
    out = []
    for path in ("/", "/donnees"):
        try:
            status, _ = get(site + path)
            if status != 200:
                out.append(f"`{path}` répond {status}")
        except Exception as exc:  # noqa: BLE001
            out.append(f"`{path}` ne répond pas ({exc})")
    try:
        _, raw = get(site + "/api/stations")
        d = json.loads(raw)
        if "error" in d or not d.get("values"):
            out.append(f"`/api/stations` : pas de mesure ({d.get('error', 'liste vide')})")
        else:
            last = dt.datetime.fromisoformat(d["updated"]).replace(tzinfo=ZoneInfo("Europe/Paris"))
            lag = (dt.datetime.now(dt.timezone.utc) - last).total_seconds() / 3600
            if lag > 12:
                out.append(f"`/api/stations` : dernière mesure vieille de {lag:.0f} h (flux LCSQA arrêté ?)")
    except Exception as exc:  # noqa: BLE001
        out.append(f"`/api/stations` ne répond pas ({exc})")
    try:
        _, raw = get(site + "/api/air", timeout=200)
        d = json.loads(raw)
        if "error" in d or not d.get("times"):
            out.append(f"`/api/air` : pas de prévision ({d.get('error', 'grille vide')})")
    except Exception as exc:  # noqa: BLE001
        out.append(f"`/api/air` ne répond pas ({exc})")
    for zone in ZONES_AIR:
        chemin = f"/api/air?zone={zone}"
        try:
            _, raw = get(site + chemin, timeout=200)
            manque = trous_air(json.loads(raw))
            if manque:
                out.append(f"`{chemin}` : {manque}")
        except urllib.error.HTTPError as exc:
            # le site explique son échec dans le corps de la réponse (source en panne, quota dépassé…)
            out.append(f"`{chemin}` répond {exc.code} ({exc.read(300).decode('utf-8', 'replace')})")
        except Exception as exc:  # noqa: BLE001
            out.append(f"`{chemin}` ne répond pas ({exc})")
    return out


ZONES_AIR = ("antilles", "guyane", "reunion", "mayotte")  # celles de src/lib/outremer.ts


def trous_air(d):
    """Ce qui manque à une prévision d'air outre-mer (heures, polluants ou vent), chaîne vide si tout y est."""
    if "error" in d or not d.get("times"):
        return f"pas de prévision ({d.get('error', 'grille vide')})"
    def vide(series):
        return not any(v is not None for heure in series or [] for v in heure)
    vides = [k for k, series in (d.get("values") or {}).items() if vide(series)]
    if not d.get("values") or vides:
        return f"polluants sans valeur ({', '.join(vides) or 'tous'})"
    return "pas de vent" if vide((d.get("wind") or {}).get("u")) else ""


SEUIL_ERREURS = 20  # erreurs côté navigateur en 24 h au-delà desquelles on prévient


def problemes_erreurs():
    """Erreurs remontées par le site lui-même (navigateurs et serveur) sur les dernières 24 heures."""
    secret = os.environ.get("CRON_SECRET")
    if not secret:
        return []
    site = os.environ.get("SITE", "https://pollutions-plus.vercel.app").rstrip("/")
    try:
        _, raw = get(site + "/api/obs?jours=1", {"Authorization": f"Bearer {secret}"})
        d = json.loads(raw)
    except Exception as exc:  # noqa: BLE001
        return [f"`/api/obs` illisible ({exc})"]
    return erreurs_a_signaler(d)


def erreurs_a_signaler(d, seuil=SEUIL_ERREURS):
    if not d.get("actif"):
        return []
    liste = d.get("erreurs", {}).get("liste", [])
    serveur = [e for e in liste if e.get("origine") == "serveur"]
    total = d.get("erreurs", {}).get("dernieres24h", 0)
    if total < seuil and not serveur:
        return []
    out = [f"{total} erreur(s) remontée(s) par le site en 24 h, dont {sum(e.get('n', 0) for e in serveur)} côté serveur. Les plus fréquentes :"]
    for e in (serveur + [e for e in liste if e not in serveur])[:5]:
        out.append(f"{e.get('origine')} × {e.get('n')} sur `{e.get('page')}` : {e.get('message')}" + (f" (`{e.get('source')}`)" if e.get("source") else ""))
    return out


def main():
    sections = [
        ("Fichiers de données", problemes_fichiers(sys.argv[1] if len(sys.argv) > 1 else "rapport.json")),
        ("Collectes automatiques", problemes_collectes()),
        ("Site en ligne", problemes_site()),
        ("Erreurs relevées par le site", problemes_erreurs()),
    ]
    if not any(items for _, items in sections):
        return
    print(f"La veille du {dt.date.today().isoformat()} a relevé les problèmes suivants.\n")
    for titre, items in sections:
        if items:
            print(f"### {titre}\n")
            for i in items:
                print(f"- {i}")
            print()
    print("Une collecte en échec se relance depuis l'onglet Actions (« Run workflow »). "
          "Ce ticket est mis à jour chaque matin et se ferme tout seul quand tout est rentré dans l'ordre.")


if __name__ == "__main__":
    main()
