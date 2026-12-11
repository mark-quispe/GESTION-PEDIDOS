"use client";

import { urgencyBar } from "@/lib/urgency-style";
import Link from "next/link";
import { Clock3, UserRound } from "lucide-react";
import type { JobRow } from "@/lib/queries/jobs";
import { dayKey, dayLabel, timeLima } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { TakeButton } from "@/components/jobs/bits";

export function DeliveryTimetable({ days, rows, today, canTake }: { days: string[]; rows: JobRow[]; today: string; canTake: boolean }) {
  return <div className="delivery-board scroll-thin overflow-x-auto">
    <div className="grid min-w-[1120px] grid-cols-7 gap-3 p-4">
      {days.map((day) => {
        const deliveries = rows.filter((job) => dayKey(job.dueAt) === day).sort((a, b) => a.dueAt.localeCompare(b.dueAt));
        return <section key={day} className={cn("delivery-day min-w-0 rounded-2xl border", day === today ? "border-border-strong bg-hover" : "border-line bg-bg/40")}>
          <header className="flex items-center justify-between gap-2 border-b border-line px-3 py-4">
            <div><h3 className="text-sm font-semibold uppercase">{dayLabel(day)}</h3>{day === today && <p className="mt-1 text-xs text-muted">Hoy</p>}</div>
            <span className="text-xs tabular-nums text-muted">{deliveries.length}</span>
          </header>
          <div className="flex flex-col gap-3 p-2.5">
            {!deliveries.length && <p className="px-1 py-8 text-center text-xs text-faint">Sin entregas</p>}
            {deliveries.map((job) => {
              const done = job.status === "finalizado";
              const unassigned = !job.responsibleId && !job.externoId && !done;
              const status = done ? "Finalizado" : job.late ? "Atrasado" : unassigned ? "Por tomar" : "En curso";
              return <article key={job.id} className="delivery-card relative rounded-xl border border-line bg-surface p-3">
                <span className={cn("absolute bottom-3 left-0 top-3 w-0.5 rounded-full", urgencyBar(job.urgency))} />
                <Link href={"/trabajos/" + job.code} className="block rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-fg">
                  <span className="flex items-center gap-1.5 text-xs text-muted"><Clock3 className="size-3.5" />Límite {timeLima(job.dueAt)}</span>
                  <p className="mt-3 text-[14px] font-semibold">{job.clientName}</p>
                  <p className="mt-1 text-[13px] leading-relaxed text-fg-2">{job.title}</p>
                  <p className="mt-2 font-mono text-[11px] text-faint">{job.code}</p>
                  <span className={cn("mt-3 block text-xs", "text-muted")}>{status}</span>
                  {!unassigned && <span className="mt-2 flex items-center gap-1.5 text-xs text-muted"><UserRound className="size-3.5 shrink-0" />{job.responsibleName ?? job.externoName ?? "Sin responsable"}</span>}
                  {job.itemsTotal > 0 && <span className="mt-2 block text-xs text-muted">{job.itemsDone} de {job.itemsTotal} ítems</span>}
                </Link>
                {unassigned && canTake && <div className="mt-3 border-t border-line pt-3"><TakeButton jobId={job.id} size="sm" /></div>}
              </article>;
            })}
          </div>
        </section>;
      })}
    </div>
  </div>;
}
