import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import "./globals.css";

const geist = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Pollutions+ · L'air et l'eau en France, sans filtre",
  description:
    "Carte interactive de la pollution de l'air et de l'eau du robinet en France (PFAS, nitrates, pesticides, particules, NO₂, ozone), à partir des données publiques.",
};

export const viewport: Viewport = { themeColor: "#0b0f17" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr" className={`${geist.variable} h-full antialiased`}>
      <body className="h-full">{children}</body>
    </html>
  );
}
