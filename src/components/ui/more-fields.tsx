"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown, SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Desplegable de datos opcionales (Mark, 28/11, opción A): fila con borde sólido, ícono a la izquierda
 * y flecha a la derecha. Cerrado muestra lo ya escrito, para que lo opcional no haga ruido.
 */
export function MoreFields({
  label,
  hint,
  summary,
  icon,
  children,
  defaultOpen = false,
}: {
  label: string;
  /** Qué hay adentro, en gris al lado del título («curso, profesor, sección»). */
  hint?: string;
  summary?: string;
  icon?: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return <Fold open={open} onToggle={() => setOpen((v) => !v)} label={label} hint={summary || hint} highlight={!!summary} icon={icon ?? <SlidersHorizontal />}>{children}</Fold>;
}

/** La fila plegable en sí, para usarla también con estado propio (pedidos anteriores). */
export function Fold({
  open,
  onToggle,
  label,
  hint,
  highlight,
  icon,
  locked,
  children,
}: {
  open: boolean;
  onToggle: () => void;
  label: ReactNode;
  hint?: ReactNode;
  highlight?: boolean;
  icon: ReactNode;
  /** Abierto y sin poder cerrarse (por ejemplo, ya vinculado). */
  locked?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={cn("overflow-hidden rounded-xl border bg-bg/30 transition-colors", open && "border-border-strong")}>
      <button type="button" aria-expanded={open} disabled={locked} onClick={onToggle} className="press flex w-full items-center gap-3 px-3.5 py-2.5 text-left disabled:cursor-default">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg border bg-surface text-fg-2 [&>svg]:size-4">{icon}</span>
        <span className="min-w-0 flex-1 truncate text-[14.5px]">
          {label}
          {hint && <span className={cn("ml-1.5", highlight ? "text-fg-2" : "text-muted")}>· {hint}</span>}
        </span>
        {!locked && <ChevronDown className={cn("size-4 shrink-0 text-muted transition-transform duration-200", open && "rotate-180")} />}
      </button>
      <div className={cn("grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none", open ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
        <div className="min-h-0 overflow-hidden">
          <div className="border-t border-line px-3.5 pt-3 pb-3.5" inert={!open}>
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
