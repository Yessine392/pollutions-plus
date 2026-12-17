#!/usr/bin/env python3
"""Veille quotidienne : lit le bilan de check_data.py, l'état des dernières collectes GitHub Actions
et la santé des flux en direct du site. Écrit sur la sortie standard un ticket en Markdown s'il y a
un problème, et rien sinon. Bibliothèque standard uniquement.

Usage : python scripts/veille.py rapport.json
Variables : GH_TOKEN et GITHUB_REPOSITORY (état des collectes), SITE (adresse du site en ligne).
"""
import datetime as dt
import json
import os
import sys
import urllib.request
from zoneinfo import ZoneInfo

COLLECTES = {
    "data-eau.yml": "Eau du robinet et stations",
    "data-industrie.yml": "Industrie, sols pollués, data centers",
    "data-rivieres.yml": "Rivières",
    "data-nappes.yml": "Nappes phréatiques",
    "data-parcs.yml": "Parcs",
    "data-no2.yml": "NO₂ satellite",
    "data-territoire.yml": "Territoire : pesticides, anciens sites industriels, SIS, radon, baignade",
}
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
    return out


def problemes_collectes():
    token, repo = os.environ.get("GH_TOKEN"), os.environ.get("GITHUB_REPOSITORY")
    if not token or not repo:
        return []
    out = []
    h = {"Authorization": f"Bearer {token}", "Accept": "application/vnd.github+json"}
    for wf, label in COLLECTES.items():
        try:
            _, raw = get(f"https://api.github.com/repos/{repo}/actions/workflows/{wf}/runs?per_page=1&status=completed", h)
        except Exception as exc:  # noqa: BLE001
            out.append(f"{label} : état de la collecte illisible ({exc})")
            continue
        runs = json.loads(raw).get("workflow_runs", [])
        if runs and runs[0].get("conclusion") not in ("success", "skipped"):
            r = runs[0]
            out.append(f"{label} : dernière collecte en échec ({r.get('conclusion')}, {r.get('created_at', '')[:10]}) : {r.get('html_url')}")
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
        _, raw = get(site + "/api/air", timeout=120)
        d = json.loads(raw)
        if "error" in d or not d.get("times"):
            out.append(f"`/api/air` : pas de prévision ({d.get('error', 'grille vide')})")
    except Exception as exc:  # noqa: BLE001
        out.append(f"`/api/air` ne répond pas ({exc})")
    return out


def main():
    sections = [
        ("Fichiers de données", problemes_fichiers(sys.argv[1] if len(sys.argv) > 1 else "rapport.json")),
        ("Collectes automatiques", problemes_collectes()),
        ("Site en ligne", problemes_site()),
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
