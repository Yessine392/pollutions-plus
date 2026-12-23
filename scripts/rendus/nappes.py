"""Les nappes en creux : la France est un bloc de terre, creusé en terrasses là où l'eau souterraine est chargée.

    python nappes.py [no3 ades pfas] [papier sombre]     (RENDUS_PX_KM=2.6 : tuiles jusqu'au zoom 7 seulement)

La profondeur suit la moyenne locale des points de mesure (24 mois), par paliers ; les perles sont les points
dont le maximum dépasse le repère. Vue exactement verticale : chaque point reste à sa place sur la carte.
Tuiles transparentes hors du bloc (seule son ombre déborde) : elles se posent sur n'importe quel fond."""
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, label, map_coordinates
from scipy.spatial import cKDTree

from base import H, S, TMP, W, X0, X1, Y0, Y1, l93, lire, tuiler
from preparer import altitude
from scene import lin, maillage, matiere, rendre, scene, soleil

R = 0.4  # km, maille du terrain
FOND = -52.0  # base du bloc, en km de la scène (hauteurs très exagérées)
MARCHE = 5.2
LOIN = 32.0  # km : au-delà, aucun point de mesure assez proche, la surface reste intacte et grise

# Paliers : les mêmes que NAPPES_CREUX dans src/lib/papier.ts
POLLUANTS = {
    "no3": ("nno3", 50.0, [4, 8, 12, 16, 20, 25, 30, 40, 50]),
    "ades": ("ades", 0.1, [0.002, 0.005, 0.01, 0.015, 0.02, 0.03, 0.045, 0.07, 0.1]),
    "pfas": ("npfas", 0.1, [0.002, 0.005, 0.01, 0.015, 0.02, 0.03, 0.045, 0.07, 0.1]),
}
THEMES = {
    "papier": dict(
        couleurs=["#F3F1E8", "#EFF0BE", "#E6E77A", "#DED23A", "#E0A92A", "#DB7C27", "#C24E27", "#98292E", "#5E1433", "#280A22"],
        vide="#D5D1C8", tranche=1.0, ciel=((0.86, 0.92, 1), 0.55), soleil=(2.55, (1, 0.95, 0.88)), lueur=0.0, ombre=0.6, suffixe="",
    ),
    "sombre": dict(
        couleurs=["#2A3040", "#3A3F3E", "#54543A", "#7B7431", "#A8912A", "#D09A28", "#E8842A", "#F05F2C", "#F03A32", "#FF2F4A"],
        vide="#1B1F2B", tranche=0.16, ciel=((0.5, 0.62, 1), 0.42), soleil=(3.0, (0.85, 0.9, 1)), lueur=0.22, ombre=0.7, suffixe="-sombre",
    ),
}
PERLE = "#E0FF2E"
STRATES = [(-3, "#8C7A63"), (-9, "#E4D6B8"), (-17, "#CDBB97"), (-22, "#EFE6D0"), (-32, "#C9C3AE"), (-37, "#A9AE9F"), (-99, "#D8C7A4")]


def mesures(cle):
    """x, y (km), moyenne et maximum des points de mesure de métropole."""
    d = lire("nappes.json")
    c = [d["columns"].index(k) for k in ("lon", "lat", f"{cle}_moy", f"{cle}_max")]
    p = np.array([[r[k] for k in c] for r in d["rows"] if r[c[2]] is not None and r[c[0]] is not None], "f8")
    p = p[(p[:, 0] > -6) & (p[:, 0] < 10) & (p[:, 1] > 41)]
    x, y = l93()(p[:, 0], p[:, 1])
    return x / 1e3, y / 1e3, p[:, 2], p[:, 3]


def champ(x, y, v, XX, YY):
    """Moyenne pondérée des 60 points les plus proches, lissée selon leur densité ; distance au plus proche."""
    q = 3  # calculé sur une maille plus lâche (1,2 km), le champ est lisse
    gx, gy = XX[::q, ::q], YY[::q, ::q]
    d, i = cKDTree(np.c_[x, y]).query(np.c_[gx.ravel(), gy.ravel()], k=60)
    s = np.clip(d[:, 12], 7, 28)[:, None]
    w = np.exp(-0.5 * (d / s) ** 2) + 1e-30
    V = ((w * v[i]).sum(1) / w.sum(1)).reshape(gx.shape)
    ij = [(np.arange(n) / q)[:, None] if k == 0 else (np.arange(n) / q)[None] for k, n in enumerate(XX.shape)]
    g = lambda a: map_coordinates(a, np.broadcast_arrays(*ij), order=1, mode="nearest")
    return gaussian_filter(g(V), 1.1 / R), g(d[:, 0].reshape(gx.shape))


