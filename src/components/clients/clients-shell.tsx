"use client";

import "../jobs/payment-skin.css";
import "./clients-skin.css";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { ArrowUpRight, Clock3, Layers, Users } from "lucide-react";
import type { ClientRow } from "@/lib/queries/clients";
import { initials } from "@/lib/domain";
import { dayMonth } from "@/lib/dates";
import { cn } from "@/lib/utils";

export function ClientsShell({ rows, children }: { rows: ClientRow[]; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let active: Element[] = [];
    let candidate: Element[] = [];
    const schedule = (target: EventTarget | null) => {
      const next: Element[] = [];
      let element = target instanceof Element ? target : null;
      while (element && element !== root && root.contains(element)) {
        if (element.matches(".client-card, .client-list-item, .client-kpi, .client-observation, .client-job-row, .client-filter")) next.push(element);
        element = element.parentElement;
      }
      if (next.length === candidate.length && next.every((item, i) => item === candidate[i])) return;
      candidate = next;
      clearTimeout(timer);
      timer = setTimeout(() => {
        active.forEach((item) => item.removeAttribute("data-hover-priority"));
        next.forEach((item) => item.setAttribute("data-hover-priority", ""));
        active = next;
      }, 60);
    };
    const over = (event: PointerEvent) => { if (event.pointerType === "mouse") schedule(event.target); };
    const out = (event: PointerEvent) => { if (event.pointerType === "mouse") schedule(event.relatedTarget); };
    root.addEventListener("pointerover", over);
    root.addEventListener("pointerout", out);
    return () => {
      clearTimeout(timer);
      active.forEach((item) => item.removeAttribute("data-hover-priority"));
      root.removeEventListener("pointerover", over);
      root.removeEventListener("pointerout", out);
    };
  }, [pathname]);
  // En iPad la lista y la ficha no caben juntas: la ficha va sola hasta xl (Mark, 18/12).
  return <div ref={ref} className={cn("payment-skin clients-skin grid min-h-0 flex-1 items-start gap-5 p-4 md:p-5 2xl:grid-cols-[380px_minmax(0,1fr)]", pathname === "/clientes" ? "lg:grid-cols-[340px_minmax(0,1fr)]" : "xl:grid-cols-[340px_minmax(0,1fr)]")}>
    {children}
    {pathname === "/clientes" && <ClientsOverview rows={rows} />}
  </div>;
}

function ClientsOverview({ rows }: { rows: ClientRow[] }) {
  const recent = [...rows].filter((row) => row.lastOrder).sort((a, b) => b.lastOrder!.localeCompare(a.lastOrder!)).slice(0, 5);
  const stats = [
    { label: "Clientes", value: rows.length, icon: Users, tone: "text-muted" },
    { label: "Con trabajos en curso", value: rows.filter((row) => row.open > 0).length, icon: Layers, tone: "text-info" },
  ];
  return <article className="clients-overview enter hidden min-w-0 flex-col gap-5 md:flex">
    <header className="client-card client-welcome border bg-surface p-6 sm:p-8">
      <span className="mb-5 grid size-14 place-items-center rounded-2xl border border-border bg-hover text-fg-2"><Users className="size-7" /></span>
      <p className="mb-2 text-xs font-medium tracking-wide text-muted">DIRECTORIO DE CLIENTES</p>
      <h2 className="text-[30px] font-semibold tracking-tight">Cada cliente, en un solo lugar.</h2>
      <p className="mt-3 max-w-lg text-[15px] leading-relaxed text-muted">Selecciona un cliente para revisar sus pedidos, saldos, preferencias y observaciones.</p>
    </header>
    <div className="client-kpis grid gap-3 sm:grid-cols-2">{stats.map(({ label, value, icon: Icon, tone }) => <div key={label} className="client-kpi rounded-2xl border bg-surface p-5"><Icon className={`mb-3 size-5 ${tone}`} /><p className="text-[26px] font-semibold text-fg tabular-nums">{value}</p><p className="mt-1 text-sm text-muted">{label}</p></div>)}</div>
    <section className="client-card overflow-hidden border bg-surface">
      <header className="flex items-center justify-between gap-3 border-b border-line px-5 py-4"><h3 className="flex items-center gap-2 text-base font-semibold"><Clock3 className="size-4 text-info" />Actividad reciente</h3><span className="text-xs text-muted">Últimos pedidos</span></header>
      <div className="client-row-list p-3">
        {recent.length === 0 && <p className="px-3 py-8 text-center text-sm text-muted">Los clientes con pedidos aparecerán aquí.</p>}
        {recent.map((row) => <Link key={row.id} href={`/clientes/${row.id}`} className="client-list-item flex items-center gap-3 rounded-xl px-3 py-3"><span className="client-avatar grid size-10 shrink-0 place-items-center rounded-xl text-xs font-semibold">{initials(row.name)}</span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{row.name}</span><span className="mt-1 block text-xs text-muted">{row.lastOrder && dayMonth(row.lastOrder)} · {row.jobs} trabajos</span></span><ArrowUpRight className="size-4 text-muted" /></Link>)}
      </div>
    </section>
  </article>;
}
