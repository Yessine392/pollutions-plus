# Rendus de la carte

Images calculées d'avance (Blender Cycles et Skia), découpées en tuiles WebP dans `public/data/rendus/` :
le site les affiche de la France entière jusqu'à l'échelle d'une région (zoom 8 environ), puis les
couches vectorielles prennent le relais. Côté navigateur : `src/lib/papier.ts`.

| Script | Produit | Entrées dans `public/data` |
| --- | --- | --- |
| `pesticides.py` | `pesticides/`, `pesticides.json` (silhouettes pour l'infobulle) | `pesticides.json` |
| `rivieres.py` | `rivieres-no3/`, `rivieres-gly/`, `rivieres-ampa/` | `carte/reseau.json`, `carte/rivieres-*.json` |
| `pesticides.py sombre` | `pesticides-sombre/` | `pesticides.json` |
| `rivieres.py sombre` | `rivieres-no3-sombre/`, etc. | comme en clair |
| `papier.py` | `papier/`, le fond en relief de toutes les vues | relief seul |
| `nuit.py` | `nuit/` | `lumiere.json` |

`preparer.py communes` et `preparer.py relief` fabriquent les fichiers de travail (communes en grille,
altitudes Terrarium d'AWS) ; `base.py` et `scene.py` sont les outils communs.

    pip install bpy skia-python numpy scipy shapely pyproj pillow     # Python 3.13
    export RENDUS_TMP=/tmp/rendus
    python preparer.py communes && python preparer.py relief
    python pesticides.py && python rivieres.py && python papier.py && python nuit.py
    python pesticides.py sombre && python rivieres.py sombre

Le mode foncé montre les mêmes cartes en noir : ses tuiles vont dans `<nom>-sombre/`, transparentes, et se
posent sur le relief foncé du site (`public/data/geo/socle.webp`). `nuit` n'a qu'un jeu, déjà noir. Les
couleurs sont répétées dans `src/lib/papier.ts` (`PEST_SOMBRE`, `RIVIERE_SOMBRE`) pour les légendes.

Compter une heure sur quatre cœurs, sans carte graphique.

Les colonnes de pesticides sont vues de biais mais gardent leur base à sa place exacte : elles penchent
vers le nord de leur hauteur × tan 30°. La hauteur et la couleur suivent la même valeur.

Le workflow `data-rendus.yml` refait pesticides, rivières et nuit chaque trimestre : les données changent
peu, et chaque passage ajoute environ 60 Mo à l'historique du dépôt.
