import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Inconsolata, Source_Serif_4 } from "next/font/google";
import ThemeSync from "@/components/theme/ThemeSync";
import { SCRIPT_THEME, THEME_BARRE, THEME_DEFAUT } from "@/lib/theme";
import { Suspense } from "react";
import Pwa from "@/components/Pwa";
import AlertWatcher from "@/components/lieux/AlertWatcher";
import "./globals.css";

const geist = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
// titres : une serif éditoriale à graisse variable et taille optique (titres, grands chiffres, cartouche),
// et une machine à écrire pour les surtitres, légendes et mentions, comme sur mapped.earth
const serif = Source_Serif_4({ variable: "--font-serif", subsets: ["latin"], style: ["normal", "italic"], axes: ["opsz"] });
const mono = Inconsolata({ variable: "--font-carto", subsets: ["latin"] });

const TITLE = "Pollutions+ · L'air et l'eau en France, sans filtre";
const DESCRIPTION =
  "Carte interactive de la pollution de l'air et de l'eau du robinet en France et des rejets industriels (PFAS, nitrates, pesticides, particules, NO₂, ozone), à partir des données publiques.";

export const metadata: Metadata = {
  metadataBase: new URL("https://pollutions-plus.vercel.app"),
  title: { default: TITLE, template: "%s" },
  description: DESCRIPTION,
  applicationName: "Pollutions+",
  keywords: [
    "pollution",
    "qualité de l'air",
    "eau du robinet",
    "PFAS",
    "polluants éternels",
    "nitrates",
    "pesticides",
    "NO2",
    "particules fines",
    "ozone",
    "pollens",
    "sols pollués",
    "rejets industriels",
    "carte",
    "France",
    "données ouvertes",
  ],
  category: "environment",
  other: { "tdm-reservation": "1", "tdm-policy": "https://pollutions-plus.vercel.app/licences", copyright: "© Pollutions+, tous droits réservés" },
  openGraph: { type: "website", locale: "fr_FR", siteName: "Pollutions+" },
  twitter: { card: "summary_large_image" },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 } },
  appleWebApp: { capable: true, title: "Pollutions+", statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false, address: false, email: false },
};

export const viewport: Viewport = {
  themeColor: THEME_BARRE[THEME_DEFAUT],
  colorScheme: "light dark",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr" data-theme={THEME_DEFAUT} suppressHydrationWarning className={`${geist.variable} ${geistMono.variable} ${serif.variable} ${mono.variable} h-full antialiased`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: SCRIPT_THEME }} />
      </head>
      <body className="h-full">
        {/* lit l'adresse : isolé pour que les pages restent rendues d'avance */}
        <Suspense fallback={null}>
          <ThemeSync />
        </Suspense>
        <a href="#contenu" className="pp-skip">
          Aller au contenu
        </a>
        {children}
        <Pwa />
        <AlertWatcher />
      </body>
    </html>
  );
}
