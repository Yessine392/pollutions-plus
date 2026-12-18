# Code repris de God's Eye View

Les fichiers de ce dossier reprennent, adaptées à MapLibre et à TypeScript, des parties du code de
[God's Eye View](https://github.com/bilawalsidhu/gods-eye-view) (licence MIT, © 2026 Bilawal Sidhu).
Chaque fichier indique la source exacte des fonctions reprises.

| Fichier ici | Repris de | Ce qui est repris |
| --- | --- | --- |
| `streamlines.ts` | `src/layers/wind/streamlines.js`, `src/layers/wind/model.js`, `src/geo/vector.js` | tracé des lignes de courant (pas au point milieu, germes à aire égale par l'angle d'or), échantillonnage bilinéaire du vent (non utilisé sur la carte pour l'instant : le vent garde ses particules d'origine, préférées par l'équipe) |
| `flowShader.ts` | `src/render/cesium/drawStreamlines.js` (`FLOW_MATERIAL`) | le matériau « flux » : trace fantôme, traînée et pointe lumineuse qui glissent dans le sens du courant, extrémités adoucies |
| `fieldColor.ts` | `src/layers/airQuality/field.js` (`scalePosition`, `colorTable`, `writeColor`, `fieldOpacity`) | table de couleurs par bandes : la couleur d'une bande au milieu de la bande, fondu entre bandes, opacité qui croît avec la valeur |
| `split.ts` | `src/ui/imagerySplit.js` | séparateur avant / après : bornes, capture du pointeur, flèches (1 %, 5 % avec Maj), Origine/Fin, texte ARIA |
| `panoramax.ts` | `src/layers/streetLevel/providers/panoramax/policy.js`, `source.js` | lecture d'un item STAC Panoramax (`normalizeItem`, licences, auteur sans courriel, 360°), recherche des photos proches par position et par boîte réunies |
| `hls.ts` | `src/layers/recentImagery/catalog.js`, `model.js` | catalogue CMR des scènes HLS (Sentinel-2 S30, Landsat L30) et gabarit de tuiles GIBS |
| `heightFade.ts` | `src/layers/wind/gpuRendering.js` (`windHeightFade`) | fondu selon l'altitude (ici, selon le zoom) |

Texte de la licence d'origine :

```
MIT License

Copyright (c) 2026 Bilawal Sidhu

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

La licence MIT de God's Eye View couvre son code seulement, pas les données qu'il affiche : aucune
donnée de God's Eye View n'est reprise ici.
