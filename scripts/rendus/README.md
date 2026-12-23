# Rendus de la carte

Images calculées d'avance (Blender Cycles et Skia), découpées en tuiles WebP dans `public/data/rendus/` :
le site les affiche de la France entière jusqu'à l'échelle d'une région (zoom 8 environ), puis les
couches vectorielles prennent le relais. Côté navigateur : `src/lib/papier.ts`.

| Script | Produit | Entrées dans `public/data` |
| --- | --- | --- |
| `pesticides.py` | `pesticides/`, `pesticides.json` (silhouettes pour l'infobulle) | `pesticides.json` |
| `rivieres.py` | `rivieres-no3/`, `rivieres-gly/`, `rivieres-ampa/` | `carte/reseau.json`, `carte/rivieres-*.json` |
| `nappes.py` | `nappes-{no3,ades,pfas}/` et leur version foncée `-sombre/` | `nappes.json` |
| `papier.py` | `papier/`, le fond en relief de toutes les vues | relief seul |
| `nuit.py` | `nuit/` | `lumiere.json` |

`preparer.py communes` et `preparer.py relief` fabriquent les fichiers de travail (communes en grille,
altitudes Terrarium d'AWS) ; `base.py` et `scene.py` sont les outils communs.

    pip install bpy skia-python numpy scipy shapely pyproj pillow     # Python 3.13
    export RENDUS_TMP=/tmp/rendus
    python preparer.py communes && python preparer.py relief
    python pesticides.py && python rivieres.py && python papier.py && python nuit.py
    python nappes.py no3 && RENDUS_PX_KM=2.6 python nappes.py ades pfas

Compter une heure et quart sur quatre cœurs, sans carte graphique.

Les colonnes de pesticides sont vues de biais mais gardent leur base à sa place exacte : elles penchent
vers le nord de leur hauteur × tan 30°. La hauteur et la couleur suivent la même valeur.

Les nappes sont creusées, vues exactement à la verticale. Profondeur : moyenne locale des points de mesure, par
paliers. Perles : points dont le maximum dépasse le repère. Les nitrates vont jusqu'au zoom 8, les deux autres jusqu'au
zoom 7 (`RENDUS_PX_KM=2.6`), leurs formes sont larges.

Le workflow `data-rendus.yml` refait pesticides, rivières, nuit et nappes chaque trimestre : les données changent
peu, et chaque passage ajoute environ 40 Mo à l'historique du dépôt.