def terrain():
    """Grille du pays : coordonnées, appartenance (0 à 1, îlots retirés) et relief exagéré."""
    xs, ys = np.arange(X0 + R / 2, X1, R), np.arange(Y1 - R / 2, Y0, -R)
    XX, YY = np.meshgrid(xs, ys)
    m = np.asarray(Image.open(TMP / "masque.png").convert("L")).astype("f4") / 255
    p = (X1 - X0) / m.shape[1]
    m = map_coordinates(gaussian_filter(m, 0.6 / p), [(Y1 - YY) / p - 0.5, (XX - X0) / p - 0.5], order=1, mode="nearest")
    n, _ = label(m > 0.42)
    aire = np.bincount(n.ravel()) * R * R
    aire[0] = 0
    M = np.where(gaussian_filter((aire[n] > 20).astype("f4"), 2) > 0.02, m, 0)
    f = TMP / "alt0.5.npy"
    if not f.exists():
        np.save(f, altitude(0.5))
    e = np.maximum(np.load(f), 0)
    ech = lambda a: map_coordinates(a, [(Y1 - YY) / 0.5 - 0.5, (XX - X0) / 0.5 - 0.5], order=1, mode="nearest")
    return XX, YY, M, ech(gaussian_filter(e, 0.8)) / 1000 * 8.5 * (1 + 0.8 * np.exp(-ech(gaussian_filter(e, 6)) / 350))


def boule(n=20, k=12):
    a, b = np.meshgrid(np.arange(n) * 2 * np.pi / n, np.linspace(0.02, np.pi - 0.02, k), indexing="ij")
    v = np.stack([np.cos(a) * np.sin(b), np.sin(a) * np.sin(b), np.cos(b)], -1).reshape(-1, 3)
    i = np.arange(n * k).reshape(n, k)
    j = np.roll(i, -1, 0)
    return v, np.stack([i[:, :-1], i[:, 1:], j[:, 1:], j[:, :-1]], -1).reshape(-1, 4)


