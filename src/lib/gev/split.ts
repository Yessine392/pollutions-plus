// Séparateur « avant / après » : valeur de 0 à 1, glisser au pointeur, flèches, Origine/Fin, texte ARIA.
// Repris de God's Eye View : src/ui/imagerySplit.js (`createImagerySplit` : `clampUnit`, capture du
// pointeur, `HANDLE_KEYS`, pas de 1 % ou de 5 % avec Maj, `defaultValueText`). Ici sans magasin Pinia ni
// globe : la position est mesurée dans le cadre de la carte et transmise par `onChange`.

export const clampUnit = (v: unknown) => Math.max(0, Math.min(1, Number(v) || 0));

const HANDLE_KEYS = new Set(["ArrowLeft", "ArrowRight", "Home", "End"]);

/** Nouvelle valeur après une touche, ou null si la touche ne concerne pas le séparateur. */
export function splitKey(value: number, key: string, shift = false): number | null {
  if (!HANDLE_KEYS.has(key)) return null;
  if (key === "Home") return 0;
  if (key === "End") return 1;
  const step = shift ? 0.05 : 0.01;
  return clampUnit(value + (key === "ArrowRight" ? step : -step));
}

export function splitValueText(value: number, avant: string, apres: string) {
  const a = Math.round(clampUnit(value) * 100);
  return `${avant} sur ${a} % de la largeur, ${apres} sur ${100 - a} %`;
}

type Ptr = { button?: number; pointerId: number; clientX: number; currentTarget: EventTarget | null; preventDefault(): void };

/** Gestionnaires de pointeur pour la poignée ; `cadre` donne la boîte de la carte à partir de la poignée. */
export function splitPointer(cadre: (poignee: Element | null) => DOMRect | null | undefined, onChange: (v: number) => void) {
  let pointerId: number | null = null;
  let captor: Element | null = null;
  const fromX = (x: number) => {
    const r = cadre(captor);
    if (!r || r.width <= 0 || !Number.isFinite(x)) return;
    onChange(clampUnit((x - r.left) / r.width));
  };
  return {
    onPointerDown(e: Ptr) {
      if (e.button != null && e.button !== 0) return;
      e.preventDefault();
      pointerId = e.pointerId;
      captor = e.currentTarget as Element | null;
      captor?.setPointerCapture?.(e.pointerId);
      fromX(e.clientX);
    },
    onPointerMove(e: Ptr) {
      if (pointerId == null || e.pointerId !== pointerId) return;
      e.preventDefault();
      fromX(e.clientX);
    },
    onPointerUp(e: Ptr) {
      if (pointerId == null || e.pointerId !== pointerId) return;
      captor?.releasePointerCapture?.(e.pointerId);
      pointerId = null;
      captor = null;
    },
  };
}
