# Pollutions+

Carte interactive de la pollution de l'air et de l'eau du robinet en France, construite à partir des données publiques.

- **Air** : champ animé heure par heure (hier, maintenant, 3 jours de prévision) pour PM2,5, PM10, NO₂ et O₃. Source : Copernicus CAMS Europe (~10 km) via l'API ouverte Open-Meteo, mise en cache 3 h.
- **Eau du robinet** : un point par commune, coloré selon la pire valeur mesurée sur 12 mois pour les PFAS (somme de 20), les nitrates et les pesticides. Source : Hub'Eau « Qualité de l'eau potable » (contrôle sanitaire des ARS).
- **Mon environnement** : recherche par adresse (Géoplateforme IGN) et fiche qui croise l'air et l'eau du lieu, comparés aux valeurs guides OMS et aux limites de qualité.

## Lancer en local

```bash
npm install
npm run dev
```

## Données

`public/data/eau.json` est produit par `scripts/build_eau.py` (Python, bibliothèque standard seule). Le workflow GitHub Actions `Données eau du robinet` le régénère le 5 de chaque mois, et à la demande (onglet Actions, « Run workflow »). Chaque commit relance le déploiement Vercel.

## Déploiement

Projet Next.js standard : importer le dépôt dans Vercel, aucune variable d'environnement n'est nécessaire.

## Licences des données

Hub'Eau : Licence Ouverte 2.0. Copernicus CAMS et Open-Meteo : CC BY 4.0 (Open-Meteo est gratuit pour un usage non commercial). Fond de carte © CARTO, © OpenStreetMap.
