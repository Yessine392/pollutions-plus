"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { CADRE, MAISON, nuance, numero, planche } from "@/lib/maison";
import { suivreTheme } from "@/lib/theme";
import { type Bloc, type Cadre, type Place, type Scene, type VillageData, aspect, cadrer, placer } from "@/lib/village";

export type BlocMaisons = { scene: Scene; contenu: ReactNode };
/** Parts exactes, calculées sur les habitants : les maisons, elles, comptent par paquets. */
export type PartsMaisons = Record<"usine" | "air", { tout: number[]; ville: number[]; campagne: number[] }>;

const DUREE = 1500;
const doux = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const mele = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * Récit défilant en maisons : elles restent fixes derrière le texte et changent de place à chaque bloc, de la vraie
 * France à la France déformée, puis rangées par niveau de vie.
 */
export function RecitMaisons({ blocs, parts }: { blocs: BlocMaisons[]; parts: PartsMaisons }) {
  const [i, setI] = useState(0);
  const [bulle, setBulle] = useState<{ x: number; y: number; nom: string } | null>(null);
  const [etat, setEtat] = useState<"attente" | "pret" | "erreur">("attente");
  const refs = useRef<(HTMLElement | null)[]>([]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const jouer = useRef<(s: Scene) => void>(() => {});
  const trouver = useRef<(x: number, y: number) => { x: number; y: number; nom: string } | null>(() => null);
  const scene = useRef<Scene>(blocs[0].scene);
  const partsRef = useRef(parts);

  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setI(Number((e.target as HTMLElement).dataset.i));
      },
      { rootMargin: "-45% 0px -45% 0px" },
    );
    refs.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    scene.current = blocs[i].scene;
    jouer.current(blocs[i].scene);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- les blocs viennent du serveur et ne changent pas
  }, [i]);

  useEffect(() => {
    const c = canvas.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    let fini = false;
    let d: VillageData | null = null;
    let demande = 0;
    let debut = 0;
    let de: Place[] = [];
    let vers: Place[] = [];
    let ici: Place[] = [];
    let chiffres: Bloc[] = [];
    let nets = 0; // opacité des chiffres
    // pays : 0 vraie forme, 1 déformée ; et son opacité
    const pays = { m: 0, a: 1, m0: 0, a0: 1, m1: 0, a1: 1 };
    let feuille: { image: HTMLCanvasElement; r: number } | null = null;
    let cadre: Cadre = { x: 0, y: 0, l: 1, h: 1 };
    let dpr = 1;
    let clair = true;
    const calme = window.matchMedia("(prefers-reduced-motion: reduce)");
    const polices = { titre: "serif", texte: "sans-serif" };

    const mesurer = () => {
      const { clientWidth: l, clientHeight: h } = c;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      c.width = l * dpr;
      c.height = h * dpr;
      clair = document.documentElement.dataset.theme === "papier";
      const st = getComputedStyle(c);
      polices.titre = st.getPropertyValue("--font-serif") || "serif";
      polices.texte = st.fontFamily;
      // à côté du texte sur grand écran, au-dessus sur téléphone
      const texte = refs.current[0]?.firstElementChild?.getBoundingClientRect().right ?? 488;
      const x = texte - c.getBoundingClientRect().left + 28;
      cadre = l >= 900 ? { x, y: 84, l: l - x - 48, h: h - 196 } : { x: 14, y: 96, l: l - 40, h: h * 0.44 - 96 };
      feuille = null;
    };
    const sprites = (r: number) => {
      // les images sont faites à la plus grande taille utile, puis réduites
      if (!feuille || feuille.r < r * 0.9) {
        const image = document.createElement("canvas");
        planche(image, Math.max(24, r * 1.6), MAISON[clair ? "clair" : "sombre"]);
        feuille = { image, r: Math.max(24, r * 1.6) };
      }
      return feuille;
    };

    const dessiner = () => {
      if (!d || !ctx) return;
      const { width: W, height: H } = c;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const teintes = MAISON[clair ? "clair" : "sombre"];
      const encre = clair ? "#26221f" : "#f1ece2";
      if (pays.a > 0.01) {
        const o = cadrer(d, cadre);
        const trace = (dy: number) => {
          ctx.beginPath();
          for (const anneau of d!.contours) {
            anneau.forEach((p, n) => {
              const x = o.x + mele(p[0], p[2], pays.m) * o.k;
              const y = o.y + mele(p[1], p[3], pays.m) * o.k + dy;
              if (n) ctx.lineTo(x, y);
              else ctx.moveTo(x, y);
            });
            ctx.closePath();
          }
        };
        ctx.globalAlpha = pays.a;
        ctx.lineJoin = "round";
        // l'épaisseur du plateau, puis le pré et les limites des départements
        trace(Math.max(3, 9 * o.k));
        ctx.fillStyle = ctx.strokeStyle = nuance(teintes.pre, clair ? 0.72 : 0.55);
        ctx.lineWidth = 1.5;
        ctx.fill();
        ctx.stroke();
        trace(0);
        ctx.fillStyle = teintes.pre;
        ctx.strokeStyle = teintes.pre;
        ctx.fill();
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.lineWidth = 0.7;
        ctx.strokeStyle = clair ? "rgba(255,255,255,.75)" : "rgba(255,255,255,.12)";
        ctx.stroke();
      }
      // les maisons effacées d'abord, puis les autres du nord au sud
      const ordre = ici.map((_, n) => n).sort((a, b) => ici[a].y - ici[b].y);
      const f = sprites(Math.max(...ici.map((p) => p.r)) * dpr);
      const [lw, lh] = [f.image.width / 5, f.image.height / 4];
      for (const n of ordre) {
        const p = ici[n];
        const vu = aspect(d.maisons[n]);
        // rangées, les maisons ne montrent que ce qui les trie
        const s0 = scene.current;
        const k = numero(s0.genre === "rangs" ? { ...vu, air: vu.air && s0.tri === "air", usine: vu.usine && s0.tri === "usine" } : vu);
        const s = p.r / f.r;
        ctx.globalAlpha = mele(clair ? 0.2 : 0.3, 1, p.a);
        ctx.drawImage(f.image, (k % 5) * lw, Math.floor(k / 5) * lh, lw, lh, p.x + CADRE.x0 * p.r, p.y - CADRE.y1 * p.r, lw * s, lh * s);
      }
      if (pays.a > 0.01) {
        const o = cadrer(d, cadre);
        ctx.globalAlpha = pays.a;
        ctx.font = `600 ${cadre.l < 500 ? 10.5 : 13}px ${polices.texte}`;
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = clair ? "rgba(255,253,247,.92)" : "rgba(7,10,18,.9)";
        ctx.fillStyle = encre;
        ctx.textAlign = "center";
        for (const [nom, x0, y0, x1, y1] of d.villes) {
          if (cadre.l < 500 && !["Paris", "Lyon", "Marseille", "Lille", "Toulouse"].includes(nom)) continue;
          const [x, y] = [o.x + mele(x0, x1, pays.m) * o.k, o.y + mele(y0, y1, pays.m) * o.k + 4];
          ctx.strokeText(nom, x, y);
          ctx.fillText(nom, x, y);
        }
      }
      if (nets > 0.01 && scene.current.genre === "rangs") {
        const petit = cadre.l < 500;
        const { tri } = scene.current;
        ctx.globalAlpha = nets;
        ctx.fillStyle = encre;
        for (const b of chiffres) {
          const v = partsRef.current[tri][b.ville === null ? "tout" : b.ville ? "ville" : "campagne"][b.toit];
          ctx.textAlign = "center";
          const taille = petit ? 19 : b.ville === null ? 36 : 26;
          ctx.font = `600 ${taille}px ${polices.titre}`;
          const haut = Math.min(...chiffres.filter((x) => x.ville === b.ville).map((x) => x.y));
          ctx.fillText(`${Math.round(v * 100)} %`, b.x + b.l / 2, (b.ville === null ? haut : b.y) - (petit ? 7 : 14));
          // le trait dit où s'arrête la part, au dixième de rangée près
          ctx.strokeStyle = encre;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(b.x - 4, b.trait);
          ctx.lineTo(b.x + b.l + 4, b.trait);
          ctx.stroke();
        }
        ctx.font = `600 ${petit ? 10.5 : 13}px ${polices.texte}`;
        for (const v of new Set(chiffres.map((b) => b.ville))) {
          const l = chiffres.filter((b) => b.ville === v);
          const bas = Math.max(...l.map((b) => b.y + b.h)) + (petit ? 13 : 18);
          if (v === null || !v) {
            ctx.textAlign = "left";
            ctx.fillText("les plus modestes", l[0].x, bas);
            ctx.textAlign = "right";
            ctx.fillText("les plus aisés", l[4].x + l[4].l, bas);
          }
          if (v !== null) {
            ctx.textAlign = "left";
            ctx.font = `600 ${petit ? 11 : 15}px ${polices.titre}`;
            ctx.fillText(v ? "En ville" : "À la campagne", l[0].x, l[0].y - (petit ? 27 : 46));
            ctx.font = `600 ${petit ? 10.5 : 13}px ${polices.texte}`;
          }
        }
      }
      ctx.globalAlpha = 1;
    };

    const image = (t: number) => {
      demande = 0;
      const k = debut ? Math.min(1, (t - debut) / DUREE) : 1;
      // la vague part de l'ouest : chaque maison attend son tour
      const [x0, l] = [cadre.x, cadre.l];
      ici = vers.map((b, n) => {
        const a = de[n] ?? b;
        const retard = 0.35 * Math.max(0, Math.min(1, (a.x - x0) / l));
        const e = doux(Math.max(0, Math.min(1, (k - retard) / 0.65)));
        return { x: mele(a.x, b.x, e), y: mele(a.y, b.y, e), r: mele(a.r, b.r, e), a: mele(a.a, b.a, e) };
      });
      const e = doux(k);
      pays.m = mele(pays.m0, pays.m1, e);
      pays.a = mele(pays.a0, pays.a1, e);
      nets = Math.max(0, (k - 0.7) / 0.3);
      dessiner();
      if (k < 1 && !fini) demande = requestAnimationFrame(image);
    };
    const lancer = (s: Scene, anime: boolean) => {
      if (!d) return;
      const p = placer(d, s, cadre);
      de = ici.length ? ici : p.places.map((q) => ({ ...q, r: 0 }));
      vers = p.places;
      chiffres = p.blocs;
      Object.assign(pays, { m0: pays.m, a0: pays.a, m1: s.genre === "carte" ? (s.forme === "vraie" ? 0 : 1) : pays.m, a1: s.genre === "carte" ? 1 : 0 });
      debut = anime && !calme.matches ? performance.now() : 0;
      cancelAnimationFrame(demande);
      demande = requestAnimationFrame(image);
      setBulle(null);
    };
    jouer.current = (s) => lancer(s, true);
    trouver.current = (x, y) => {
      if (!d) return null;
      // la plus au sud passe devant
      let mieux = -1;
      ici.forEach((p, n) => {
        if (Math.abs(x - p.x) < p.r && y - p.y < p.r * 0.9 && p.y - y < p.r * 1.1 && (mieux < 0 || p.y > ici[mieux].y)) mieux = n;
      });
      return mieux < 0 ? null : { x: ici[mieux].x, y: ici[mieux].y - ici[mieux].r, nom: d.maisons[mieux][4] };
    };
    const refaire = () => {
      mesurer();
      lancer(scene.current, false);
    };
    mesurer();
    const ro = new ResizeObserver(refaire);
    ro.observe(c);
    const quitterTheme = suivreTheme(() => requestAnimationFrame(refaire));
    fetch("/data/rendus/niveau-vie.json")
      .then((r) => (r.ok ? (r.json() as Promise<VillageData>) : Promise.reject(new Error(String(r.status)))))
      .then((v) => {
        if (fini) return;
        d = v;
        setEtat("pret");
        lancer(scene.current, true);
      })
      .catch(() => !fini && setEtat("erreur"));
    return () => {
      fini = true;
      cancelAnimationFrame(demande);
      ro.disconnect();
      quitterTheme();
    };
  }, []);

  const survol = (e: React.PointerEvent) => {
    const b = canvas.current?.getBoundingClientRect();
    if (b) setBulle(trouver.current(e.clientX - b.left, e.clientY - b.top));
  };

  return (
    <div className="relative" onPointerMove={survol} onPointerDown={survol} onPointerLeave={() => setBulle(null)}>
      <div className="sticky top-0 h-dvh w-full overflow-hidden">
        <canvas ref={canvas} className="h-full w-full" data-testid="village" data-etat={etat} data-etape={i} role="img" aria-label="Chaque maison représente 50 000 habitants ; son toit dit le niveau de vie de leur commune. Les chiffres sont donnés dans le texte." />
        {etat === "erreur" && <p className="absolute inset-x-0 top-1/3 text-center text-sm text-white/60">Le dessin n&apos;a pas pu être chargé. Les chiffres restent dans le texte.</p>}
        {bulle && (
          <div className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-xl bg-[var(--pp-bg)] px-3 py-1.5 text-xs text-white shadow-lg ring-1 ring-white/15" style={{ left: bulle.x, top: bulle.y - 6 }}>
            50 000 habitants, autour de <b>{bulle.nom}</b>
          </div>
        )}
        <div className="absolute right-4 top-1/2 flex -translate-y-1/2 flex-col gap-1.5" aria-hidden>
          {blocs.map((_, k) => (
            <span key={k} className={`w-1.5 rounded-full transition-all ${k === i ? "h-6 bg-[#C8432D]" : "h-1.5 bg-white/30"}`} />
          ))}
        </div>
      </div>
      <div className="pointer-events-none relative -mt-[100dvh]">
        {blocs.map((b, k) => (
          <section
            key={k}
            data-i={k}
            ref={(el) => {
              refs.current[k] = el;
            }}
            className="flex min-h-dvh items-end px-4 pb-20 pt-[52dvh] min-[900px]:items-center min-[900px]:px-10 min-[900px]:py-24"
          >
            <div className={`pointer-events-auto w-full max-w-md rounded-3xl min-[900px]:max-[1200px]:max-w-sm bg-[color-mix(in_srgb,var(--pp-bg)_90%,transparent)] p-5 ring-1 ring-white/10 backdrop-blur-md transition-opacity duration-500 sm:p-7 ${k === i ? "opacity-100" : "opacity-40"}`}>
              {b.contenu}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
