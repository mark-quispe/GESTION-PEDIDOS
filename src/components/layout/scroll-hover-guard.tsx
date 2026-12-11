"use client";

import { useEffect } from "react";

/** Pausa visual global del hover durante el desplazamiento, incluidos paneles y modales. */
export function ScrollHoverGuard() {
  useEffect(() => {
    const root = document.documentElement;
    let lastX = 0;
    let lastY = 0;
    let pauseX = 0;
    let pauseY = 0;
    const moving = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      lastX = event.clientX;
      lastY = event.clientY;
      if (Math.abs(lastX - pauseX) + Math.abs(lastY - pauseY) > 4) {
        root.removeAttribute("data-hover-muted");
      }
    };
    const scrolling = () => {
      pauseX = lastX;
      pauseY = lastY;
      root.setAttribute("data-hover-muted", "");
      // Mark, 08/12: ya no se apaga la casilla agrandada al desplazar. Encenderla y apagarla
      // cambiaba el alto de la página a mitad del scroll y hacía saltar todo. La prioridad
      // se queda quieta hasta que el mouse se mueva (useHoverPriority).
    };
    document.addEventListener("pointermove", moving, { passive: true });
    document.addEventListener("scroll", scrolling, { capture: true, passive: true });
    return () => {
      document.removeEventListener("pointermove", moving);
      root.removeAttribute("data-hover-muted");
      document.removeEventListener("scroll", scrolling, true);
    };
  }, []);
  return null;
}
