# Pollutions+

Carte interactive de la pollution de l'air et de l'eau du robinet en France, construite à partir des données publiques.

- **Air** : champ animé heure par heure (hier, maintenant, 3 jours de prévision) pour PM2,5, PM10, NO₂ et O₃. Source : Copernicus CAMS Europe (~10 km) via l'API ouverte Open-Meteo, mise en cache 3 h.
- **Eau du robinet** : un point par commune, coloré selon la pire valeur mesurée sur 12 mois pour les PFAS (somme de 20), les nitrates et les pesticides. Source : Hub'Eau « Qualité de l'eau potable » (contrôle sanitaire des ARS).
- **Stations de mesure** : relevés horaires officiels (NO₂, PM10, PM2,5, O₃) des AASQA diffusés en temps réel par le LCSQA (`/api/stations`).
- **Rivières** : nitrates, glyphosate et AMPA par station de surveillance, pire valeur sur 24 mois. Source : Hub'Eau « Qualité des cours d'eau ».
- **Industrie** : sites qui déclarent leurs rejets (CO₂, NOx, SO₂, PM10, NH₃, COV, métaux toxiques, PFAS). Source : registre IREP (Géorisques).
- **Mon environnement** : recherche par adresse (Géoplateforme IGN) et fiche qui croise air (courbes hier → J+3, station la plus proche), eau du robinet, rivière la plus proche et industriels à moins de 10 km.

## Lancer en local

```bash
npm install
npm run dev
```

## Données

Les fichiers de `public/data/` sont produits par des scripts Python (bibliothèque standard seule), lancés par GitHub Actions chaque mois et à la demande (onglet Actions, « Run workflow ») :

| Fichier | Script | Workflow |
| --- | --- | --- |
| `eau.json`, `stations.json` | `build_eau.py`, `build_stations.py` | le 5 du mois |
| `industrie.json` | `build_industrie.py` | le 6 du mois |
| `rivieres.json` | `build_rivieres.py` | le 7 du mois |

Chaque collecte passe par `scripts/check_data.py --fix` avant d'être publiée : structure, volume (pas d'effondrement par rapport à la version en ligne), positions (les points hors de France sont écartés et comptés), dates et valeurs (négatives ou impossibles : erreur ; exceptionnelles : signalées, jamais modifiées). En cas d'erreur, rien n'est commité et la version précédente reste en ligne. Le bilan public est sur [/donnees](https://pollutions-plus.vercel.app/donnees).

Chaque commit sur `main` relance le déploiement Vercel.

## Qualité et surveillance

```bash
npm test             # tests du site (node --test) et du contrôle des données (unittest)
npm run typecheck    # types Next.js et TypeScript
npm run check:data   # contrôle des fichiers de public/data
npm run build && npm run test:e2e   # tests de bout en bout (Playwright) sur le site construit
node scripts/mesure_vues.mjs        # banc de mesure des vues (site lancé sur le port 3000)
```

- **CI** (`.github/workflows/ci.yml`) : types, lint, tests, contrôle des données, build complet et tests de bout en bout Playwright (`tests/e2e`, services externes simulés) sur chaque pull request et chaque commit de code sur `main`. C'est elle qui valide une branche, pas un déploiement Vercel.
- **Veille** (`.github/workflows/veille.yml`, chaque matin) : fichiers périmés, collectes en échec, flux `/api/air` et `/api/stations` du site en ligne. En cas de problème, un ticket « Veille des données » (étiquette `veille`) est ouvert, réécrit chaque jour, puis fermé automatiquement quand tout est rentré dans l'ordre.

- **Fichiers de la carte** : `npm run build` dérive de `public/data` des fichiers allégés dans `public/data/carte/` (un fichier par polluant, sites pollués sans leurs textes ; `scripts/build_carte.mjs`, non versionnés). La carte lit ceux-là, la fiche lieu et les pages serveur lisent les fichiers complets.

## Déploiement

Projet Next.js standard : importer le dépôt dans Vercel. Le site s'affiche sans aucune variable d'environnement ; le suivi des visites en demande deux :

- `DATABASE_URL` : base Postgres Neon. Les tables `obs_*` se créent seules au premier usage.
- `SUIVI_MOT_DE_PASSE` : mot de passe du tableau de bord privé `/suivi`, 12 caractères au moins. Le changer ferme toutes les sessions ouvertes.

Le plan gratuit de Vercel limite le nombre de déploiements par jour, et un déploiement ignoré compte quand même. `vercel.json` coupe donc les déploiements automatiques des branches `claude/**` : seules `main` et les branches créées à la main produisent un déploiement. Les branches de travail sont vérifiées par la CI GitHub à la place.

## Licences des données

La liste de référence est `src/lib/sources.ts` : la page [/licences](https://pollutions-plus.vercel.app/licences), l'API, les cartes intégrées et les crédits de la carte la lisent. Toute nouvelle donnée s'y ajoute, et dans `src/lib/creditsCarte.ts` si la carte l'affiche.

Trois conditions à connaître : la base ARIA (BARPI) et les mosaïques EOxCloudless sont réservées aux usages non commerciaux ; l'API gratuite d'Open-Meteo aussi ; le fond CARTO demande une clé gratuite, `NEXT_PUBLIC_CARTO_KEY`.
