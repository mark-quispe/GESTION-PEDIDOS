"use client";

import { useEffect, useLayoutEffect, useState, type KeyboardEvent } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { THEME_KEY, type ThemePref } from "@/lib/theme";
import { cn } from "@/lib/utils";
import "./theme-ink.css";

const OPTIONS: { value: ThemePref; label: string; sceneLabel: string; icon: typeof Sun }[] = [
  { value: "light", label: "Claro", sceneLabel: "Día", icon: Sun },
  { value: "dark", label: "Oscuro", sceneLabel: "Noche", icon: Moon },
  { value: "system", label: "Sistema", sceneLabel: "Sistema", icon: Monitor },
];

const SCENE_OPTIONS = OPTIONS.filter(option => option.value !== "system");

function readPref(architecture: boolean): ThemePref {
  try {
    const v = localStorage.getItem(THEME_KEY);
    if (architecture) return v === "dark" ? "dark" : "light";
    return v === "light" || v === "system" ? v : "dark";
  } catch {
    return architecture ? "light" : "dark";
  }
}

function resolveTheme(pref: ThemePref) {
  if (pref !== "system") return pref;
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function apply(pref: ThemePref, animate = false) {
  const root = document.documentElement;
  const theme = resolveTheme(pref);
  if (root.dataset.theme === theme) return;
  if (animate) {
    root.dataset.theme = theme;
    return;
  }
  // Cambio instantáneo: se desactivan las transiciones durante un fotograma.
  root.classList.add("theme-switching");
  root.dataset.theme = theme;
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove("theme-switching")));
}

/**
 * El tema nuevo se derrama como una mancha de tinta desde el botón (Mark, 29/11).
 * Usa View Transitions; sin soporte o con «reducir movimiento», cambia al instante.
 */
function inkSwitch(pref: ThemePref, e?: React.MouseEvent) {
  const root = document.documentElement;
  const theme = resolveTheme(pref);
  const same = root.dataset.theme === theme;
  const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } };
  if (same || !doc.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return apply(pref);
  const r = (e?.currentTarget as HTMLElement | undefined)?.getBoundingClientRect();
  const x = r ? r.left + r.width / 2 : 40;
  const y = r ? r.top + r.height / 2 : innerHeight - 40;
  // La mancha es un círculo irregular: se agranda hasta cubrir la esquina más lejana con margen.
  const far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const end = far * 2.9;
  const t = doc.startViewTransition(() => {
    root.dataset.theme = theme;
  });
  t.ready.then(() => {
    const at = (k: number) => ({ maskSize: `${end * k}px ${end * k}px`, maskPosition: `${x - (end * k) / 2}px ${y - (end * k) / 2}px` });
    root.animate(
      [at(0), { ...at(0.35), offset: 0.35 }, at(1)],
      { duration: 1100, easing: "cubic-bezier(0.65, 0, 0.35, 1)", pseudoElement: "::view-transition-new(root)", fill: "forwards" },
    );
  }).catch(() => { /* Otra transición puede interrumpir la captura. */ });
}

function navigateOptions(event: KeyboardEvent<HTMLButtonElement>, index: number, count: number) {
  let next: number;
  switch (event.key) {
    case "ArrowRight":
    case "ArrowDown": next = (index + 1) % count; break;
    case "ArrowLeft":
    case "ArrowUp": next = (index + count - 1) % count; break;
    case "Home": next = 0; break;
    case "End": next = count - 1; break;
    default: return;
  }
  event.preventDefault();
  const button = event.currentTarget.parentElement?.querySelectorAll("button")[next];
  button?.focus();
  button?.click();
}

/** RF-54: selector de tres iconos (claro, oscuro, sistema). */
export function ThemeToggle({ className, mobile = false, transitionStyle = "ink" }: { mobile?: boolean; className?: string; transitionStyle?: "ink" | "architecture" }) {
  const [pref, setPref] = useState<ThemePref | null>(null);

  const architecture = transitionStyle === "architecture";
  const options = architecture || mobile ? SCENE_OPTIONS : OPTIONS;

  useLayoutEffect(() => {
    const sync = () => {
      const saved = readPref(architecture);
      setPref(mobile ? resolveTheme(saved) : saved);
      apply(saved);
    };
    sync();
    const onStorage = (event: StorageEvent) => {
      if (event.key === THEME_KEY || event.key === null) {
        const saved = readPref(architecture);
        setPref(mobile ? resolveTheme(saved) : saved);
        apply(saved, architecture);
      }
    };
    const onLocalChange = () => {
      const saved = readPref(architecture);
      setPref(mobile ? resolveTheme(saved) : saved);
    };
    window.addEventListener("theme-preference", onLocalChange);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("theme-preference", onLocalChange);
      window.removeEventListener("storage", onStorage);
    };
  }, [architecture, mobile]);

  useEffect(() => {
    if (pref !== "system") return;
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => apply("system", architecture);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [pref, architecture]);

  const choose = (value: ThemePref, e?: React.MouseEvent) => {
    try {
      localStorage.setItem(THEME_KEY, value);
      window.dispatchEvent(new Event("theme-preference"));
    } catch {}
    setPref(value);
    if (architecture) apply(value, true);
    else inkSwitch(value, e);
  };

  return (
    <div role="radiogroup" aria-label={architecture ? "Iluminación de la escena" : "Tema"} className={cn(architecture ? "entry-theme-toggle" : "inline-flex gap-0.5 rounded-lg border p-[3px]", className)}>
      {options.map(({ value, label, sceneLabel, icon: Icon }, index) => {
        const active = pref === value;
        const name = architecture || mobile ? sceneLabel : label;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={name}
            title={name}
            data-value={value}
            tabIndex={active || (!pref && value === (architecture ? "light" : "dark")) ? 0 : -1}
            onKeyDown={(e) => navigateOptions(e, index, options.length)}
            onClick={(e) => choose(value, e)}
            className={architecture ? "entry-theme-option" : cn(
              "press grid h-7 w-[30px] place-items-center rounded-[5px] text-muted transition-colors duration-150 hover-fine:hover:text-fg",
              active && "bg-line text-fg",
            )}
          >
            <Icon size={15} strokeWidth={1.8} aria-hidden="true" />
            {architecture && <span className="entry-theme-label">{name}</span>}
            {mobile && <span>{name}</span>}
          </button>
        );
      })}
    </div>
  );
}
