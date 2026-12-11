"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

const MONTHS = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const WD = ["Lu", "Ma", "Mi", "Ju", "Vi", "Sá", "Do"];
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
const dmy = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;

/** Cierra al hacer clic fuera o con Escape (sin cerrar la ventana de atrás). */
function usePop(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && close();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close();
      }
    };
    document.addEventListener("pointerdown", down);
    window.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("pointerdown", down);
      window.removeEventListener("keydown", key, true);
    };
  }, [open, close]);
  return ref;
}

/** Calendario oscuro (Mark, 27/11): mes con flechas, semana desde el lunes y «Hoy». Valor «AAAA-MM-DD». */
export function DatePicker({
  value,
  onChange,
  min,
  max,
  today,
  label = "Fecha",
  className,
  open: openProp,
  onOpenChange,
}: {
  value: string;
  onChange: (v: string) => void;
  min?: string;
  max?: string;
  today: string;
  label?: string;
  className?: string;
  /** Para abrirlo desde otro botón (por ejemplo, el ícono de la fecha). */
  open?: boolean;
  onOpenChange?: (v: boolean) => void;
}) {
  const [openState, setOpenState] = useState(false);
  const open = openProp ?? openState;
  const setOpen = (v: boolean | ((p: boolean) => boolean)) => {
    const next = typeof v === "function" ? v(open) : v;
    setOpenState(next);
    onOpenChange?.(next);
  };
  const [view, setView] = useState(() => ({ y: Number(value.slice(0, 4)), m: Number(value.slice(5, 7)) - 1 }));
  const ref = usePop(open, () => setOpen(false));
  // Al abrirse desde fuera, el calendario muestra el mes de la fecha elegida.
  const [seenOpen, setSeenOpen] = useState(open);
  if (seenOpen !== open) {
    setSeenOpen(open);
    if (open) setView({ y: Number(value.slice(0, 4)), m: Number(value.slice(5, 7)) - 1 });
  }
  const first = new Date(Date.UTC(view.y, view.m, 1));
  const lead = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(view.y, view.m + 1, 0)).getUTCDate();
  const prevDays = new Date(Date.UTC(view.y, view.m, 0)).getUTCDate();
  const cells: { d: number; key: string; out: boolean }[] = [];
  for (let i = lead; i > 0; i--) cells.push({ d: prevDays - i + 1, key: iso(view.m ? view.y : view.y - 1, (view.m + 11) % 12, prevDays - i + 1), out: true });
  for (let d = 1; d <= days; d++) cells.push({ d, key: iso(view.y, view.m, d), out: false });
  while (cells.length % 7) {
    const d = cells.length - lead - days + 1;
    cells.push({ d, key: iso(view.m === 11 ? view.y + 1 : view.y, (view.m + 1) % 12, d), out: true });
  }
  const move = (n: number) => setView((v) => ({ y: v.y + Math.floor((v.m + n) / 12), m: (v.m + n + 12) % 12 }));
  const pick = (k: string) => {
    if ((min && k < min) || (max && k > max)) return;
    onChange(k);
    setOpen(false);
    ref.current?.querySelector<HTMLButtonElement>(".date-picker-trigger")?.focus();
  };

  return (
    <div ref={ref} className={cn("relative inline-block", className)}>
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        onClick={() => (setView({ y: Number(value.slice(0, 4)), m: Number(value.slice(5, 7)) - 1 }), setOpen((v) => !v))}
        className={cn("date-picker-trigger press inline-flex h-11 w-52 items-center justify-between gap-3 rounded-lg border bg-bg/60 px-4 text-[16px] tabular-nums", open && "border-muted")}
      >
        {dmy(value)}
        <CalendarDays className="size-5 text-muted" strokeWidth={1.6} />
      </button>
      {open && (
        <div role="dialog" aria-label={label} className="date-picker-panel pop-in absolute top-[calc(100%+8px)] left-0 z-30 w-[300px] origin-top-left rounded-xl border bg-surface p-3 shadow-[0_20px_50px_rgba(0,0,0,0.55)]">
          <div className="mb-2 flex items-center justify-between">
            <button type="button" aria-label="Mes anterior" onClick={() => move(-1)} className="press grid size-8 place-items-center rounded-md text-muted hover-fine:hover:bg-line hover-fine:hover:text-fg">
              <ChevronLeft className="size-4" />
            </button>
            <span className="text-[15px] font-semibold">
              {MONTHS[view.m]} de {view.y}
            </span>
            <button type="button" aria-label="Mes siguiente" disabled={!!max && iso(view.y, view.m, 1).slice(0, 7) >= max.slice(0, 7)} onClick={() => move(1)} className="press grid size-8 place-items-center rounded-md text-muted hover-fine:hover:bg-line hover-fine:hover:text-fg disabled:cursor-not-allowed disabled:opacity-30">
              <ChevronRight className="size-4" />
            </button>
          </div>
          <div className="grid grid-cols-7 text-center">
            {WD.map((w) => (
              <span key={w} className="pb-1.5 text-[12.5px] text-muted">
                {w}
              </span>
            ))}
            {cells.map((c) => {
              const sel = c.key === value;
              const off = (!!min && c.key < min) || (!!max && c.key > max);
              return (
                <button
                  key={c.key}
                  type="button"
                  disabled={off}
                  aria-label={dmy(c.key)}
                  aria-pressed={sel}
                  aria-current={c.key === today ? "date" : undefined}
                  onClick={() => pick(c.key)}
                  className={cn(
                    "m-0.5 grid h-9 place-items-center rounded-md text-[14px] tabular-nums transition-colors",
                    sel ? "bg-warning font-semibold text-bg" : c.out || off ? "text-faint" : "text-fg hover-fine:hover:bg-line",
                    c.key === today && !sel && "ring-1 ring-border-strong",
                    off && "cursor-not-allowed opacity-50",
                  )}
                >
                  {c.d}
                </button>
              );
            })}
          </div>
          <div className="mt-2 flex items-center gap-2 border-t border-line pt-3">
            <span className="inline-flex h-9 flex-1 items-center gap-2 rounded-md border bg-bg/60 px-3 text-[14px] tabular-nums">
              <CalendarDays className="size-4 text-muted" strokeWidth={1.6} /> {dmy(value)}
            </span>
            <button type="button" disabled={(!!min && today < min) || (!!max && today > max)} onClick={() => pick(today)} className="press h-9 rounded-md border px-3 text-[14px] hover-fine:hover:border-border-strong disabled:opacity-40">
              Hoy
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Desplegable oscuro con la misma estética que el calendario. */
export function Dropdown({ value, onChange, options, placeholder, label, icon, className, escapeClipping = false }: { value: string; onChange: (v: string) => void; options: { value: string; label: string; hint?: string }[]; placeholder: string; label: string; icon?: ReactNode; className?: string; escapeClipping?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = usePop(open, () => setOpen(false));
  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!open || !escapeClipping || !panel.current || !ref.current) return;
    const menu = panel.current;
    const trigger = ref.current.querySelector("button")!.getBoundingClientRect();
    Object.assign(menu.style, { inset: "auto", minWidth: "0", width: "max-content", maxWidth: "min(320px, calc(100vw - 24px))" });
    menu.showPopover();
    const width = Math.min(Math.max(menu.scrollWidth, trigger.width), window.innerWidth - 24);
    const below = window.innerHeight - trigger.bottom - 16;
    const above = trigger.top - 16;
    const upwards = below < Math.min(menu.scrollHeight, 256) && above > below;
    Object.assign(menu.style, {
      width: `${width}px`,
      minWidth: '0',
      right: 'auto',
      maxHeight: `${Math.max(0, Math.min(256, upwards ? above : below))}px`,
      left: `${Math.max(12, Math.min(trigger.left, window.innerWidth - width - 12))}px`,
      top: upwards ? 'auto' : `${trigger.bottom + 8}px`,
      bottom: upwards ? `${window.innerHeight - trigger.top + 8}px` : 'auto',
    });
    const close = (event: Event) => {
      if (event.type === 'scroll' && menu.contains(event.target as Node)) return;
      setOpen(false);
    };
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      menu.hidePopover();
    };
  }, [open, escapeClipping, ref]);
  const cur = options.find((o) => o.value === value);
  return (
    <div ref={ref} className={cn("single-dropdown relative", className)}>
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={cn("press flex h-11 w-full items-center gap-3 rounded-lg border bg-bg/60 px-4 text-left text-[15px]", open && "border-muted")}
      >
        {icon && <span className="text-muted [&>svg]:size-5">{icon}</span>}
        <span className={cn("min-w-0 flex-1 truncate", !cur && "text-muted")}>{cur?.label ?? placeholder}</span>
        <ChevronDown className={cn("size-5 text-muted transition-transform duration-200", open && "rotate-180")} />
      </button>
      {open && (
        <div ref={panel} popover={escapeClipping ? "manual" : undefined} style={escapeClipping ? { position: "fixed", margin: 0, color: "inherit" } : undefined} role="listbox" aria-label={label} className="pop-in absolute top-[calc(100%+8px)] right-0 left-0 z-30 max-h-64 origin-top overflow-y-auto rounded-xl border bg-surface p-1.5 shadow-[0_20px_50px_rgba(0,0,0,0.55)]">
          {options.length === 0 && <p className="px-3 py-2.5 text-[14px] text-faint">No hay opciones.</p>}
          {options.map((o) => {
            const on = o.value === value;
            return (
              <button
                key={o.value}
                type="button"
                role="option"
                aria-selected={on}
                onClick={() => (onChange(o.value), setOpen(false))}
                className={cn("flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-[15px] transition-colors", on ? "bg-warning/10 text-fg" : "hover-fine:hover:bg-line")}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{o.label}</span>
                  {o.hint && <span className="block truncate text-[13px] text-muted">{o.hint}</span>}
                </span>
                {on && <Check className="size-4 text-warning" strokeWidth={2.6} />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Desplegable con varias opciones marcadas a la vez (filtros, Mark 28/11). Queda abierto mientras eliges. */
export function MultiDropdown({ values, onChange, options, label, className }: { values: string[]; onChange: (v: string[]) => void; options: { value: string; label: string }[]; label: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const ref = usePop(open, () => setOpen(false));
  const toggle = (v: string) => onChange(values.includes(v) ? values.filter((x) => x !== v) : [...values, v]);
  const one = values.length === 1 ? options.find((o) => o.value === values[0])?.label : null;
  return (
    <div ref={ref} className={cn("multi-dropdown relative", className)}>
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={cn("press flex h-11 w-full items-center gap-2 rounded-lg border bg-surface px-3.5 text-left text-[15px]", (open || values.length > 0) && "border-muted")}
      >
        <span className={cn("min-w-0 flex-1 truncate", !values.length && "text-muted")}>{values.length === 0 ? label : (one ?? label)}</span>
        {values.length > 1 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-warning px-1 text-[12px] font-semibold text-bg">{values.length}</span>}
        <ChevronDown className={cn("size-5 shrink-0 text-muted transition-transform duration-200", open && "rotate-180")} />
      </button>
      {open && (
        <div role="listbox" aria-multiselectable aria-label={label} className="pop-in absolute top-[calc(100%+8px)] left-0 z-30 max-h-72 min-w-full origin-top overflow-y-auto rounded-xl border bg-surface p-1.5 shadow-[0_20px_50px_rgba(0,0,0,0.55)]">
          {options.map((o) => {
            const on = values.includes(o.value);
            return (
              <button key={o.value} type="button" role="option" aria-selected={on} onClick={() => toggle(o.value)} className={cn("flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-[14.5px] whitespace-nowrap transition-colors", on ? "bg-warning/10" : "hover-fine:hover:bg-line")}>
                <span className={cn("grid size-[18px] shrink-0 place-items-center rounded border", on ? "border-warning bg-warning text-bg" : "border-border-strong")}>{on && <Check className="size-3.5" strokeWidth={3} />}</span>
                {o.label}
              </button>
            );
          })}
          {values.length > 0 && (
            <button type="button" onClick={() => onChange([])} className="mt-1 w-full rounded-lg border-t border-line px-3 py-2 text-left text-[13.5px] text-muted hover-fine:hover:text-fg">
              Quitar selección
            </button>
          )}
        </div>
      )}
    </div>
  );
}
