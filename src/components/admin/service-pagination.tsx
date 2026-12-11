"use client";

import { motion, useReducedMotion } from "motion/react";
import { ChevronLeft, ChevronRight } from "lucide-react";

type PageItem = number | "gap-l" | "gap-r";
const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from + 1) }, (_, index) => from + index);

function paginate(page: number, count: number): PageItem[] {
  if (count <= 7) return range(1, count);
  if (page < 4) return [...range(1, 5), "gap-r", count];
  if (page > count - 3) return [1, "gap-l", ...range(count - 4, count)];
  return [1, "gap-l", ...range(page - 1, page + 1), "gap-r", count];
}

export function ServicePagination({ count, page, onPageChange }: { count: number; page: number; onPageChange: (page: number) => void }) {
  const reduced = useReducedMotion();
  const current = Math.min(Math.max(1, page), Math.max(1, count));
  const items = paginate(current, Math.max(1, count));
  const slot = Math.max(32, 18 + String(Math.max(1, count)).length * 8);
  const buttonClass = "flex h-8 items-center justify-center rounded-[9px] text-[12.5px] tabular-nums outline-none transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fg";
  return <nav aria-label="Páginas de servicios" className="max-w-full overflow-x-auto">
    <div className="flex w-max items-center gap-1">
      <button type="button" aria-label="Página anterior" aria-disabled={current === 1} className={buttonClass + " w-8 text-muted aria-disabled:opacity-35"} onClick={() => { if (current > 1) onPageChange(current - 1); }}><ChevronLeft className="size-3" /></button>
      <div className="relative">
        <motion.span aria-hidden="true" initial={false} animate={{ x: items.indexOf(current) * (slot + 4) }} transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 520, damping: 34, mass: .45 }} style={{ width: slot }} className="pointer-events-none absolute inset-y-0 left-0 rounded-[9px] bg-fg/10" />
        <ol className="relative flex gap-1">
          {items.map((item) => <li key={item} style={{ width: slot }}>
            {typeof item === "number" ? <button type="button" aria-label={`Página ${item}`} aria-current={item === current ? "page" : undefined} onClick={() => { if (item !== current) onPageChange(item); }} className={buttonClass + " w-full " + (item === current ? "font-medium text-fg" : "text-muted hover:text-fg")}>
              <motion.span initial={reduced ? false : { opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} transition={reduced ? { duration: 0 } : { duration: .18, ease: [.23, 1, .32, 1] }}>{item}</motion.span>
            </button> : <span aria-hidden="true" className="flex h-8 items-center justify-center text-faint">…</span>}
          </li>)}
        </ol>
      </div>
      <button type="button" aria-label="Página siguiente" aria-disabled={current >= count} className={buttonClass + " w-8 text-muted aria-disabled:opacity-35"} onClick={() => { if (current < count) onPageChange(current + 1); }}><ChevronRight className="size-3" /></button>
    </div>
    <span className="sr-only" role="status">Página {current} de {Math.max(1, count)}</span>
  </nav>;
}
