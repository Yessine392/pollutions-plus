# Archive historique de Pollutions+

Cette branche ne contient que des données, écrites chaque matin par le workflow
`archive-historique.yml` (script `scripts/archive_historique.py` sur `main`). Elle n'est jamais déployée.
Le workflow en recopie `air/` et `index.json` dans `archive/` sur `main` : c'est cette copie que le site lit
et présente sur la page `/historique`.

| Chemin | Contenu |
| --- | --- |
| `index.json` | inventaire : jeux archivés, première et dernière date |
| `air/stations/{code}.json` | une station officielle : séries journalières `no2`, `pm10`, `pm25`, `o3` (moyennes) et `o3max` (maximum horaire), chacune `{debut, v: [µg/m³ ou null par jour]}` |
| `air/stations.json` | liste des stations archivées (code, nom, commune, département, type, nombre de jours) |
| `air/zones/{FR,dép}.json` | médiane journalière des stations de France ou d'un département, et nombre de stations |
| `air/cams/{année}/{polluant}.json` | air modélisé CAMS : `jours[AAAA-MM-JJ]` = moyenne journalière sur chaque point de la grille (`lats` × `lons`, latitude d'abord) |
| `instantanes/{AAAA-MM}/*.json.gz` | copie mensuelle des fichiers de `public/data` tels que publiés ce mois-là |

Une moyenne journalière n'est retenue qu'avec au moins 18 heures valides (75 %). Aucune valeur n'est
estimée ni corrigée. Sources : LCSQA / AASQA (Licence Ouverte 2.0), Copernicus CAMS via Open-Meteo
(CC BY 4.0), et les sources de chaque fichier copié (voir son champ `source`).
