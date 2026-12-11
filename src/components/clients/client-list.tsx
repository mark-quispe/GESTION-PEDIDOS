"use client";

import { useEntryStagger } from "@/lib/use-entry-stagger";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useId, useRef, useMemo, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ChevronRight, Plus, Search, X } from "lucide-react";
import type { ClientRow } from "@/lib/queries/clients";
import { formatPhone, initials, normalizeText } from "@/lib/domain";
import { dayMonth } from "@/lib/dates";
import { cn, formatMoney } from "@/lib/utils";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/ui-sdk-segmented-control";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/jobs/bits";
import { useSearchKey } from "@/components/jobs/job-list";
import { ClientFormDialog } from "@/components/clients/client-dialogs";

type Tab = "todos" | "pendiente" | "curso";

/** Lista de clientes (RF-06): buscar por nombre o número, con lo que deben. */
export function ClientList({ rows }: { rows: ClientRow[] }) {
  const entryRef = useRef<HTMLElement>(null);
  useEntryStagger(entryRef, ".client-list-item");
  const pathname = usePathname();
  const [q, setQ] = useState("");
  const [tab, setTab] = useState<Tab>("todos");
  const [creating, setCreating] = useState(false);
  const search = useSearchKey();
  const tabsId = useId();
  const reduceMotion = useReducedMotion();
  const activeId = pathname.split("/")[2];
  const onDetail = !!activeId;

  const visible = useMemo(() => {
    const term = normalizeText(q);
    const digits = q.replace(/\D/g, "");
    return rows.filter((r) => {
      if (tab === "pendiente" && r.pending <= 0) return false;
      if (tab === "curso" && r.open === 0) return false;
      if (!term) return true;
      return normalizeText(r.name).includes(term) || (digits.length >= 3 && r.whatsapp.includes(digits));
    });
  }, [rows, q, tab]);

  const groups = useMemo(() => {
    const m = new Map<string, ClientRow[]>();
    for (const r of visible) {
      const k = normalizeText(r.name).charAt(0).toUpperCase() || "#";
      m.set(k, [...(m.get(k) ?? []), r]);
    }
    return [...m.entries()];
  }, [visible]);

  return (
    <section ref={entryRef} aria-label="Lista de clientes" className={cn("clients-directory flex min-h-0 w-full shrink-0 flex-col overflow-hidden rounded-2xl border bg-surface md:sticky md:top-5 md:h-[calc(100dvh-40px)]", onDetail && "hidden md:flex")}>
      <header className="flex flex-col gap-3.5 border-b px-4 pt-4 pb-4 md:px-5 md:pt-6">
        <div className="flex items-end justify-between">
          <div>
            <p className="font-mono text-[11px] text-muted">03 · Clientes</p>
            <h1 className="mt-1.5 text-[28px] font-semibold tracking-[-0.02em]">Clientes</h1>
            <p className="mt-1 text-xs text-muted">{rows.length} {rows.length === 1 ? "cliente registrado" : "clientes registrados"}</p>
          </div>
          <Button variant="fog" size="md" className="fog-button h-10 px-4 text-[15px]" onClick={() => setCreating(true)}>
            <Plus /> Nuevo
          </Button>
        </div>
        <label className="client-search flex h-11 items-center gap-2.5 rounded-xl border bg-bg/60 px-3.5 text-muted focus-within:border-info">
          <Search className="size-[18px] shrink-0" strokeWidth={1.8} />
          <input ref={search} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre o WhatsApp…" aria-label="Buscar clientes" className="min-w-0 flex-1 bg-transparent text-[15px] text-fg outline-none placeholder:text-muted" />
          {q ? <button type="button" aria-label="Limpiar búsqueda de clientes" onClick={() => { setQ(""); search.current?.focus(); }} className="grid size-6 place-items-center rounded-md text-muted"><X className="size-3.5" /></button> : <Kbd className="hidden md:inline-flex">/</Kbd>}
        </label>
        <SegmentedControl<Tab>
          aria-label="Qué clientes ver"
          value={tab}
          onValueChange={(next) => { if (next) setTab(next); }}
          className="client-tabs w-full"
        >
          {([
            ["todos", "Todos", rows.length],
            ["pendiente", "Con pendiente", rows.filter((r) => r.pending > 0).length],
            ["curso", "En curso", rows.filter((r) => r.open > 0).length],
          ] as const).map(([key, label, count]) => (
            <SegmentedControlItem key={key} value={key} id={`${tabsId}-${key}`} aria-controls={`${tabsId}-list`}>
              {label}
              <span className={cn("tabular-nums", key === "pendiente" && count > 0 ? "text-warning" : tab === key ? "text-fg" : "text-muted")}>{count}</span>
            </SegmentedControlItem>
          ))}
        </SegmentedControl>      </header>
      <motion.div key={tab} id={`${tabsId}-list`} role="region" aria-labelledby={`${tabsId}-${tab}`} initial={reduceMotion ? false : { opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reduceMotion ? 0 : 0.3 }} className="client-directory-rows client-row-list scroll-thin min-h-0 flex-1 overflow-y-auto pb-24 md:pb-4">
        {groups.length === 0 && <p className="px-5 py-10 text-center text-sm text-faint">{q ? `Nadie coincide con «${q}».` : "Todavía no hay clientes."}</p>}
        {groups.map(([letter, list]) => (
          <div key={letter}>
            <p className="px-5 pt-4 pb-1.5 font-mono text-[12px] text-muted">{letter}</p>
            {list.map((r) => (
              <Link
                key={r.id}
                href={`/clientes/${r.id}`}
                aria-current={r.id === activeId ? "page" : undefined}
                className={cn("client-list-item mx-2.5 grid grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-3 rounded-xl border border-transparent px-3 py-3", r.id === activeId && "border-info-line bg-info-soft")}
              >
                <span className="client-avatar grid size-10 place-items-center rounded-xl text-[12px] font-semibold">{initials(r.name)}</span>
                <span className="min-w-0">
                  <span className="block truncate text-[15px] font-medium">{r.name}</span>
                  <span className="mt-0.5 block truncate text-[13px] text-muted">
                    {r.university ? `${r.university} · ` : ""}
                    <span className="font-mono">{formatPhone(r.whatsapp)}</span>
                  </span>
                </span>
                <span className="text-right">
                  {r.pending > 0 ? <span className="block font-mono text-[13.5px] text-warning">{formatMoney(r.pending)}</span> : <span className="block font-mono text-[13.5px]">{r.jobs} trab.</span>}
                  <span className="mt-1 flex items-center justify-end gap-1 text-[11px] text-muted">{r.open > 0 ? `${r.open} en curso` : r.lastOrder ? dayMonth(r.lastOrder) : "Sin pedidos"}<ChevronRight className="size-3" /></span>
                </span>
              </Link>
            ))}
          </div>
        ))}
      </motion.div>
      <ClientFormDialog open={creating} onOpenChange={setCreating} />
    </section>
  );
}
