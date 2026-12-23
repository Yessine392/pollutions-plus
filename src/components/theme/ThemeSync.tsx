"use client";

import { usePathname } from "next/navigation";
import { useLayoutEffect } from "react";
import { lireTheme, poserTheme, suivreTheme, themeDePage } from "@/lib/theme";

/** Suit le choix du visiteur et la page affichée. La carte (« / ») pose elle-même le sien : la lumière la nuit y force le noir. */
export default function ThemeSync() {
  const chemin = usePathname();
  useLayoutEffect(() => {
    if (chemin === "/") return;
    const poser = () => poserTheme(themeDePage(chemin, lireTheme()));
    poser();
    return suivreTheme(poser);
  }, [chemin]);
  return null;
}
