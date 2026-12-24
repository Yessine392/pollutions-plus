import type { Metadata } from "next";
import Link from "next/link";
import { SiteNav } from "@/components/usages/SiteNav";

export const metadata: Metadata = { title: "Page introuvable · Pollutions+" };

export default function NotFound() {
  return (
    <main id="contenu" className="pp-page min-h-dvh bg-[var(--pp-bg)] px-5 py-10 text-white sm:px-10">
      <div className="mx-auto max-w-3xl">
        <SiteNav />
        <h1 className="pp-display text-[2.6rem] leading-[1.05] sm:text-5xl">Page introuvable</h1>
        <p className="mt-4 max-w-2xl text-white/65">
          Cette adresse ne mène à rien. <Link href="/" className="text-teal-300 hover:text-teal-200">Retourner à la carte</Link> ou{" "}
          <Link href="/ma-commune" className="text-teal-300 hover:text-teal-200">chercher votre commune</Link>.
        </p>
      </div>
    </main>
  );
}
