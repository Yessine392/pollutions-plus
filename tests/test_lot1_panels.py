"""Tests des correctifs du lot 1 (sans réseau) : collecte de l'eau sans troncature, veille de tous
les workflows, signalement des erreurs du site. python -m unittest discover -s tests"""
import datetime as dt
import json
import sys
import tempfile
import unittest
import urllib.parse
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))

import build_eau  # noqa: E402
import check_data  # noqa: E402
import veille  # noqa: E402


class FausseApi:
    """Imite Hub'Eau : `par_jour` analyses chaque jour, plafond de 20 000 résultats par requête."""

    def __init__(self, par_jour):
        self.par_jour = par_jour
        self.appels = 0

    def __call__(self, url):
        self.appels += 1
        q = dict(urllib.parse.parse_qsl(urllib.parse.urlparse(url).query))
        d0 = dt.date.fromisoformat(q["date_min_prelevement"][:10])
        d1 = dt.date.fromisoformat(q["date_max_prelevement"][:10])
        size, page = int(q["size"]), int(q["page"])
        total = sum(self.par_jour(d0 + dt.timedelta(days=i)) for i in range((d1 - d0).days + 1))
        if page * size > 20000:
            raise AssertionError("page au-delà du plafond Hub'Eau")
        debut = (page - 1) * size
        n = max(0, min(size, total - debut))
        rows = [{"code_commune": "01001", "resultat_numerique": 1.0, "date_prelevement": d0.isoformat()} for _ in range(n)]
        return {"count": total, "data": rows}


class CollecteEau(unittest.TestCase):
    def setUp(self):
        self._get = build_eau.get_json
        build_eau.TRONQUES.clear()

    def tearDown(self):
        build_eau.get_json = self._get

    def test_plus_de_20000_analyses_toutes_recuperees(self):
        api = FausseApi(lambda d: 100)  # 100 par jour sur un an : 36 600 analyses
        build_eau.get_json = api
        rows = build_eau.fetch_param("1340", "35", "2025-12-19", dt.date(2026, 12, 19))
        self.assertEqual(len(rows), 100 * 366)
        self.assertFalse(build_eau.TRONQUES)

    def test_petit_departement_une_requete(self):
        api = FausseApi(lambda d: 2)
        build_eau.get_json = api
        rows = build_eau.fetch_param("1340", "48", "2025-12-19", dt.date(2026, 12, 19))
        self.assertEqual(len(rows), 2 * 366)
        self.assertEqual(api.appels, 1)

    def test_un_jour_au_dessus_du_plafond_est_signale(self):
        api = FausseApi(lambda d: 25000 if d == dt.date(2026, 6, 1) else 0)
        build_eau.get_json = api
        rows = build_eau.fetch_param("1340", "35", "2026-05-30", dt.date(2026, 6, 2))
        self.assertEqual(len(rows), 20000)
        self.assertEqual(len(build_eau.TRONQUES), 1)

    def test_controle_signale_un_fichier_incomplet(self):
        b = check_data.Bilan("eau")
        d = {"columns": ["code", "nom"], "rows": [["01001", "A"]], "incomplet": [{"parametre": "1340", "departement": "35", "jour": "2026-06-01"}]}
        check_data.check_table(d, {"columns": ["code"]}, b, False, "eau.json")
        self.assertTrue(any("incomplète" in w for w in b.warnings))


class Veille(unittest.TestCase):
    def test_tous_les_workflows_sauf_la_veille(self):
        c = veille.collectes()
        fichiers = {f.name for f in veille.WORKFLOWS.glob("*.yml")} - {"veille.yml"}
        self.assertEqual(set(c), fichiers)
        self.assertGreaterEqual(len(c), 17)
        self.assertEqual(c["data-eau.yml"], "Données (eau du robinet, stations air)")

    def test_fichiers_suivis_existent(self):
        self.assertEqual(set(veille.FICHIERS) - set(veille.collectes()), set())
        for noms in veille.FICHIERS.values():
            for n in noms:
                self.assertRegex(veille.date_fichier(n), r"^20\d\d-\d\d-\d\d$", n)

    def test_collecte_verte_mais_fichier_ancien(self):
        run = {"conclusion": "success", "event": "schedule", "created_at": "2027-01-07T05:40:00Z", "html_url": "u"}
        dates = {"seveso": "2026-12-19", "accidents": "2027-01-07"}
        out = veille.fichiers_inchanges("data-seveso.yml", "Seveso", run, dates.get)
        self.assertEqual(len(out), 1)
        self.assertIn("`seveso` (du 2026-12-19)", out[0])
        self.assertNotIn("accidents", out[0])
        dates["seveso"] = "2027-01-08"  # finie après minuit
        self.assertEqual(veille.fichiers_inchanges("data-seveso.yml", "Seveso", run, dates.get), [])
        self.assertEqual(veille.fichiers_inchanges("data-seveso.yml", "Seveso", {**run, "event": "workflow_dispatch"}, lambda f: ""), [])

    def test_source_a_l_arret_signalee(self):
        b = check_data.Bilan("eau")
        b.arret("mesure la plus récente vieille de 200 jours")
        with tempfile.TemporaryDirectory() as t:
            p = Path(t) / "r.json"
            p.write_text(json.dumps({"datasets": {"eau": b.as_dict()}}), encoding="utf-8")
            self.assertEqual(veille.problemes_fichiers(p), ["`eau` : mesure la plus récente vieille de 200 jours"])

    def test_erreurs_du_site(self):
        calme = {"actif": True, "erreurs": {"dernieres24h": 3, "liste": [{"origine": "client", "n": 3, "page": "/", "message": "x"}]}}
        self.assertEqual(veille.erreurs_a_signaler(calme), [])
        serveur = {"actif": True, "erreurs": {"dernieres24h": 1, "liste": [{"origine": "serveur", "n": 1, "page": "/commune/35238", "message": "boom", "source": "render /commune/[insee]"}]}}
        out = veille.erreurs_a_signaler(serveur)
        self.assertEqual(len(out), 2)
        self.assertIn("boom", out[1])
        self.assertEqual(veille.erreurs_a_signaler({"actif": False}), [])


if __name__ == "__main__":
    unittest.main()
