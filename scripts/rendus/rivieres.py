"""Les rivières en faisceaux de fils : un cours d'eau est un écheveau, d'autant plus large que son débit
est grand ; chaque affluent garde ses fils un moment dans le fleuve. La couleur est la concentration
moyenne rapportée au repère. Une série de tuiles transparentes par polluant (no3, gly, ampa)."""
import sys

import numpy as np
import skia
from scipy.ndimage import gaussian_filter as flou
from scipy.ndimage import gaussian_filter1d as gf

from base import H, S, W, X0, Y1, l93, lire, rgb, tuiler

PAS = 0.8  # km entre deux points d'un fil
ECART = 0.74  # km entre deux fils
# rapport au repère → couleur : mêmes valeurs que EAU_PAPIER dans src/lib/papier.ts
RAMPE = [(0, "#1F4FA0"), (0.1, "#2C7FC4"), (0.2, "#4FB0CF"), (0.32, "#9CCFB4"), (0.44, "#F0CB5C"), (0.6, "#F0983A"), (0.8, "#DF4B2E"), (1, "#C3203A"), (1.5, "#7E0F3A")]
# mode foncé : le dégradé lumineux d'origine ; mêmes valeurs que RIVIERE_SOMBRE dans src/lib/papier.ts
RAMPE_SOMBRE = [(0, "#2F5F9E"), (0.1, "#2E8FD6"), (0.2, "#38BDF8"), (0.32, "#7FE3E0"), (0.44, "#D8EE9A"), (0.6, "#FBBF24"), (0.8, "#FB7A3C"), (1, "#F43F5E"), (1.5, "#FF5FA2")]


def couleur(v, rampe=RAMPE):
    x = [a for a, _ in rampe]
    c = np.array([rgb(h) * 255 for _, h in rampe])
    return np.stack([np.interp(v, x, c[:, k]) for k in range(3)], -1)


class Reseau:
    def __init__(self):
        r, geo = lire("carte/reseau.json"), lire("geo/reseau.json")
        T = l93()
        self.col = r["colonnes"]
        self.tr = r["troncons"]
        ix = {t[0]: i for i, t in enumerate(geo["troncons"])}
        self.aval = [ix.get(t[1], -1) for t in geo["troncons"]]

        def tracer(t):
            a = np.cumsum(np.array(t, float).reshape(-1, 2), 0) * 1e-4
            return np.stack(T(a[:, 0], a[:, 1]), 1) / 1e3

        self.pts = [tracer(t[0]) for t in self.tr]
        self.q = np.array([t[2] for t in self.tr], float)
        n = len(self.tr)
        amonts = [[] for _ in range(n)]
        for i, d in enumerate(self.aval):
            if d >= 0:
                amonts[d].append(i)
        # un cours d'eau descend tant qu'il est l'amont le plus fort de son aval
        suite = np.full(n, -1)
        for d in range(n):
            if amonts[d]:
                suite[max(amonts[d], key=lambda i: self.q[i])] = d
        continue_ = {m for m in suite if m >= 0}
        self.cours = []
        for i in range(n):
            if i in continue_:
                continue
            c = [i]
            while suite[c[-1]] >= 0:
                c.append(suite[c[-1]])
            self.cours.append(c)

    def valeurs(self, cle):
        v = np.array([-1 if t[self.col.index(cle)] is None else t[self.col.index(cle)] for t in self.tr], float)
        v[v < 0] = np.nan
        return v

    def ligne(self, c, v, suite=34):
        """Points réguliers le long du cours, prolongé de `suite` km dans la rivière où il se jette."""
        e, d, L = list(c), self.aval[c[-1]], 0
        while d >= 0 and L < suite:
            e.append(d)
            L += np.hypot(*np.diff(self.pts[d], axis=0).T).sum()
            d = self.aval[d]
        P, q, w, propre = [], [], [], 0
        for k, i in enumerate(e):
            p = self.pts[i]
            if P and np.hypot(*(P[-1][-1] - p[0])) > np.hypot(*(P[-1][-1] - p[-1])):
                p = p[::-1]
            P.append(p)
            q += [self.q[i] if k < len(c) else self.q[c[-1]]] * len(p)
            w += [v[i]] * len(p)
            if k == len(c) - 1:
                propre = len(q)
        P, q, w = np.concatenate(P), np.array(q), np.array(w)
        s = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]
        k = np.r_[True, np.diff(s) > 1e-6]
        s, P, q, w = s[k], P[k], q[k], w[k]
        if s[-1] < 3:
            return None
        t = np.arange(0, s[-1], PAS)
        ok = np.isfinite(w)
        val = np.interp(t, s[ok], w[ok]) if ok.any() else np.full(len(t), np.nan)
        return t, np.interp(t, s, P[:, 0]), np.interp(t, s, P[:, 1]), np.interp(t, s, q), val, s[min(propre, len(s) - 1)] if len(c) < len(e) else s[-1]


