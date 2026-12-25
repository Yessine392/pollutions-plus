# Rendus de la carte

Images calculées d'avance (Blender Cycles et Skia), découpées en tuiles WebP dans `public/data/rendus/` :
le site les affiche de la France entière jusqu'à l'échelle d'une région (zoom 8 environ), puis les mêmes volumes,
dessinés en direct, prennent le relais et s'adaptent à l'échelle. Côté navigateur : `src/lib/papier.ts` pour les
images ; de près, `volumesPres.ts` (colonnes, blocs, perles, éprouvettes, bassins, objets flottants, plaquettes, ulves, gerbes, billes), `plateaux.ts` (radon, zones
nitrates) et `strateLayer.ts` (nappes). Changer une grille, une hauteur ou une couleur ici demande de la changer
aussi là-bas (`volumes.ts`), sinon le passage de l'un à l'autre se voit.

| Script | Produit | Entrées dans `public/data` |
| --- | --- | --- |
| `pesticides.py` | `pesticides/`, `pesticides.json` (silhouettes pour l'infobulle) | `pesticides.json` |
| `artif.py` | `artif/`, `artif-sombre/` (fond foncé, transparent au bord), `artif.json` (silhouettes, hectares et commune pour le survol et le clic) | `artif-communes.json` |
| `radon.py` | `radon/`, `radon-sombre/` | `radon.json` |
| `baignade.py` | `baignade/`, `baignade-sombre/`, `baignade.json` (site et silhouette de chaque perle) | `baignade.json` |
| `littoral.py` | `littoral/`, `littoral-sombre/`, `littoral.json` (valeur et silhouette de chaque éprouvette) | `rocch.json` |
| `dechets.py` | `dechets/`, `dechets-sombre/`, `dechets.json` (site et silhouette de chaque butte et cheminée) | `dechets.json` |
| `steu.py` | `steu/`, `steu-sombre/`, `steu.json` (station et silhouette de chaque bassin) | `steu.json` |
| `plages.py` (objets : `laisse.py`) | `plages/`, `plages-sombre/`, `plages.json` (place, famille et tirage de chaque objet) ; avec `objets` : `objets-plages.webp` et `objets-plages-sombre.webp`, les mêmes objets pour le dessin de près | `plages.json` |
| `usines.py` | `objets-usines.webp` et `objets-usines-sombre.webp` : le volant de vanne et les cinq poids des usines, posés en direct à tous les zooms (vue Industrie) ; rien à refaire quand les données changent | aucune |
| `medicaments.py` | `medicaments/`, `medicaments-sombre/`, `medicaments.json` (valeurs, points et contour de chaque alvéole) | `medicaments.json` |
| `mines.py` | `mines/`, `mines-sombre/` (géodes des anciens titres miniers, gerbes des déchets classés) | `mines.json` |
| `algues.py` | `algues/`, `algues-sombre/`, `algues.json` (secteur et contour de chaque feuille) | `algues.json`, `carte/reseau.json` |
| `radio.py` | `radio/`, `radio-sombre/`, `radio.json` (code et contour de chaque gerbe) | `radio.json` |
| `zones.py` | `zones/`, `zones-sombre/` | `nitrates_zv.json` |
| `rivieres.py` | `rivieres-no3/`, `rivieres-gly/`, `rivieres-ampa/` | `carte/reseau.json`, `carte/rivieres-*.json` |
| `nappes.py` | `nappes-{no3,ades,pfas}/` et leur version foncée `-sombre/` | `nappes.json` |
| `puits.py` | `puits-{no3,ades,pfas}/`, `-sombre/`, et `puits-*.json` (place, médiane et point médian de chaque puits) | `nappes.json` |
| `masses.py` | `masses-{no3,ades,pfas}/` et `-sombre/` : une étendue d'eau par nappe | `nappes.json`, `geo/nappes.json` |
| `pesticides.py sombre` | `pesticides-sombre/` | `pesticides.json` |
| `rivieres.py sombre` | `rivieres-no3-sombre/`, etc. | comme en clair |
| `papier.py` | `papier/`, le fond en relief de toutes les vues | relief seul |
| `nuit.py` | `nuit/` | `lumiere.json` |
| `niveau_vie.py` | `niveau-vie.json` : France déformée et maisons du récit `/recits/niveau-de-vie` (dessin : `village.ts`, `maison.ts`) | `niveau_vie.json` |
| `rouille.py` | `rouille/`, `rouille-sombre/` (transparent là où aucun ancien site n'est recensé) ; avec `motifs` : `tole.webp`, `tole-sombre.webp`, les mêmes rouilles pour le dessin de près | `casias.json` |
| `carton.py` | `carton/`, `carton-sombre/`, `carton.json` (place vraie, rayon et écart de chaque trou) | `lumiere.json`, `lumiere-communes.json` |
| `tissu.py` | `tissu.webp` : à quelle commune revient chaque croisement de fils ; l'étoffe elle-même est tissée en direct (`tissuLayer.ts`) | contours des communes |
| `buvard.py` | `buvard/`, `buvard-sombre/`, `buvard.json` (sites, familles et contour de chaque goutte) | `sols.json` |
| `briques.py` | `briques/`, `briques-sombre/`, `briques.json` (compte et silhouette de chaque pile) | `plastique.json` |
| `billes.py` | `billes/`, `billes-sombre/`, `billes.json` (place de chaque bille, pour l'infobulle) | `accidents.json`, `seveso.json` |

`preparer.py communes` et `preparer.py relief` fabriquent les fichiers de travail (communes en grille,
altitudes Terrarium d'AWS) ; `base.py` et `scene.py` sont les outils communs.

    pip install bpy skia-python numpy scipy shapely pyproj pillow     # Python 3.13
    export RENDUS_TMP=/tmp/rendus
    python preparer.py communes && python preparer.py relief
    python pesticides.py && python artif.py && python rivieres.py && python papier.py && python nuit.py && python billes.py
    python pesticides.py sombre && python rivieres.py sombre
    python nappes.py no3 && RENDUS_PX_KM=2.6 python nappes.py ades pfas
    for n in radon baignade littoral steu plages medicaments mines dechets algues radio zones; do python $n.py && RENDUS_THEME=sombre python $n.py; done
    for n in briques carton buvard rouille; do python $n.py && RENDUS_THEME=sombre python $n.py; done
    python rouille.py motifs && RENDUS_THEME=sombre python rouille.py motifs && python tissu.py
    python plages.py objets && RENDUS_THEME=sombre python plages.py objets

Le mode foncé montre les mêmes cartes en noir : ses tuiles vont dans `<nom>-sombre/`, transparentes, et se
posent sur le relief foncé du site (`public/data/geo/socle.webp`). `nuit` n'a qu'un jeu, déjà noir. Les
couleurs sont répétées dans `src/lib/papier.ts` (`PEST_SOMBRE`, `RIVIERE_SOMBRE`) pour les légendes.

Compter environ trois heures et demie sur quatre cœurs, sans carte graphique.

Les colonnes de pesticides sont vues de biais mais gardent leur base à sa place exacte : elles penchent
vers le nord de leur hauteur × tan 30°. La hauteur et la couleur suivent la même valeur.

Les nappes sont creusées, vues exactement à la verticale. Profondeur : moyenne locale des points de mesure, par
paliers. Perles : points dont le maximum dépasse le repère. Les nitrates vont jusqu'au zoom 8, les deux autres jusqu'au
zoom 7 (`RENDUS_PX_KM=2.6`), leurs formes sont larges.

Puits et nappes nommées se calculent à part, douze images en parallèle (`data-rendus-nappes.yml`) :
`python puits.py no3 papier`, `python masses.py pfas sombre`, etc. Un puits est plein quand la médiane de ses points
atteint le repère, et déborde au-delà ; il réunit les points d'une maille de 17,5 km. Une nappe a la couleur de la médiane
de ses points de mesure, trois au moins. On voit la première nappe sous le sol (horizon 1 du Sandre) ; un point peut capter
une nappe plus profonde, il compte alors pour celle-là. De près : `vuePuits` et `nappesNommees.ts`.

Les billes suivent la même règle (27°). Une bille par accident, posée au plus bas près de son lieu, les plus
graves en dernier ; un gros tas déborde donc jusqu'à une cinquantaine de kilomètres.

Les piles de sols consommés suivent la même règle : un bloc vaut 10 hectares, la hauteur est donc proportionnelle
aux hectares de la case de 5 km. Elle est volontairement étirée (6 km par bloc) pour séparer les villes.
L'arrondi à 10 hectares se reporte d'une case à sa voisine : une case de 3 hectares peut n'avoir aucun bloc, mais
le total du pays est juste. L'infobulle donne les hectares exacts de la case.

Ce que montrent ces cartes en clair et en foncé :

- rouille : la part de tôle rouillée d'une commune suit ses anciens sites au km² ; la forme des taches est un dessin.
- carton : la surface d'un trou est la lumière d'il y a dix ans, plafonnée pour quelques serres éclairées ; la part bouchée est
  la baisse depuis. Les trous trop serrés s'écartent (médiane nulle, 50 km au plus autour de Paris) et reviennent de près.
- étoffe : chaîne = pesticides achetés, trame = pesticides au robinet ; un fil large porte la moyenne de ce qu'il couvre.
- buvard : une goutte par groupe de sites au polluant nommé, un anneau par famille, en surface proportionnelle au compte.
- briques : une par site du plastique, une de plus par accident, empilées par case de 8 km.
- radon : trois hauteurs de socle, une par classe officielle, sous le vrai relief amplifié. Un potentiel, pas une mesure.
- baignade : une perle par site, écartée de ses voisines (2,6 km en médiane, 22 km au plus). En approchant, les
  points de la carte reprennent leur place exacte.
- littoral : le haut du verre est le maximum autorisé, le niveau est le cadmium ou le plomb, le plus proche de son
  maximum, au poids frais. Même calcul que `rocchRatio` (`src/lib/territoire.ts`) ; un test compare les deux.
- stations d'épuration : un bassin par station de 2 000 équivalents-habitants et plus, écarté de ses voisins (3 km en
  médiane, 58 km au plus autour de Paris). Le rayon suit la racine cubique de la pollution reçue, donc le volume lui est
  proportionnel, avec une taille minimale pour rester visible. L'angle de la passerelle n'est pas une donnée.
- déchets des plages : un objet flottant vaut 20 déchets pour 100 m (médiane des relevés), soit la valeur seuil
  européenne ; les familles suivent la composition des relevés. Chaque radeau est écarté vers le large (12 km en
  médiane, 95 km au plus) et relié à sa plage par un cordage. La couleur de l'eau est un décor, pas une donnée.
- médicaments : une alvéole couvre 34 × 25 km. Couleur : médiane, sur ses points, du nombre de médicaments trouvés par
  prélèvement ; volume de la gélule : médiane de leur quantité totale. Une bulle opaque dit que les analyses y sont trop
  peu sensibles pour comparer, une bulle vide qu'on n'y trouve le plus souvent rien, l'aluminium lisse qu'il n'y a pas de mesure.
- algues vertes : une feuille d'ulve par secteur breton. Son aire est exactement cent fois la surface échouée moyenne ;
  sa place en mer, sa forme et ses plis sont des choix de dessin. `ulve.ts` refait le même contour de près.
- radioactivité mesurée : une gerbe par balise, une trace par nSv/h, écartée de ses voisines (3 km en médiane, 25 km
  au plus). Bleu : part des rayons cosmiques, estimée d'après l'altitude ; chaud : le reste. Perle grise : balise non
  comparable. La direction des traces n'est pas une donnée. L'infobulle lit les mesures de la semaine, pas celles du dessin.
- zones vulnérables : un plateau d'une seule hauteur. Les sillons sont un motif, pas une donnée.

`RENDUS_THEME=sombre` écrit la version foncée dans `<nom>-sombre/`, transparente autour du pays (`scene.finir`).

Le workflow `data-rendus.yml` refait toutes ces images, sauf le fond `papier/`, chaque trimestre : les données changent
peu, et chaque passage ajoute environ 100 Mo à l'historique du dépôt.
