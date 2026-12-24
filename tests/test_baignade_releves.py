"""Tests de la collecte des prélèvements de baignade (sans réseau) : python -m unittest discover -s tests"""
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))

import build_territoire as ter  # noqa: E402

CODE = "Saison balnéaire;Région;Département;Code unique d'identification du site de baignade"
FICHIERS = {
    "s2026": "Saison balnéaire;Code unique d'identification du site de baignade;Précédent code unique d'identification du site de baignade;Nom du site de baignade;Code INSEE de la commune;Nom de la commune;Type d'eau;Longitude (ETRS 89);Latitude (ETRS 89)\n"
    "2026;FR001D000001;;PLAGE  D'ÉTÉ;01010;ANGLEFORT;D;5,81196;45,90462\n"
    "2026;FR001M000002;;AUTRE NOM;01010;ANGLEFORT;D;5.9;45.8\n",
    "c2024": f"{CODE};Identifiant du regroupement;Classement;Lien URL vers le profil de baignade\n2024;R;001;FR001D000001;;Insuffisant;http://baignades.sante.gouv.fr/baignades/profil.do?idSite=000850&codeDept=001\n2024;R;001;FR001M000002;;Bon;\n",
    "r2024": f'{CODE};Date de prélèvement;"Résultat ""entérocoques intestinaux""";"Résultat ""Escherichia coli""";Statut du prélèvement;;;\n'
    "2024;R;001;FR001D000001;18/06/2024;15;1900;Prélèvement réalisé pendant une pollution à court terme;;;\n"
    "2024;R;001;FR001D000001;01/07/2024;0;0;Prélèvement manquant;;;\n",
    "c2025": f"{CODE};Identifiant du regroupement;Classement;Lien URL vers le profil de baignade\n2025;R;001;FR001D000001;;1;http://baignades.sante.gouv.fr/baignades/profil.do?idSite=000850&codeDept=001\n2025;R;001;FR001M000002;;3;\n",
    "r2025": f'{CODE};Date du prélèvement;"Résultat ""entérocoques intestinaux""";"Résultat ""Escherichia coli""";Statut du résultat EI;Statut du résultat EC;Statut du prélèvement;Remarques\n'
    "2025;R;001;FR001D000001;11/07/2025;15;46;Limite de détection;Valeur confirmée;;\n"
    "2025;R;001;FR001D000001;12/06/2025;15;15;Valeur confirmée;Limite de détection;Prélèvement de pré-saison;\n"
    "2025;R;001;INCONNU;12/06/2025;15;15;;;;\n",
    "e2025": f"{CODE};Type d'événement;Date de début;Date de fin;Mesures de gestion;Remarques\n2025;R;001;FR001D000001;Interdiction sanitaire;14/07/2025;15/07/2025;texte;\n",
}
TITRES = {
    "s2026": "saison-balneaire-2026-liste-des-sites-de-baignade.csv",
    "c2024": "saison balneaire 2024_caracteristiques des sites de baignade.csv",
    "r2024": "saison-balneaire-2024-resultats-danalyses.csv",
    "c2025": "Saison balnéaire 2025_caractéristiques des sites de baignade.csv",
    "r2025": "Saison balnéaire 2025_résultats d'analyses.csv",
    "e2025": "Saison balnéaire 2025_informations sur la saison.csv",
}


class RelevesBaignade(unittest.TestCase):
    def test_rattachement(self):
        jeu = {"resources": [{"title": t, "format": "csv", "url": k} for k, t in TITRES.items()] + [{"title": "saison 2019 résultats", "format": "xlsx", "url": "x"}]}

        def fake(url, *_, **__):
            return json.dumps(jeu).encode() if url.startswith("http") else FICHIERS[url].encode("cp1252")

        with tempfile.TemporaryDirectory() as tmp, mock.patch.object(ter, "fetch", fake), mock.patch.object(ter, "ROOT", Path(tmp)):
            colonnes = ["nom", "commune", "insee", "eau", "qualite", "lon", "lat"]
            Path(tmp, "baignade.json").write_text(json.dumps({"columns": colonnes, "rows": [["Plage d'été", "Anglefort", "01010", "douce", 4, 5.81196, 45.90462], ["ÉTANG", "Anglefort", "01010", "douce", 0, 5.9, 45.8]]}))
            ter.build_releves()
            self.assertEqual([f.name for f in Path(tmp, "baignade").iterdir()], ["01.json"])
            carte = json.loads(Path(tmp, "baignade.json").read_text())
            d = json.loads(Path(tmp, "baignade", "01.json").read_text())
        self.assertEqual(d["saisons"], [2024, 2025])
        # la carte prend le classement de la dernière saison
        self.assertEqual((carte["classement"], [r[4] for r in carte["rows"]]), (2025, [4, 2]))
        s = d["sites"]["01010|plage d'ete"]
        self.assertEqual(s["id"], "001000850")
        self.assertEqual([s["eau"], d["sites"]["01010|etang"]["eau"]], ["douce", "mer"])
        self.assertEqual(s["q"], {"2024": 1, "2025": 4})
        # jour/mois dans l'ordre français, négatif sous la limite de détection, prélèvement manquant écarté
        self.assertEqual(s["p"], {"2024": [["2024-06-18", 15, 1900, 2]], "2025": [["2025-06-12", 15, -15, 1], ["2025-07-11", -15, 46, 0]]})
        self.assertEqual(s["e"], [["Interdiction sanitaire", "2025-07-14", "2025-07-15"]])
        # nom différent : rattaché par la position
        self.assertEqual(d["sites"]["01010|etang"]["q"], {"2024": 3, "2025": 2})

    def test_classement(self):
        self.assertEqual([ter.classement(t) for t in ("1", "4", "Excellent", "Insuffisant", "Insuffisamment de prélèvements", "0", "")], [4, 1, 4, 1, 0, 0, 0])


if __name__ == "__main__":
    unittest.main()
