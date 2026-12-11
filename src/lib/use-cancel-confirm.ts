"use client";

import { useEffect } from "react";

/**
 * Confirmación en dos clics («¿Quitar?», «¿Borrar?»): Esc o un clic fuera del botón la cancela (Mark, 28/11).
 * El botón de confirmar lleva `data-confirm`.
 */
export function useCancelConfirm(active: unknown, cancel: () => void) {
  useEffect(() => {
    if (!active) return;
    const down = (e: PointerEvent) => !(e.target as Element | null)?.closest("[data-confirm]") && cancel();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        cancel();
      }
    };
    document.addEventListener("pointerdown", down);
    window.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("pointerdown", down);
      window.removeEventListener("keydown", key, true);
    };
  }, [active, cancel]);
}