def bloc(sol, polluant, theme):
    XX, YY, M, relief = sol
    cle, repere, seuils = POLLUANTS[polluant]
    t = THEMES[theme]
    x, y, moy, mx = mesures(cle)
    V, loin = champ(x, y, moy, XX, YY)
    V = V / seuils[0]  # en premiers paliers : les pentes se comparent d'un polluant à l'autre
    V *= np.clip((LOIN - loin) / 16 + 0.5, 0, 1)
    gy, gx = np.gradient(V, R)
    g = np.hypot(gx, gy) * 0.95 + 0.028
    creux, K = np.zeros(V.shape, "f4"), np.zeros(V.shape, "i4")
    for s in seuils:
        u = np.clip((V - s / seuils[0]) / g + 0.5, 0, 1)
        creux += MARCHE * u * u * (3 - 2 * u)
        K += V > s / seuils[0]
    Z = relief * np.exp(-creux / 14) - creux
    C = np.concatenate([np.array([lin(c) for c in t["couleurs"]], "f4")[K], np.clip((K - 2) / 6, 0, 1)[..., None]], -1).astype("f4")
    C[loin > LOIN] = [*lin(t["vide"]), 0]

    scene(24, t["ciel"])
    soleil(312, 36, t["soleil"][0], 3, t["soleil"][1])
    # le terrain, sans ses mailles de mer
    i = np.arange(Z.size, dtype="i4").reshape(Z.shape)
    f = np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], -1).reshape(-1, 4)
    f = f[(M.ravel()[f] > 0.42).all(1)]
    garde, f2 = np.unique(f, return_inverse=True)
    pts = np.stack([XX, YY, Z], -1).reshape(-1, 3)[garde]
    maillage(pts, f2.reshape(-1, 4), matiere(attribut="Col", rugosite=0.55, brillant=0.3, lueur=t["lueur"]), C.reshape(-1, 4)[garde], lisse=True)
    # la tranche : ses arêtes sont celles qui n'appartiennent qu'à une maille
    a = np.concatenate([f[:, [k, (k + 1) % 4]] for k in range(4)])
    code = np.sort(a, 1) @ np.array([Z.size, 1], "i8")
    _, un, nb = np.unique(code, return_index=True, return_counts=True)
    a = a[un[nb == 1]]
    bx, by, bz = (q.ravel()[a] for q in (XX, YY, Z))
    vs, fs, cs, n0 = [], [], [], 0
    hauts = [0.0] + [z for z, _ in STRATES[:-1]] + [FOND]
    for (_, coul), h0, h1 in zip(STRATES, hauts, hauts[1:]):
        haut, bas = np.minimum(bz, h0 if h0 else 99), np.minimum(bz, h1)
        q = np.stack([np.stack([bx[:, k], by[:, k], z[:, k]], -1) for z, k in ((haut, 0), (bas, 0), (bas, 1), (haut, 1))], 1)
        vs.append(q.reshape(-1, 3))
        fs.append(np.arange(len(q) * 4).reshape(-1, 4) + n0)
        cs.append(np.tile(lin(coul) * t["tranche"], (len(q) * 4, 1)))
        n0 += len(q) * 4
    maillage(np.concatenate(vs), np.concatenate(fs), matiere(attribut="Col", rugosite=0.95, brillant=0.05), np.concatenate(cs))
    b = 4000
    maillage([(X0 - b, Y0 - b, FOND), (X1 + b, Y0 - b, FOND), (X1 + b, Y1 + b, FOND), (X0 - b, Y1 + b, FOND)], [(0, 1, 2, 3)], matiere(tuple(lin("#EAE6DE")), rugosite=1, brillant=0))
    # les perles
    lit = lambda q, px, py: map_coordinates(q, [(Y1 - py) / R - 0.5, (px - X0) / R - 0.5], order=1, mode="nearest")
    o = (mx > repere) & (lit(M, x, y) > 0.5)
    r = 2.2 * np.minimum(mx[o] / repere, 8) ** 0.6
    v, bf = boule()
    centres = np.stack([x[o], y[o], lit(Z, x[o], y[o]) + r * 0.8], 1)
    maillage((centres[:, None] + v[None] * r[:, None, None]).reshape(-1, 3), (bf[None] + np.arange(len(r))[:, None, None] * len(v)).reshape(-1, 4), matiere(tuple(lin(PERLE)), rugosite=0.22, brillant=0.6), lisse=True)
    print(f"{polluant} {theme} : {len(r)} perles", flush=True)
    return t


def detourer(im, M, ombre):
    """Rendu brut → RGBA : le bloc opaque, son ombre portée en noir transparent, rien ailleurs."""
    ref = np.median(im[: int(40 * S), : int(200 * S)].reshape(-1, 3).astype("f4"), 0).mean()
    out = np.zeros((H, W, 4), "u1")
    xs = ((np.arange(W) + 0.5) / S) / R - 0.5
    bord = np.clip(np.minimum(np.arange(W), W - 1 - np.arange(W)) / S / 45, 0, 1)
    for a in range(0, H, 512):  # par bandes : l'image entière en flottants ne tient pas en mémoire
        ys = ((np.arange(a, min(H, a + 512)) + 0.5) / S) / R - 0.5
        terre = np.clip((map_coordinates(M, np.broadcast_arrays(ys[:, None], xs[None]), order=1, mode="nearest") - 0.42) / 0.12, 0, 1)
        z = im[a : a + 512].astype("f4")
        o = np.clip(1 - z.mean(-1) / ref, 0, 1)
        o = np.where(o < 0.03, 0, o) * ombre * bord
        alpha = terre + (1 - terre) * o
        c = (z * terre[..., None] + np.array([30, 28, 40]) * ((1 - terre) * o)[..., None]) / np.maximum(alpha, 1e-4)[..., None]
        out[a : a + 512, :, :3], out[a : a + 512, :, 3] = c.clip(0, 255), alpha * 255
    return out


def main():
    args = sys.argv[1:]
    sol = terrain()
    for p in [a for a in args if a in POLLUANTS] or POLLUANTS:
        for th in [a for a in args if a in THEMES] or THEMES:
            t = bloc(sol, p, th)
            tuiler(detourer(rendre(0), sol[2], t["ombre"]), f"nappes-{p}{t['suffixe']}", zmax=8 if S > 4 else 7)


if __name__ == "__main__":
    main()
