import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Instrument_Serif } from "next/font/google";
import "./globals.css";

const geist = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
// titres : une serif éditoriale, en touches (accueil, pages commune et territoire)
const serif = Instrument_Serif({ variable: "--font-instrument-serif", subsets: ["latin"], weight: "400", style: ["normal", "italic"] });

export const metadata: Metadata = {
  metadataBase: new URL("https://pollutions-plus.vercel.app"),
  openGraph: { type: "website", locale: "fr_FR", siteName: "Pollutions+" },
  twitter: { card: "summary_large_image" },
  title: "Pollutions+ · L'air et l'eau en France, sans filtre",
  description:
    "Carte interactive de la pollution de l'air et de l'eau du robinet en France et des rejets industriels (PFAS, nitrates, pesticides, particules, NO₂, ozone), à partir des données publiques.",
};

export const viewport: Viewport = { themeColor: "#070a12" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr" className={`${geist.variable} ${geistMono.variable} ${serif.variable} h-full antialiased`}>
      <body className="h-full">{children}</body>
    </html>
  );
}
