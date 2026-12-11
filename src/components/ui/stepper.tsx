"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Casilla con flechas: se escribe o se sube y baja de `step` en `step`
 * (todo de 1 en 1, pedido de Mark 27/11). Teclado: ↑ ↓.
 */
export function Stepper({
  value,
  onChange,
  step = 1,
  min = 0,
  max = 999_999,
  prefix,
  suffix,
  decimals = 0,
  className,
  label,
  size = "md",
}: {
  value: number;
  onChange: (v: number) => void;
  step?: number;
  min?: number;
  max?: number;
  prefix?: string;
  suffix?: string;
  decimals?: number;
  className?: string;
  label: string;
  size?: "sm" | "md";
}) {
  const clamp = (n: number) => Math.min(max, Math.max(min, Math.round(n * 100) / 100));
  // Mientras se escribe se respeta el texto tal cual (borrar, escribir 35.5…); el formato se aplica al salir.
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? (Number.isFinite(value) ? (decimals ? value.toFixed(decimals) : String(value)) : "");
  return (
    <div className={cn("flex items-center rounded-md border bg-surface focus-within:border-muted", size === "sm" ? "h-8" : "h-10", className)}>
      {prefix && <span className="pl-2.5 font-mono text-xs whitespace-nowrap text-faint">{prefix}</span>}
      <input
        aria-label={label}
        inputMode="decimal"
        value={shown}
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          const raw = e.target.value.replace(",", ".").replace(/[^\d.]/g, "");
          setDraft(raw);
          const n = Number(raw);
          if (raw !== "" && Number.isFinite(n)) onChange(Math.min(max, Math.round(n * 100) / 100));
        }}
        onBlur={() => {
          if (draft === null) return;
          const n = Number(draft);
          onChange(draft === "" || !Number.isFinite(n) ? min : clamp(n));
          setDraft(null);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "ArrowUp" || e.key === "ArrowDown") setDraft(null);
          if (e.key === "ArrowUp") {
            e.preventDefault();
            onChange(clamp(value + step));
          } else if (e.key === "ArrowDown") {
            e.preventDefault();
            onChange(clamp(value - step));
          }
        }}
        className="w-full min-w-0 bg-transparent px-2 text-right font-mono text-sm outline-none"
      />
      {suffix && <span className="pr-1 font-mono text-xs text-faint">{suffix}</span>}
      <div className="flex h-full flex-col border-l">
        <button type="button" aria-label="Subir" tabIndex={-1} onClick={() => onChange(clamp(value + step))} className="grid flex-1 place-items-center px-1.5 text-muted hover-fine:hover:text-fg">
          <ChevronUp className="size-3" />
        </button>
        <button type="button" aria-label="Bajar" tabIndex={-1} onClick={() => onChange(clamp(value - step))} className="grid flex-1 place-items-center border-t px-1.5 text-muted hover-fine:hover:text-fg">
          <ChevronDown className="size-3" />
        </button>
      </div>
    </div>
  );
}
