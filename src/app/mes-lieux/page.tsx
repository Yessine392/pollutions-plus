import type { Metadata } from "next";
import { MesLieux } from "@/components/lieux/MesLieux";
import { SiteNav } from "@/components/usages/SiteNav";

export const metadata: Metadata = {
  title: "Mes lieux : alertes pollution de l'eau et de l'air pour ma commune · Pollutions+",
  description:
    "Suivez votre commune, celle de vos proches ou de votre lieu de travail : alertes quand l'eau du robinet dépasse une limite ou qu'un pic de pollution de l'air est prévu, par notification ou flux RSS. Sans compte.",
  alternates: { canonical: "/mes-lieux" },
  openGraph: { title: "Mes lieux · Pollutions+", description: "Alertes pollution de l'eau et de l'air pour vos communes, sans compte.", url: "/mes-lieux" },
};

export default function Page() {
  return (
    <main id="contenu" className="min-h-dvh overflow-y-auto bg-[var(--pp-bg)] px-5 py-8 text-white sm:px-10">
      <div className="mx-auto max-w-4xl">
        <SiteNav current="/mes-lieux" />
        <header className="pb-8 pt-6">
          <p className="text-[11px] uppercase tracking-[0.2em] text-teal-300/80">Mes lieux</p>
          <h1 className="mt-2 pp-display text-[2.6rem] leading-[1.05] sm:text-6xl">Soyez prévenu, chez vous et chez vos proches</h1>
          <p className="mt-4 max-w-2xl text-lg text-white/60">
            Suivez jusqu&apos;à douze communes. Pollutions+ vous signale quand l&apos;eau du robinet dépasse une limite de qualité ou qu&apos;un pic de
            pollution de l&apos;air est prévu. Sans compte, sans e-mail.
          </p>
        </header>
        <MesLieux />
      </div>
    </main>
  );
}
