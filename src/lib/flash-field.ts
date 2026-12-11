"use client";

import { toast } from "sonner";

/**
 * Cuando falta algo para guardar o avanzar (Mark, 28/11): lleva la pantalla a la casilla
 * marcada con `data-field="…"`, la señala con una sacudida breve (clase .field-flash) y deja el cursor ahí.
 * Si hay varias ventanas abiertas, usa la de más arriba.
 */
export function flashField(key: string, message?: string) {
  if (message) toast.error(message);
  const all = document.querySelectorAll<HTMLElement>(`[data-field="${key}"]`);
  const el = all[all.length - 1];
  if (!el) return;
  el.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "center" });
  el.classList.remove("field-flash");
  el.getAnimations().forEach((animation) => animation.cancel());
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!reduced) {
    el.animate([
      { translate: "0 0" },
      { translate: "-7px 0", offset: .2 },
      { translate: "6px 0", offset: .38 },
      { translate: "-4px 0", offset: .54 },
      { translate: "3px 0", offset: .7 },
      { translate: "-1px 0", offset: .85 },
      { translate: "0 0" },
    ], { duration: 560, easing: "ease-out" });
  }
  el.animate([
    { outline: "1px solid var(--danger)", outlineOffset: "3px" },
    { outline: "1px solid transparent", outlineOffset: "3px" },
  ], { duration: reduced ? 1600 : 1200, easing: "ease-out" });  setTimeout(() => {
    const target = el.matches("input, textarea") ? el : el.querySelector<HTMLElement>("input:not([type=hidden]), textarea, button");
    target?.focus({ preventScroll: true });
  }, 350);

}
