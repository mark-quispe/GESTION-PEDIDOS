"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AlarmClock, CalendarDays, Check, ChevronLeft, ChevronRight, CircleCheck, Clock3, Filter, Layers } from "lucide-react";
import type { JobRow } from "@/lib/queries/jobs";
import { initials } from "@/lib/domain";
import { addDays, dayKey, dayLabel, dueLabel, monthLong, timeLima } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { TakeButton } from "@/components/jobs/bits";

type Person = {
  id: string;
  name: string;
  ext: boolean;
  open: number;
  doneWeek: number;
};
type Kpis = {
  curso: number;
  tomar: number;
  finalizados: number;
  atrasados: number;
};

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const mShort = (d: string) => MONTHS[Number(d.slice(5, 7)) - 1].slice(0, 3);
const fRange = (a: string, b: string) => (mShort(a) === mShort(b) ? `${Number(a.slice(8))} – ${Number(b.slice(8))} ${mShort(b)}` : `${Number(a.slice(8))} ${mShort(a)} – ${Number(b.slice(8))} ${mShort(b)}`);
const fRangeLong = (a: string, b: string) =>
  a.slice(5, 7) === b.slice(5, 7)
    ? `${Number(a.slice(8))} – ${Number(b.slice(8))} de ${MONTHS[Number(b.slice(5, 7)) - 1]}`
    : `${Number(a.slice(8))} de ${MONTHS[Number(a.slice(5, 7)) - 1]} – ${Number(b.slice(8))} de ${MONTHS[Number(b.slice(5, 7)) - 1]}`;

/** Color de la barrita: el estado del trabajo (rediseño 28/11). */
const tone = (r: JobRow) => (r.status === "finalizado" ? "bg-success" : r.late ? "bg-danger" : !r.responsibleId && !r.externoId ? "bg-warning" : "bg-info");

/**
 * Agenda (RF-41), rediseño de Mark del 28/11: KPIs arriba, tablero «Esta semana»
 * con 7 columnas (hoy al medio) o vista Mes, y al costado Atrasados y Próximos.
 * Se conserva la tira de Producción, «Tomar» al pasar el mouse y el aviso de espacio.
 */
