"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Plus, Search, Sparkles } from "lucide-react";
import type { TarifaItem } from "@/lib/queries/catalog";
import { lineAmount, normalizeText } from "@/lib/domain";
import { cn, formatMoney } from "@/lib/utils";
import { Kbd } from "@/components/jobs/bits";

/**
 * Agregar ítem (RF-59): buscador por código o nombre con el precio ya calculado
 * con el ciclo. Avisa si ya está en el trabajo. ↑↓ para elegir, Enter agrega 1.
 * Personalizado al inicio y al final de la lista (Mark, 28/11).
 */
export function ItemPicker({
  tarifario,
  factor,
  cycle,
  inJob,
  onPick,
}: {
  tarifario: TarifaItem[];
  factor: number;
  cycle: number | null;
  inJob: Map<string, number>;
  onPick: (item: TarifaItem) => void;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  // Con Personalizado arriba, el resaltado arranca en el primer ítem del tarifario (Enter agrega ese).
  // Al buscar, Personalizado va solo al final: lo que coincide queda primero (29/12).
  const hasCustom = tarifario.some((t) => t.isCustom);
  const firstFor = (text: string) => (hasCustom && !text.trim() ? 1 : 0);
  const first = firstFor(q);
  const [hi, setHi] = useState(first);
  // La lista se abre hacia arriba si abajo no entra (por ejemplo, al final de la ventana).
  const [up, setUp] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const custom = tarifario.find((t) => t.isCustom);
  const results = useMemo(() => {
    const term = normalizeText(q);
    const base = tarifario.filter((t) => !t.isCustom);
    if (!term) return base.slice(0, 60);
    // Primero lo que coincide en código o nombre; después, por la categoría.
    const score = (t: TarifaItem) => {
      const code = normalizeText(t.code);
      const name = normalizeText(t.name);
      if (code.startsWith(term)) return 0;
      if (name.startsWith(term)) return 1;
      if (name.includes(term)) return 2;
      if (normalizeText(t.categoryName).includes(term) || normalizeText(t.includes ?? "").includes(term)) return 3;
      return 9;
    };
    return base
      .map((t) => ({ t, s: score(t) }))
      .filter((x) => x.s < 9)
      .sort((a, b) => a.s - b.s)
      .map((x) => x.t)
      .slice(0, 40);
  }, [q, tarifario]);
  // Personalizado arriba y abajo de la lista, para tenerlo a mano sin bajar (Mark, 28/11; RF-68 lo pedía solo al final).
  const all = custom ? (q.trim() ? [...results, custom] : [custom, ...results, custom]) : results;

  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const rect = box.current?.getBoundingClientRect();
    if (rect) {
      const below = window.innerHeight - rect.bottom;
      setUp(below < 340 && rect.top > below);
    }
  }, [open]);

  // Clic fuera del tarifario: se cierra (Mark, 27/11).
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    // Esc cierra solo la lista, no la ventana de atrás: se atrapa antes que el diálogo (window, captura).
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    };
    document.addEventListener("pointerdown", down);
    window.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("pointerdown", down);
      window.removeEventListener("keydown", key, true);
    };
  }, [open]);

  useEffect(() => {
    listRef.current?.querySelector(`[data-i="${hi}"]`)?.scrollIntoView({ block: "nearest" });
  }, [hi]);

  // Cada selección cierra y limpia el buscador para mostrar el ítem agregado.
  const pick = (t: TarifaItem) => {
    onPick(t);
    setQ("");
    setHi(firstFor(""));
    setOpen(false);
    requestAnimationFrame(() => addButton.current?.focus());
  };

  // Cerrado: botón «Agregar ítem» y buscador del tarifario lado a lado (Mark, 27/11). Escribir abre la lista.
  if (!open)
    return (
      <div className="flex items-center gap-3">
        <button
          ref={addButton}
          type="button"
          onClick={() => setOpen(true)}
          className="press inline-flex h-11 shrink-0 items-center gap-2 rounded-lg border bg-line/60 px-4 text-[15px] font-medium hover-fine:hover:border-border-strong"
        >
          <Plus className="size-4" /> Agregar ítem
        </button>
        <span className="h-7 w-px bg-border" />
        <label className="flex h-11 min-w-0 flex-1 items-center gap-3 rounded-lg border bg-bg/60 px-4 focus-within:border-muted">
          <Search className="size-[18px] text-muted" />
          <input
            value={q}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              setQ(e.target.value);
              setHi(firstFor(e.target.value));
              setOpen(true);
            }}
            placeholder="Buscar en el tarifario…"
            aria-label="Buscar en el tarifario"
            className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted"
          />
          <button type="button" aria-label="Ver el tarifario" onClick={() => setOpen(true)} className="text-muted hover-fine:hover:text-fg">
            <ChevronDown className="size-5" />
          </button>
        </label>
      </div>
    );

  return (
    <div ref={box} className="item-picker relative" data-esc-local>
      <label className="flex h-11 items-center gap-3 rounded-lg border bg-bg/60 px-4 focus-within:border-info">
        <Search className="size-[18px] text-muted" />
        <input
          ref={input}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setHi(firstFor(e.target.value));
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setHi((h) => Math.min(all.length - 1, h + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setHi((h) => Math.max(0, h - 1));
            } else if (e.key === "Enter") {
              e.preventDefault();
              if (all[hi]) pick(all[hi]);
            } else if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              setOpen(false);
            }
          }}
          placeholder="Buscar en el tarifario… (plan, PL-06, render)"
          aria-label="Buscar en el tarifario"
          className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-faint"
        />
        <button type="button" aria-label="Cerrar tarifario" onClick={() => setOpen(false)} className="text-muted">
          <ChevronDown className="size-5 rotate-180" />
        </button>
      </label>
      <div className={cn("tarifario-panel pop-in absolute right-0 left-0", up ? "bottom-[calc(100%+6px)]" : "top-[calc(100%+6px)]", "z-30 overflow-hidden rounded-xl border bg-surface shadow-[0_16px_40px_rgba(0,0,0,0.3)]")}>
      <p className="px-3 pt-2 pb-1 font-mono text-[11px] text-faint">
        {q ? `«${q}» · ${results.length} ítems` : "Tarifario"}
      </p>
      <div ref={listRef} role="listbox" aria-label="Ítems del tarifario" className="tarifario-options scroll-thin max-h-64 overflow-y-auto pb-1">
        {all.map((t, i) => {
          const n = inJob.get(t.id) ?? 0;
          const active = i === hi;
          if (t.isCustom)
            return (
              <button
                key={`${t.id}-${i}`}
                type="button"
                data-i={i}
                role="option"
                aria-selected={active}
                onMouseEnter={() => setHi(i)}
                onClick={() => pick(t)}
                className={cn("mx-2 my-1 flex w-[calc(100%-16px)] items-center gap-3 rounded-md border border-dashed px-3 py-2 text-left", active ? "border-muted bg-hover" : "border-border-strong")}
              >
                <span className="font-mono text-[11px] text-muted">OT-01</span>
                <Sparkles className="size-3.5 text-muted" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px]">
                    Personalizado <span className="text-faint">· no está en el tarifario</span>
                  </span>
                  <span className="block truncate text-[11.5px] text-faint">Describes qué pide y escribes el precio acordado con el admin</span>
                </span>
                <span className="font-mono text-[11px] text-faint">precio a mano</span>
              </button>
            );
          return (
            <button
              key={t.id}
              type="button"
              data-i={i}
              role="option"
              aria-selected={active}
              onMouseEnter={() => setHi(i)}
              onClick={() => pick(t)}
              className={cn("flex w-full items-center gap-3 px-3.5 py-2.5 text-left", active && "bg-hover")}
            >
              <span className="w-[60px] shrink-0 font-mono text-[12.5px] text-muted">{t.code}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm">{t.name}</span>
                <span className="block truncate text-xs text-muted">
                  {t.pricingMode === "ciclo" ? "Por ciclo" : "Precio fijo"} · {t.unit}
                  {n > 0 && ` · ya está ×${n}`}
                </span>
              </span>
              <span className="shrink-0 text-right text-xs text-muted tabular-nums">
                {formatMoney(lineAmount({ basePrice: t.basePrice, quantity: 1, pricingMode: t.pricingMode }, factor))}
              </span>
            </button>
          );
        })}
      </div>
      <p className="flex items-center gap-3 border-t px-3 py-1.5 font-mono text-[10.5px] text-faint">
        <span>↑↓ elegir</span>
        <span>
          <Kbd>enter</Kbd> agrega 1
        </span>
        <span className="ml-auto">{cycle ? `precio ya con el ciclo ${cycle}` : "elige el ciclo para ver el precio con su factor"}</span>
      </p>
      </div>
    </div>
  );
}