def dessiner(R, cle, sombre=False):
    v0 = R.valeurs(cle)
    sf = skia.Surface(W, H)
    cv = sf.getCanvas()
    cv.clear(0)
    rng = np.random.default_rng(4)
    for c in sorted(R.cours, key=lambda c: R.q[c[-1]]):
        l = R.ligne(c, v0)
        if l is None:
            continue
        t, X, Y, q, v, propre = l
        w = gf(0.36 * np.sqrt(q), 8 / PAS, mode="nearest")  # demi-largeur, km
        if propre < w.max() * 7:
            continue
        mer = R.aval[c[-1]] < 0 and q[-1] > 12 and (X[-1] < 1040 or Y[-1] < 6400) and not (Y[-1] > 6900 and X[-1] > 780)
        ouvre = np.ones(len(t))
        if mer:  # l'estuaire : les fils s'écartent et se perdent au large
            b = int(min(18, len(X) // 2) / PAS) + 1
            vx, vy = X[-1] - X[-b], Y[-1] - Y[-b]
            nn = np.hypot(vx, vy) + 1e-9
            E = 9 + w[-1] * 3.4
            m = int(E / PAS) + 2
            k = np.arange(1, m + 1) * PAS
            f = 1 + 1.25 * (k / E) ** 1.7
            X, Y = np.r_[X, X[-1] + vx / nn * k], np.r_[Y, Y[-1] + vy / nn * k]
            w, v, ouvre = np.r_[w, w[-1] * f], np.r_[v, np.full(m, v[-1])], np.r_[ouvre, f]
            t = np.arange(len(X)) * PAS
        sm = np.clip(w.max() * 1.5, 0.9, 9) / PAS
        X, Y = gf(X, sm, mode="nearest"), gf(Y, sm, mode="nearest")
        connu = np.isfinite(v).all()
        if connu:
            v = gf(v, 20 / PAS, mode="nearest")
        tx, ty = np.gradient(X), np.gradient(Y)
        L = np.hypot(tx, ty) + 1e-9
        tx, ty = gf(tx / L, sm, mode="nearest"), gf(ty / L, sm, mode="nearest")
        L = np.hypot(tx, ty) + 1e-9
        nx, ny = -ty / L, tx / L
        N = int((w / ouvre).max() / ECART)
        fin = np.clip((t[-1] - t) / (8 + w[-1] * 3), 0, 1) ** 0.7 if mer else np.clip((t[-1] - t) / 26, 0, 1) if propre < t[-1] - 1 else np.clip((t[-1] - t) / 2 + 0.6, 0, 1)
        base = couleur(v, RAMPE_SOMBRE if sombre else RAMPE) if connu else np.full((len(t), 3), 105.0 if sombre else 150.0)
        for k in sorted(range(-N, N + 1), key=lambda k: -abs(k)):
            o = abs(k) * ECART
            g = np.clip((w / ouvre - o) / (0.30 * o + 0.25), 0, 1) if k else np.ones_like(w)
            if k and g.max() <= 0:
                continue
            ph = rng.uniform(0, 6.28)
            ondule = 0.10 * np.sin(t / rng.uniform(9, 22) + ph) + 0.07 * np.sin(t / rng.uniform(4, 8) + ph * 2)
            off = np.sign(k) * o * ouvre * g * g * (3 - 2 * g) + ondule * np.minimum(1, w)
            px, py = (X + nx * off - X0) * S, (Y1 - (Y + ny * off)) * S
            a = (np.where(g > 0, np.clip(g * 3, 0, 1), 0) if k else np.clip(t / 6, 0.25, 1)) * fin * rng.uniform(0.72, 1)
            ton = rng.choice([0.62, 0.8, 0.92, 1, 1.08, 1.18], p=[0.12, 0.2, 0.23, 0.2, 0.15, 0.1])
            C = np.clip(base * ton, 0, 255)
            ep = ((0.34 + 0.16 * rng.random()) if N else np.clip(0.26 + 0.12 * np.sqrt(q.max()), 0.3, 0.55)) * S
            for i in range(0, len(t) - 1, 6):
                e = min(i + 7, len(t))
                al = a[i:e].mean()
                if al < 0.02:
                    continue
                p = skia.Path()
                p.moveTo(px[i], py[i])
                for j in range(i + 1, e):
                    p.lineTo(px[j], py[j])
                r, vv, b = C[min((i + e) // 2, len(C) - 1)]
                cv.drawPath(p, skia.Paint(AntiAlias=True, Style=skia.Paint.kStroke_Style, StrokeWidth=float(ep), Color=skia.Color(int(r), int(vv), int(b), int(255 * al))))
    im = np.asarray(sf.makeImageSnapshot().toarray(colorType=skia.kRGBA_8888_ColorType)).astype("f4")
    # ombre portée, dans la même image : une seule couche à charger
    a = im[..., 3] / 255
    d = round(0.8 * S)
    o = (0.5 if sombre else 0.26) * np.roll(flou(a, 0.75 * S), (d, d), (0, 1))
    A = a + o * (1 - a)
    rgbf = (im[..., :3] * a[..., None] + np.array([4, 6, 14] if sombre else [40, 34, 44], "f4") * (o * (1 - a))[..., None]) / np.maximum(A, 1e-4)[..., None]
    return np.concatenate([np.clip(rgbf, 0, 255), A[..., None] * 255], -1).astype("u1")


if __name__ == "__main__":
    R = Reseau()
    sombre = "sombre" in sys.argv[1:]
    for cle in [a for a in sys.argv[1:] if a != "sombre"] or ["no3", "gly", "ampa"]:
        tuiler(dessiner(R, cle, sombre), f"rivieres-{cle}{'-sombre' if sombre else ''}")