export function AgendaBoard({
  view,
  days,
  today,
  center,
  rows,
  late,
  upcoming,
  kpis,
  people,
  canTake,
  isAdmin,
  hint,
}: {
  view: "semana" | "mes";
  days: string[];
  today: string;
  center: string;
  rows: JobRow[];
  late: JobRow[];
  upcoming: JobRow[];
  kpis: Kpis;
  people: Person[];
  canTake: boolean;
  /** Filtrar por responsable es solo del admin (Mark, 28/11). */
  isAdmin: boolean;
  hint: { name: string; rest: string } | null;
}) {
  const router = useRouter();
  const [who, setWho] = useState<string | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const filterRef = useRef<HTMLDivElement>(null);
  const mes = view === "mes";
  const go = (d: string, v: "semana" | "mes" = view) => {
    const q = new URLSearchParams();
    if (d !== today) q.set("d", d);
    if (v === "mes") q.set("v", "mes");
    router.push(`/agenda${q.size ? `?${q}` : ""}`);
  };
  const mine = (r: JobRow) => !who || r.responsibleId === who || r.externoId === who;
  const sel = people.find((p) => p.id === who);
  const thisWeek = days.includes(today);

  useEffect(() => {
    if (!filterOpen) return;
    const down = (e: PointerEvent) => !filterRef.current?.contains(e.target as Node) && setFilterOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setFilterOpen(false);
    document.addEventListener("pointerdown", down);
    window.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", down);
      window.removeEventListener("keydown", key);
    };
  }, [filterOpen]);

  // Primero lo sin tomar, luego el resto por hora.
  const sortDay = (list: JobRow[]) => {
    const pool = list.filter((r) => !r.responsibleId && !r.externoId && r.status !== "finalizado");
    const rest = list.filter((r) => !pool.includes(r));
    return [...pool.sort((a, b) => a.dueAt.localeCompare(b.dueAt)), ...rest.sort((a, b) => a.dueAt.localeCompare(b.dueAt))];
  };

  const navBtn = "press grid size-11 place-items-center rounded-lg border bg-surface text-muted hover-fine:hover:text-fg";
  const monthName = monthLong(`${center.slice(0, 7)}-15T17:00:00Z`);

  const kpiList: {
    label: string;
    n: number;
    icon: ReactNode;
    ring: string;
    num: string;
  }[] = [
    {
      label: "En curso",
      n: kpis.curso,
      icon: <Layers className="size-6" strokeWidth={1.7} />,
      ring: "bg-info/15 text-info",
      num: "text-info",
    },
    {
      label: "Por tomar",
      n: kpis.tomar,
      icon: <Clock3 className="size-6" strokeWidth={1.7} />,
      ring: "bg-warning/15 text-warning",
      num: "text-warning",
    },
    {
      label: "Finalizados",
      n: kpis.finalizados,
      icon: <CircleCheck className="size-6" strokeWidth={1.7} />,
      ring: "bg-success/15 text-success",
      num: "text-fg",
    },
    {
      label: "Atrasados",
      n: kpis.atrasados,
      icon: <CalendarDays className="size-6" strokeWidth={1.7} />,
      ring: "bg-danger/15 text-danger",
      num: "text-danger",
    },
  ];

  return (
    <div className="flex flex-col gap-5 [&_*]:leading-[normal]">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] text-muted">04 · Agenda</p>
          <h1 className="mt-2 flex items-center gap-3.5 text-[32px] font-semibold tracking-[-0.025em]">
            <CalendarDays className="size-8 text-fg-2" strokeWidth={1.6} /> Agenda
          </h1>
          <p className="mt-1.5 text-[15px] text-muted">Qué entrega cada responsable: lo ya entregado, lo de hoy y lo que viene.</p>
        </div>
        <div className="flex items-center gap-2.5">
          <button type="button" aria-label={mes ? "Mes anterior" : "Semana anterior"} onClick={() => go(mes ? `${addDays(`${center.slice(0, 7)}-01`, -1).slice(0, 7)}-15` : addDays(center, -7))} className={navBtn}>
            <ChevronLeft className="size-4" />
          </button>
          <span className="min-w-[130px] px-2 text-center text-[16px] whitespace-nowrap tabular-nums">{mes ? `${monthName} ${center.slice(0, 4)}` : fRange(days[0], days[6])}</span>
          <button type="button" aria-label={mes ? "Mes siguiente" : "Semana siguiente"} onClick={() => go(mes ? `${addDays(`${center.slice(0, 7)}-01`, 32).slice(0, 7)}-15` : addDays(center, 7))} className={navBtn}>
            <ChevronRight className="size-4" />
          </button>
          <button type="button" onClick={() => go(today)} className="press ml-1 h-11 rounded-lg border bg-surface px-5 text-[15px] font-semibold hover-fine:hover:border-border-strong">
            Hoy
          </button>
        </div>
      </header>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex min-w-0 flex-col gap-5">
          <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
            {kpiList.map((k, i) => (
              <div key={k.label} style={{ "--i": i } as React.CSSProperties} className="enter flex items-center gap-4 rounded-xl border bg-surface px-5 py-4">
                <span className={cn("grid size-12 shrink-0 place-items-center rounded-full", k.ring)}>{k.icon}</span>
                <span>
                  <span className="block text-[15px] text-fg-2">{k.label}</span>
                  <span className={cn("number-pop mt-1 block text-[26px] font-semibold tabular-nums", k.num)}>{k.n}</span>
                </span>
              </div>
            ))}
          </div>

          {hint && (
            <div className="enter flex items-center gap-3.5 rounded-lg border bg-surface px-4 py-3">
              <span className="size-2 shrink-0 rounded-full bg-success" />
              <p className="flex-1 text-sm">
                <span className="font-medium">{hint.name} tiene más espacio esta semana.</span> <span className="text-muted">{hint.rest}</span>
              </p>
            </div>
          )}

          <section className="enter flex flex-col rounded-xl border bg-surface" style={{ "--i": 2 } as React.CSSProperties}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-6 py-4">
              <div>
                <h2 className="text-[22px] font-semibold tracking-[-0.01em]">{mes ? `${monthName[0].toUpperCase()}${monthName.slice(1)} ${center.slice(0, 4)}` : thisWeek ? "Esta semana" : "Semana"}</h2>
                <p className="mt-1 text-[15px] text-muted">{mes ? `${rows.length} entrega${rows.length === 1 ? "" : "s"} en el mes` : fRangeLong(days[0], days[6])}</p>
              </div>
              <div className="flex items-center gap-2.5">
                <div className="flex rounded-lg border bg-bg/40 p-1" role="tablist" aria-label="Vista">
                  {(["semana", "mes"] as const).map((v) => (
                    <button
                      key={v}
                      type="button"
                      role="tab"
                      aria-selected={view === v}
                      onClick={() => view !== v && go(center, v)}
                      className={cn("press h-9 rounded-md px-5 text-[15px] font-medium transition-colors", view === v ? "bg-line text-fg" : "text-muted hover-fine:hover:text-fg")}
                    >
                      {v === "semana" ? "Semana" : "Mes"}
                    </button>
                  ))}
                </div>
                {isAdmin && (
                  <div ref={filterRef} className="relative">
                    <button
                      type="button"
                      aria-label="Filtrar por responsable"
                      aria-expanded={filterOpen}
                      onClick={() => setFilterOpen((v) => !v)}
                      className={cn("press relative grid size-11 place-items-center rounded-lg border bg-bg/40 text-muted hover-fine:hover:text-fg", (filterOpen || who) && "border-muted text-fg")}
                    >
                      <Filter className="size-[18px]" strokeWidth={1.8} />
                      {who && <span className="absolute -top-1 -right-1 size-2.5 rounded-full bg-warning" />}
                    </button>
                    {filterOpen && (
                      <div
                        role="listbox"
                        aria-label="Responsable"
                        className="pop-in absolute top-[calc(100%+8px)] right-0 z-30 w-64 origin-top-right rounded-xl border bg-surface p-1.5 shadow-[0_20px_50px_rgba(0,0,0,0.55)]"
                      >
                        <p className="px-3 pt-1.5 pb-2 text-[12.5px] text-muted">Ver los trabajos de</p>
                        {[
                          {
                            id: null as string | null,
                            name: "Todos",
                            ext: false,
                            open: -1,
                          },
                          ...people.filter((p) => p.open > 0 || p.doneWeek > 0),
                        ].map((p) => {
                          const on = who === p.id;
                          return (
                            <button
                              key={p.id ?? "todos"}
                              type="button"
                              role="option"
                              aria-selected={on}
                              onClick={() => (setWho(p.id), setFilterOpen(false))}
                              className={cn("flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-[15px] transition-colors", on ? "bg-warning/10" : "hover-fine:hover:bg-line")}
                            >
                              <span className="min-w-0 flex-1 truncate">
                                {p.name}
                                {p.ext && <span className="ml-1.5 text-[12px] text-faint">externo</span>}
                              </span>
                              {p.open >= 0 && <span className="text-[13px] text-muted tabular-nums">{p.open}</span>}
                              {on && <Check className="size-4 text-warning" strokeWidth={2.6} />}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {sel && (
              <p className="flex items-center gap-2 border-b border-line px-6 py-2.5 text-[14px] text-muted">
                Viendo solo los de <b className="font-medium text-fg">{sel.name}</b> ·
                <button type="button" onClick={() => setWho(null)} className="text-fg underline-offset-2 hover-fine:hover:underline">
                  Ver todos
                </button>
              </p>
            )}

            {mes ? (
              <MonthGrid days={days} today={today} center={center} rows={rows} mine={mine} onDay={(d) => go(d, "semana")} />
            ) : (
              <div className="scroll-thin overflow-x-auto px-5 pt-5 pb-4">
                <div className="grid min-w-[900px] grid-cols-7 gap-2.5">
                  {days.map((d) => {
                    const list = sortDay(rows.filter((r) => dayKey(r.dueAt) === d));
                    const isToday = d === today;
                    const open = expanded === d;
                    const shown = open ? list : list.slice(0, 3);
                    return (
                      <div key={d} className={cn("flex min-h-[340px] flex-col gap-2 rounded-xl border p-2.5 transition-colors", isToday ? "border-muted bg-line/50 shadow-[0_0_0_1px_var(--border-strong)]" : "bg-bg/30")}>
                        <div className="px-1.5 pt-1 pb-2">
                          <p className={cn("text-[16px] font-medium", isToday ? "text-fg" : d < today ? "text-muted" : "text-fg-2")}>{dayLabel(d)}</p>
                          {isToday && <p className="mt-1 text-[14px] text-muted">Hoy</p>}
                        </div>
                        {shown.map((r) => (
                          <JobCard key={r.id} r={r} dim={!mine(r)} canTake={canTake} />
                        ))}
                        {list.length > 3 && (
                          <button type="button" onClick={() => setExpanded(open ? null : d)} className="press self-start rounded-md px-2 py-1 text-[14px] text-muted hover-fine:hover:text-fg">
                            {open ? "Ver menos" : `+${list.length - 3} más`}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-x-6 gap-y-2 px-6 pb-5 text-[14px] text-muted">
              {[
                ["bg-info", "En curso"],
                ["bg-warning", "Por tomar"],
                ["bg-danger", "Atrasado"],
                ["bg-success", "Finalizado"],
              ].map(([c, l]) => (
                <span key={l} className="inline-flex items-center gap-2">
                  <span className={cn("size-2.5 rounded-full", c)} />
                  {l}
                </span>
              ))}
              {canTake && <span className="text-faint">· Pasa el mouse sobre uno por tomar para tomarlo</span>}
            </div>
          </section>

          <ProductionStrip people={people} who={who} setWho={setWho} canFilter={isAdmin} />
        </div>

        <aside className="flex flex-col gap-5">
          <SidePanel icon={<AlarmClock className="size-6 text-danger" strokeWidth={1.7} />} title="Atrasados" count={late.length} countTone="bg-danger/20 text-danger" empty="Nada atrasado. Bien ahí.">
            {late.map((r) => (
              <SideRow key={r.id} r={r} dim={!mine(r)} bar="bg-danger">
                <span className="shrink-0 rounded-full border border-danger-line px-2.5 py-1 text-[13px] text-danger tabular-nums">
                  +{r.lateDays} día{r.lateDays === 1 ? "" : "s"}
                </span>
              </SideRow>
            ))}
          </SidePanel>
          <SidePanel icon={<CalendarDays className="size-6 text-fg-2" strokeWidth={1.7} />} title="Próximos" count={upcoming.length} countTone="bg-line text-fg-2" empty="No hay entregas pendientes.">
            {upcoming.map((r) => {
              const isToday = dayKey(r.dueAt) === today;
              return (
                <SideRow key={r.id} r={r} dim={!mine(r)} bar={tone(r)}>
                  {isToday ? (
                    <span className="shrink-0 rounded-full border border-warning-line bg-warning/10 px-2.5 py-1 text-[13px] text-warning tabular-nums">Hoy {timeLima(r.dueAt)}</span>
                  ) : (
                    <span className="shrink-0 text-[14px] text-fg-2">{dueLabel(r.dueAt)}</span>
                  )}
                </SideRow>
              );
            })}
          </SidePanel>
        </aside>
      </div>
    </div>
  );
}

function SidePanel({ icon, title, count, countTone, empty, children }: { icon: ReactNode; title: string; count: number; countTone: string; empty: string; children: ReactNode }) {
  return (
    <section className="enter rounded-xl border bg-surface" style={{ "--i": 3 } as React.CSSProperties}>
      <h2 className="flex items-center gap-3 border-b border-line px-5 py-4 text-[19px] font-semibold">
        {icon}
        {title}
        <span className={cn("grid h-7 min-w-7 place-items-center rounded-full px-2 text-[14px] font-semibold tabular-nums", countTone)}>{count}</span>
      </h2>
      <div className="flex flex-col divide-y divide-line px-4 py-1.5">{count === 0 ? <p className="py-4 text-[14px] text-faint">{empty}</p> : children}</div>
    </section>
  );
}

function SideRow({ r, bar, dim, children }: { r: JobRow; bar: string; dim: boolean; children: ReactNode }) {
  return (
    <Link href={`/trabajos/${r.code}`} className={cn("row flex items-center gap-3 py-3 transition-opacity", dim && "opacity-35")}>
      <span className={cn("w-[3px] self-stretch rounded-full", bar)} />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2 text-[15px]">
          <span className="font-mono text-[13px] text-muted">{r.code}</span>
          <span className="text-faint">·</span>
          <span className="truncate font-medium">{r.clientName}</span>
        </span>
        <span className="mt-1 block truncate text-[14px] text-muted">{r.title}</span>
      </span>
      {children}
    </Link>
  );
}

function JobCard({ r, dim, canTake }: { r: JobRow; dim: boolean; canTake: boolean }) {
  const done = r.status === "finalizado";
  const unassigned = !r.responsibleId && !r.externoId && !done;
  const who = r.responsibleName ?? r.externoName;
  const partial = r.itemsDone > 0 && r.itemsDone < r.itemsTotal && !done;
  return (
    <Link
      href={`/trabajos/${r.code}`}
      title={`${r.code} · ${r.title}`}
      className={cn(
        "agenda-card row relative block rounded-lg border bg-surface py-2 pr-2 pl-3.5 transition-[opacity,border-color] duration-200 hover-fine:hover:border-border-strong",
        unassigned && "agenda-pool",
        done && "opacity-70",
        dim && "opacity-30",
      )}
    >
      <span className={cn("absolute top-2 bottom-2 left-1.5 w-[3px] rounded-full", tone(r))} />
      <span className="flex items-start justify-between gap-1.5">
        <span className={cn("line-clamp-2 text-[14.5px] font-medium break-words", done && "text-fg-2")}>{r.clientName}</span>
        {who && (
          <span title={who} className={cn("grid size-5 shrink-0 place-items-center rounded-full border bg-line text-[8.5px] font-semibold text-fg", r.externoId && "border-dashed")}>
            {initials(who)}
          </span>
        )}
      </span>
      <span className="mt-1 block text-[13.5px] text-muted tabular-nums">{done && r.finishedAt ? `✓ ${timeLima(r.finishedAt)}` : timeLima(r.dueAt)}</span>
      {partial && (
        <span className="mt-0.5 block text-[13px] text-warning tabular-nums">
          {r.itemsDone} de {r.itemsTotal}
        </span>
      )}
      {unassigned && canTake && (
        <span className="agenda-act block">
          <TakeButton jobId={r.id} size="sm" />
        </span>
      )}
    </Link>
  );
}

function MonthGrid({ days, today, center, rows, mine, onDay }: { days: string[]; today: string; center: string; rows: JobRow[]; mine: (r: JobRow) => boolean; onDay: (d: string) => void }) {
  const month = center.slice(0, 7);
  return (
    <div className="scroll-thin overflow-x-auto px-5 pt-5 pb-4">
      <div className="grid min-w-[760px] grid-cols-7 gap-2">
        {["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map((w) => (
          <p key={w} className="px-2 pb-1 text-[13px] text-muted">
            {w}
          </p>
        ))}
        {days.map((d) => {
          const list = rows.filter((r) => dayKey(r.dueAt) === d).sort((a, b) => a.dueAt.localeCompare(b.dueAt));
          const out = d.slice(0, 7) !== month;
          const isToday = d === today;
          return (
            <button
              key={d}
              type="button"
              onClick={() => onDay(d)}
              aria-label={`Ver la semana del ${dayLabel(d)}`}
              className={cn(
                "press flex min-h-[112px] flex-col gap-1 rounded-lg border p-2 text-left transition-colors hover-fine:hover:border-border-strong",
                isToday ? "border-muted bg-line/50" : "bg-bg/30",
                out && "opacity-40",
              )}
            >
              <span className={cn("px-1 text-[14px] font-medium tabular-nums", isToday ? "text-fg" : "text-fg-2")}>
                {Number(d.slice(8))}
                {isToday && <span className="ml-1.5 text-[12px] font-normal text-muted">Hoy</span>}
              </span>
              {list.slice(0, 3).map((r) => (
                <span key={r.id} className={cn("flex items-center gap-1.5 rounded-md bg-surface px-1.5 py-1 text-[12.5px]", !mine(r) && "opacity-30")}>
                  <span className={cn("h-3.5 w-[3px] shrink-0 rounded-full", tone(r))} />
                  <span className="truncate">{r.clientName}</span>
                </span>
              ))}
              {list.length > 3 && <span className="px-1 text-[12.5px] text-muted">+{list.length - 3} más</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Tira de Producción (RF-41): quién tiene qué; clic para resaltar solo sus trabajos. */
function ProductionStrip({ people, who, setWho, canFilter }: { people: Person[]; who: string | null; setWho: (v: string | null) => void; canFilter: boolean }) {
  return (
    <section aria-label="Producción" className="flex flex-col gap-2.5">
      <p className="flex flex-wrap justify-between gap-2 text-[13px] text-muted">
        <span>Producción · quién tiene qué</span>
        {canFilter && <span>Clic en una persona para ver solo sus trabajos</span>}
      </p>
      <div className="flex flex-wrap gap-2.5">
        {people.map((p) =>
          p.open > 0 || p.doneWeek > 0 ? (
            <button
              key={p.id}
              type="button"
              disabled={!canFilter}
              aria-pressed={canFilter ? who === p.id : undefined}
              onClick={() => setWho(who === p.id ? null : p.id)}
              className={cn(
                "row flex min-w-[200px] flex-1 items-center gap-3 rounded-lg border px-3.5 py-2.5 text-left transition-[opacity,background-color,border-color] duration-200",
                who === p.id ? "border-muted bg-line" : "bg-surface",
                who && who !== p.id && "opacity-55",
              )}
            >
              <span className={cn("grid size-8 shrink-0 place-items-center rounded-full border bg-line text-[11px] font-semibold", p.ext && "border-dashed")}>{initials(p.name)}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-medium">
                  {p.name}
                  {p.ext && <span className="ml-1 text-[12px] font-normal text-faint">externo</span>}
                </span>
                <span className="mt-1 flex items-center gap-2">
                  <span className="text-[13px] whitespace-nowrap text-muted tabular-nums">{p.open} en curso</span>
                  <span aria-hidden className="inline-flex gap-[3px]">
                    {Array.from({
                      length: Math.max(5, Math.min(8, p.open)),
                    }).map((_, i) => (
                      <span key={i} className={cn("h-1 w-[9px] rounded-sm", i < p.open ? "bg-fg" : "bg-border")} />
                    ))}
                  </span>
                  {p.doneWeek > 0 && (
                    <span title={`${p.doneWeek} entregado${p.doneWeek === 1 ? "" : "s"} esta semana`} className="text-[13px] whitespace-nowrap text-success tabular-nums">
                      ✓ {p.doneWeek}
                    </span>
                  )}
                </span>
              </span>
            </button>
          ) : (
            <div key={p.id} title="No tiene trabajos tomados" className="flex min-w-[200px] flex-1 items-center gap-3 rounded-lg border border-dashed border-line px-3.5 py-2.5 text-faint">
              <span className="grid size-8 shrink-0 place-items-center rounded-full border border-dashed text-[11px] font-semibold">{initials(p.name)}</span>
              <span className="min-w-0">
                <span className="block text-[14px] whitespace-nowrap">{p.name}</span>
                <span className="mt-1 block text-[13px]">Sin trabajos tomados</span>
              </span>
            </div>
          ),
        )}
      </div>
    </section>
  );
}
