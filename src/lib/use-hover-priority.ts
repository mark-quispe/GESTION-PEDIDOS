"use client";

import { useEffect, type RefObject } from "react";

/** Prioridad aprobada de Agenda con selector configurable. */
export function useHoverPriority(rootRef: RefObject<HTMLElement | null>, selector: string) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let active: Element | null = null;
    let candidate: Element | null = null;
    // Mark, 08/12: al crecer una casilla, el borde se mueve bajo un mouse quieto y el navegador
    // dispara over/out solo; eso hacía parpadear la atenuación. Solo cambia si el mouse se movió de verdad.
    let x = 0;
    let y = 0;
    let cx = 0;
    let cy = 0;
    let moved = true;
    const move = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      cx = event.clientX;
      cy = event.clientY;
      if (!moved && Math.abs(cx - x) + Math.abs(cy - y) > 4) {
        moved = true;
        schedule(event.target);
      }
    };
    const schedule = (target: EventTarget | null) => {
      if (!moved) return;
      const next = target instanceof Element ? target.closest(selector) : null;
      const contained = next && root.contains(next) ? next : null;
      if (candidate === contained) return;
      candidate = contained;
      clearTimeout(timer);
      timer = setTimeout(() => {
        active?.removeAttribute("data-hover-priority");
        contained?.setAttribute("data-hover-priority", "");
        active = contained;
        moved = false;
        x = cx;
        y = cy;
      }, 60);
    };
    const over = (event: PointerEvent) => { if (event.pointerType === "mouse") schedule(event.target); };
    const out = (event: PointerEvent) => { if (event.pointerType === "mouse") schedule(event.relatedTarget); };
    root.addEventListener("pointermove", move);
    root.addEventListener("pointerover", over);
    root.addEventListener("pointerout", out);
    return () => {
      clearTimeout(timer);
      active?.removeAttribute("data-hover-priority");
      root.removeEventListener("pointermove", move);
      root.removeEventListener("pointerover", over);
      root.removeEventListener("pointerout", out);
    };
  }, [rootRef, selector]);
}
