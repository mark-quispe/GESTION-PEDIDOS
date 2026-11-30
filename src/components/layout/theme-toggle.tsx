"use client";

import { useEffect, useState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { THEME_KEY, type ThemePref } from "@/lib/theme";
import { cn } from "@/lib/utils";
import "./theme-ink.css";

const OPTIONS: { value: ThemePref; label: string; icon: typeof Sun }[] = [
  { value: "light", label: "Claro", icon: Sun },
  { value: "dark", label: "Oscuro", icon: Moon },
  { value: "system", label: "Sistema", icon: Monitor },
];

function readPref(): ThemePref {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === "light" || v === "system" ? v : "dark";
  } catch {
    return "dark";
  }
}

function apply(pref: ThemePref) {
  const root = document.documentElement;
  const dark = pref === "dark" || (pref === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  // Cambio instantáneo: se desactivan las transiciones durante un fotograma.
  root.classList.add("theme-switching");
  root.dataset.theme = dark ? "dark" : "light";
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove("theme-switching")));
}

/**
 * El tema nuevo se derrama como una mancha de tinta desde el botón (Mark, 29/11).
 * Usa View Transitions; sin soporte o con «reducir movimiento», cambia al instante.
 */
function inkSwitch(pref: ThemePref, e?: React.MouseEvent) {
  const root = document.documentElement;
  const dark = pref === "dark" || (pref === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  const same = root.dataset.theme === (dark ? "dark" : "light");
  const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } };
  if (same || !doc.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return apply(pref);
  const r = (e?.currentTarget as HTMLElement | undefined)?.getBoundingClientRect();
  const x = r ? r.left + r.width / 2 : 40;
  const y = r ? r.top + r.height / 2 : innerHeight - 40;
  // La mancha es un círculo irregular: se agranda hasta cubrir la esquina más lejana con margen.
  const far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const end = far * 2.9;
  const t = doc.startViewTransition(() => {
    root.dataset.theme = dark ? "dark" : "light";
  });
  t.ready.then(() => {
    const at = (k: number) => ({ maskSize: `${end * k}px ${end * k}px`, maskPosition: `${x - (end * k) / 2}px ${y - (end * k) / 2}px` });
    root.animate(
      [at(0), { ...at(0.35), offset: 0.35 }, at(1)],
      { duration: 1100, easing: "cubic-bezier(0.65, 0, 0.35, 1)", pseudoElement: "::view-transition-new(root)", fill: "forwards" },
    );
  });
}

/** RF-54: selector de tres iconos (claro, oscuro, sistema). */
export function ThemeToggle({ className }: { className?: string }) {
  const [pref, setPref] = useState<ThemePref | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- la preferencia solo existe en el navegador
    setPref(readPref());
  }, []);

  useEffect(() => {
    if (pref !== "system") return;
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => apply("system");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [pref]);

  const choose = (value: ThemePref, e?: React.MouseEvent) => {
    try {
      localStorage.setItem(THEME_KEY, value);
    } catch {}
    setPref(value);
    inkSwitch(value, e);
  };

  return (
    <div role="radiogroup" aria-label="Tema" className={cn("inline-flex gap-0.5 rounded-lg border p-[3px]", className)}>
      {OPTIONS.map(({ value, label, icon: Icon }) => {
        const active = pref === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={label}
            title={label}
            onClick={(e) => choose(value, e)}
            className={cn(
              "press grid h-7 w-[30px] place-items-center rounded-[5px] text-muted transition-colors duration-150 hover-fine:hover:text-fg",
              active && "bg-line text-fg",
            )}
          >
            <Icon className="size-[15px]" strokeWidth={1.8} />
          </button>
        );
      })}
    </div>
  );
}
