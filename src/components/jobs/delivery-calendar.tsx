"use client";

import Link from "next/link";
import { useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import type { JobRow } from "@/lib/queries/jobs";
import { addDays, dayKey, timeLima, todayLima, weekStart } from "@/lib/dates";
import { cn } from "@/lib/utils";

export function DeliveryCalendar({ rows }: { rows: JobRow[] }) {
  const today = todayLima();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [selected, setSelected] = useState(today);
  const [detailsOpen, setDetailsOpen] = useState(true);
  const deliveries = rows.filter((r) => !["finalizado", "cancelado", "cotizacion"].includes(r.status));
  const byDay = new Map<string, JobRow[]>();
  for (const row of deliveries) {
    const day = dayKey(row.dueAt);
    byDay.set(day, [...(byDay.get(day) ?? []), row]);
  }
  const first = `${month}-01`;
  const start = weekStart(first);
  const last = new Date(`${first}T12:00:00Z`);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  const days = Math.ceil((Number(last.toISOString().slice(8, 10)) + (new Date(`${first}T12:00:00Z`).getUTCDay() + 6) % 7) / 7) * 7;
  const monthLabel = new Intl.DateTimeFormat("es-PE", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${first}T12:00:00Z`));
  const selectedLabel = new Intl.DateTimeFormat("es-PE", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${selected}T12:00:00Z`));
  const selectedRows = [...(byDay.get(selected) ?? [])].sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  const moveMonth = (offset: number) => {
    const date = new Date(`${first}T12:00:00Z`);
    date.setUTCMonth(date.getUTCMonth() + offset);
    const next = date.toISOString().slice(0, 7);
    setMonth(next);
    setSelected(`${next}-01`);
    setDetailsOpen(true);
  };

  return (
    <section className="delivery-calendar enter overflow-hidden rounded-lg border bg-surface" style={{ "--i": 2 } as React.CSSProperties}>
      <header className="flex items-center justify-between border-b border-line px-4 py-3">
        <h3 className="flex items-center gap-2 text-[16px] font-medium"><CalendarDays className="size-4 text-muted" />Calendario de entregas</h3>
        <button type="button" onClick={() => { setMonth(today.slice(0, 7)); setSelected(today); setDetailsOpen(true); }} className="rounded-md border px-2 py-1 text-xs text-fg-2">Hoy</button>
      </header>
      <div className="p-3">
        <div className="mb-3 flex items-center justify-between gap-2">
          <button type="button" aria-label="Mes anterior" onClick={() => moveMonth(-1)} className="grid size-8 shrink-0 place-items-center rounded-md hover:bg-line"><ChevronLeft className="size-4" /></button>
          <p aria-live="polite" className="text-center text-sm font-medium capitalize">{monthLabel}</p>
          <button type="button" aria-label="Mes siguiente" onClick={() => moveMonth(1)} className="grid size-8 shrink-0 place-items-center rounded-md hover:bg-line"><ChevronRight className="size-4" /></button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center">
          {["Lu", "Ma", "Mi", "Ju", "Vi", "Sá", "Do"].map((day) => <span key={day} className="pb-2 text-[11px] text-muted">{day}</span>)}
          {Array.from({ length: days }, (_, i) => {
            const day = addDays(start, i);
            const jobs = byDay.get(day) ?? [];
            const late = jobs.some((r) => r.late);
            return (
              <button key={day} type="button" aria-pressed={selected === day} aria-current={day === today ? "date" : undefined}
                aria-expanded={selected === day && detailsOpen}
                aria-controls="calendar-day-deliveries"
                aria-label={`${day.split("-").reverse().join("/")}: ${jobs.length} entregas`}
                onClick={() => {
                  setDetailsOpen((open) => selected === day ? !open : true);
                  setSelected(day);
                  setMonth(day.slice(0, 7));
                }}
                className={cn("relative flex h-10 min-w-0 flex-col items-center justify-center gap-1 rounded-lg border border-transparent text-xs tabular-nums transition-colors hover:bg-line", day.slice(0, 7) !== month && "text-faint", day === today && "border-warning-line text-warning", selected === day && "border-info-line bg-info-soft text-info")}>
                <span>{Number(day.slice(8))}</span>
                <span className={cn("h-1 w-1 rounded-full", jobs.length ? late ? "bg-danger" : "bg-warning" : "bg-transparent")} />
              </button>
            );
          })}
        </div>
        <p className="mt-3 flex items-center justify-center gap-3 text-[10px] text-muted"><span><span className="text-warning">●</span> Con entregas</span><span><span className="text-danger">●</span> Atrasadas</span></p>
      </div>
      <div id="calendar-day-deliveries" className="jobs-group-content" data-collapsed={!detailsOpen} inert={!detailsOpen}>
      <div className="min-h-0 overflow-hidden">
      <div className="border-t border-line px-4 py-3">
        <h4 className="mb-2 flex justify-between gap-2 text-xs font-medium"><span>Entregas · {selectedLabel}</span><span className="text-muted">{selectedRows.length}</span></h4>
        <div aria-live="polite" className="calendar-deliveries flex max-h-60 flex-col overflow-x-hidden overflow-y-auto">
          {selectedRows.length === 0 && <p className="py-3 text-center text-xs text-muted">Sin entregas para este día.</p>}
          {selectedRows.map((r) => <Link key={r.id} href={`/trabajos/${r.code}`} className="row flex items-center justify-between gap-3 rounded-md border-b border-line py-2 last:border-0">
            <span className="min-w-0"><span className="block truncate text-sm font-medium">{r.title}</span><span className="block truncate text-xs text-muted">{r.code} · {r.clientName}</span></span>
            <time dateTime={r.dueAt} className={cn("shrink-0 text-xs tabular-nums", r.late ? "text-danger" : "text-muted")}>{timeLima(r.dueAt)}</time>
          </Link>)}
        </div>
      </div>
      </div>
      </div>
    </section>
  );
}
