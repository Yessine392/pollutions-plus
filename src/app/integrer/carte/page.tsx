import type { Metadata } from "next";
import { Suspense } from "react";
import { carteLien, parseCarte } from "@/lib/embed";
import { EmbedMapLoader } from "@/components/diffusion/EmbedMapLoader";

export const metadata: Metadata = {
  title: "Carte Pollutions+",
  robots: { index: false, follow: true },
};

async function Carte({ searchParams }: PageProps<"/integrer/carte">) {
  const p = parseCarte(await searchParams);
  return <EmbedMapLoader theme={p.theme} center={[p.lon, p.lat]} zoom={p.z} insee={p.insee} titre={p.titre} legende={p.legende} lien={carteLien(p)} />;
}

export default function Page(props: PageProps<"/integrer/carte">) {
  return (
    <main id="contenu" className="relative h-dvh overflow-hidden bg-[#070a12]">
      <Suspense fallback={null}>
        <Carte {...props} />
      </Suspense>
    </main>
  );
}
