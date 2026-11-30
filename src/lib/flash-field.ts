"use client";

import { toast } from "sonner";

/**
 * Cuando falta algo para guardar o avanzar (Mark, 28/11): lleva la pantalla a la casilla
 * marcada con `data-field="…"`, la ilumina en ámbar (clase .field-flash) y deja el cursor ahí.
 * Si hay varias ventanas abiertas, usa la de más arriba.
 */
export function flashField(key: string, message?: string) {
  if (message) toast.error(message);
  const all = document.querySelectorAll<HTMLElement>(`[data-field="${key}"]`);
  const el = all[all.length - 1];
  if (!el) return;
  el.scrollIntoView({ behavior: "smooth", block: "center" });
  el.classList.remove("field-flash");
  void el.offsetWidth;
  el.classList.add("field-flash");
  setTimeout(() => {
    const target = el.matches("input, textarea") ? el : el.querySelector<HTMLElement>("input:not([type=hidden]), textarea, button");
    target?.focus({ preventScroll: true });
  }, 350);
  setTimeout(() => el.classList.remove("field-flash"), 2200);
}
