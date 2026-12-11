"use client";

import { useLayoutEffect, type RefObject } from "react";
import { usePathname } from "next/navigation";

/** Entrada de los bloques e ítems visibles al entrar en la pestaña. */
export function useEntryStagger(rootRef: RefObject<HTMLElement | null>, selector: string, groupSelector?: string) {
  const pathname = usePathname();
  useLayoutEffect(() => {
    const root = rootRef.current;
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!root || preference.matches) return;
    const elements = Array.from(root.querySelectorAll<HTMLElement>(selector)).filter((element) => {
      const box = element.getBoundingClientRect();
      return box.width > 0 && box.height > 0 && box.top < window.innerHeight && box.bottom > 0;
    });
    const groupPositions = new Map<Element, number>();
    const animations = elements.map((element, index) => {
      let position = index;
      if (groupSelector) {
        const group = element.closest(groupSelector) ?? root;
        position = group === element ? 0 : (groupPositions.get(group) ?? 0);
        if (group !== element) groupPositions.set(group, position + 1);
      }
      const animation = element.animate(
        [
          { opacity: 0, translate: "0 20px" },
          { opacity: 1, translate: "0 0" },
        ],
        {
          duration: 750,
          delay: Math.min(position * 110, 1000),
          easing: "cubic-bezier(.23,1,.32,1)",
          fill: "backwards",
        },
      );
      return animation;
    });
    const cancel = () => animations.forEach((animation) => animation.cancel());
    const onPreferenceChange = () => { if (preference.matches) cancel(); };
    preference.addEventListener("change", onPreferenceChange);
    return () => {
      cancel();
      preference.removeEventListener("change", onPreferenceChange);
    };
  }, [rootRef, selector, groupSelector, pathname]);
}
