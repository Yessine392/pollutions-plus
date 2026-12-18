"use client";

import { useRef, useState } from "react";

/**
 * Geste vertical sur une poignée (téléphone) : suit le doigt pendant le glissé,
 * puis appelle onUp / onDown si le geste dépasse le seuil, sinon onTap.
 * Renvoie le décalage à appliquer (translateY) et les gestionnaires à poser sur la poignée.
 */
export function useSwipe({
  onUp,
  onDown,
  onTap,
  threshold = 60,
}: {
  onUp?: () => void;
  onDown?: () => void;
  onTap?: () => void;
  threshold?: number;
}) {
  const start = useRef<{ y: number; t: number; id: number } | null>(null);
  const [dy, setDy] = useState(0);

  const end = (y: number) => {
    const s = start.current;
    start.current = null;
    setDy(0);
    if (!s) return;
    const d = y - s.y;
    const fast = Math.abs(d) > 25 && Date.now() - s.t < 250;
    if (d > threshold || (fast && d > 0)) onDown?.();
    else if (d < -threshold || (fast && d < 0)) onUp?.();
    else if (Math.abs(d) < 6) onTap?.();
  };

  const handlers = {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      start.current = { y: e.clientY, t: Date.now(), id: e.pointerId };
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (start.current?.id !== e.pointerId) return;
      setDy(e.clientY - start.current.y);
    },
    onPointerUp: (e: React.PointerEvent) => end(e.clientY),
    onPointerCancel: () => {
      start.current = null;
      setDy(0);
    },
  };

  return { dy, dragging: dy !== 0, handlers };
}
