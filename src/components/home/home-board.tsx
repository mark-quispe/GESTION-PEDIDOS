"use client";
import { Segmented } from "@/components/ui/segmented";

import "./home-skin.css";

import { useEntryStagger } from "@/lib/use-entry-stagger";
import { useHoverPriority } from "@/lib/use-hover-priority";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Hourglass, ArrowRight, CalendarDays, CircleCheck, ClipboardList, Clock, Coins, FileText, Search } from "lucide-react";
import type { Dashboard } from "@/lib/queries/dashboard";
import { addDays, dayKey, dayLabel, dueLabel, todayLima } from "@/lib/dates";
import { cn, formatMoney } from "@/lib/utils";
import { METHOD_LABEL, initials } from "@/lib/domain";
import { TakeButton } from "@/components/jobs/bits";
import { JobActionButtons } from "@/components/jobs/job-buttons";

const bar = { urgente: "border-l-danger", alta: "border-l-warning", normal: "border-l-border-strong" } as const;

/* ---------- Piezas ---------- */

function Panel({ icon, title, count, countTone, aside, children, className, footer }: { icon: ReactNode; title: string; count?: number; countTone?: "danger"; aside?: ReactNode; children: ReactNode; className?: string; footer?: ReactNode }) {
  return (
    <section className={cn("enter flex min-h-0 flex-col overflow-hidden rounded-xl border bg-surface", className)}>
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-line px-5 py-3.5">
        <h2 className="flex items-center gap-3 text-[17px] font-semibold tracking-[-0.01em]">
          {icon}
          {title}
          {count !== undefined && (
            <span className={cn("grid h-6 min-w-6 place-items-center rounded-full px-1.5 text-xs font-semibold", countTone === "danger" ? "bg-danger text-white" : "bg-line text-muted")}>{count}</span>
          )}
        </h2>
        {aside}
      </header>
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">{children}</div>
      {footer}
    </section>
  );
}

/** Minigráfico de la tarjeta: línea con área suave (Mark, 29/11). */
function Spark({ data, color }: { data: number[]; color: string }) {
  const max = Math.max(1, ...data);
  const min = Math.min(...data);
  const w = 72;
  const h = 28;
  const pts = data.map((v, i) => [(i / (data.length - 1)) * w, h - 3 - ((v - min) / Math.max(1, max - min)) * (h - 6)] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const id = `sp-${color.replace(/[^a-z]/gi, "")}`;
  return (
    <svg aria-hidden viewBox={`0 0 ${w} ${h}`} className="h-7 w-[72px] shrink-0 overflow-visible">
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity="0.22" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line} L${w},${h} L0,${h} Z`} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Kpi({ href, icon, tone, label, sub, value, delay, alert, trend, color }: { href: string; icon: ReactNode; tone?: "danger" | "warning"; label: string; sub?: string; value: number; delay: number; alert?: number; trend?: number[]; color?: string }) {
  return (
    <Link href={href} style={{ "--i": delay } as React.CSSProperties} className="summary-color enter press group flex min-w-0 items-center gap-2.5 rounded-xl border bg-surface px-3 py-3.5 2xl:gap-4 2xl:px-4 transition-colors hover-fine:hover:border-border-strong">
      <span className={cn("hidden size-10 shrink-0 place-items-center rounded-full min-[1800px]:grid 2xl:size-[52px] [&>svg]:size-5 2xl:[&>svg]:size-6", tone === "danger" ? "bg-danger-soft text-danger" : tone === "warning" ? "bg-warning-soft text-warning" : "bg-line text-fg")}>{icon}</span>
      <span className="min-w-0">
        <span className="block truncate text-[13px] whitespace-nowrap text-muted 2xl:text-sm">
          {label}
          {sub && <span className="block text-[11.5px] leading-tight text-faint">{sub}</span>}
        </span>
        <span className="mt-0.5 flex items-center gap-2">
          <span className={cn("number-pop text-[26px] font-semibold tabular-nums", tone === "danger" && "text-danger", tone === "warning" && "text-warning")}>{value}</span>
          {trend && trend.length > 1 && <Spark data={trend} color={color ?? "var(--muted)"} />}
          {!!alert && (
            <span title={`${alert} ya pasaron el plazo del aviso`} className="pop-in grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1 text-[11px] font-semibold text-on-primary">
              {alert}
            </span>
          )}
        </span>
      </span>
    </Link>
  );
}

const Empty = ({ children }: { children: ReactNode }) => <p className="px-5 py-8 text-center text-[13px] text-faint">{children}</p>;

/* ---------- Inicio ---------- */

/** Inicio (RF-19, RF-49, RF-50) con la distribución que pidió Mark el 27/11: resumen arriba, agenda de la semana y listas a la derecha. */
export function HomeBoard({ d, canTake, admin }: { d: Dashboard; canTake: boolean; admin: boolean }) {
  const entryRef = useRef<HTMLDivElement>(null);
  useEntryStagger(entryRef, ".kpi-row > a, section, .row", ".kpi-row, section");
  // Un solo sistema de agrandar en Inicio (prioridad estable de 60 ms): casillas y barra de arriba por un lado, filas por otro.
  useHoverPriority(entryRef, ".kpi-row > *, .grow-col > *, .left-col > :nth-child(2), .top-actions > form, .top-actions a, .top-actions button");
  useHoverPriority(entryRef, ".row");
  const router = useRouter();
  const today = todayLima();
  const noon = new Date(`${today}T12:00:00-05:00`);
  const dateLine = new Intl.DateTimeFormat("es-PE", { weekday: "short", day: "numeric", month: "long", timeZone: "America/Lima" }).format(noon);
  const [q, setQ] = useState("");
  const pool = [...d.pool].sort((a, b) => a.dueAt.localeCompare(b.dueAt));

  return (
    // «home-skin»: estética clara solo del Inicio (Mark, 29/11); el modo oscuro no cambia.
    <div ref={entryRef} className="home-skin flex min-h-0 flex-1 flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-muted">
            {dateLine.charAt(0).toUpperCase() + dateLine.slice(1).replace(".", ",")} <span className="mx-1.5">·</span> Semana {weekNumber(today)}
          </p>
          <h1 className="mt-1.5 text-[32px] font-semibold tracking-[-0.025em]">INICIO</h1>
          <p className="mt-1 text-[15px] text-muted">Aquí un resumen de tu estudio.</p>
        </div>
        <div className="top-actions flex min-w-0 max-w-full flex-wrap items-center gap-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              router.push(q.trim() ? `/trabajos?q=${encodeURIComponent(q.trim())}` : "/trabajos");
            }}
            className="flex h-11 w-[360px] max-w-full items-center gap-2.5 rounded-lg border bg-bg/60 px-4 focus-within:border-muted"
          >
            <Search className="size-[18px] text-muted" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar pedido, cliente o trabajo…" aria-label="Buscar pedido, cliente o trabajo" className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted" />
          </form>
          <JobActionButtons fog size="lg" long className="fog-actions gap-4" />
        </div>
      </header>

      <div className="grid min-h-0 flex-1 gap-5 xl:grid-cols-[minmax(0,1fr)_340px] 2xl:grid-cols-[minmax(0,1fr)_412px]">
        <div className="left-col flex min-h-0 min-w-0 flex-col gap-5">
          <div className="kpi-row grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-5 2xl:gap-5">
            <Kpi delay={0} href="/trabajos?f=curso" icon={<ClipboardList className="size-6" />} label="Trabajos activos" value={d.active} trend={d.trends.active} color="var(--info)" />
            <Kpi delay={1} href="/trabajos?f=atrasados" icon={<Clock className="size-6" />} tone="danger" label="Atrasados" value={d.late.length} trend={d.trends.late} color="var(--danger)" />
            <Kpi delay={2} href="/trabajos?f=cotizados" icon={<FileText className="size-6" />} label="Cotizaciones" value={d.quotes.length} trend={d.trends.quotes} color="var(--muted)" />
            <Kpi delay={3} href="/trabajos?f=cobrar" icon={<Coins className="size-6" />} tone="warning" label="Por cobrar" value={d.pending.rows.length} alert={d.alerts.pending} trend={d.trends.cobrar} color="var(--warning)" />
            <Kpi delay={4} href="/trabajos?f=aprobar" icon={<Hourglass className="size-6" />} label="Por aprobar" sub="por el cliente" value={d.review} trend={d.trends.review} color="var(--faint)" />
          </div>

          <WeekAgenda week={d.week} />

          <div className="kpi-row home-split grid min-h-0 flex-1 gap-5">
            <DonePanel d={d} admin={admin} />
            <Panel icon={<Clock className="size-6 text-danger" />} title="Atrasados" count={d.late.length} countTone="danger" className="min-h-[200px]">
              {d.late.length === 0 && <Empty>Nada atrasado. Bien ahí.</Empty>}
              {d.late.map((r) => (
                <Line
                  key={r.id}
                  href={`/trabajos/${r.code}`}
                  code={r.code}
                  title={r.clientName}
                  sub={r.title}
                  right={
                    <span className="inline-flex h-7 items-center rounded-md border border-danger-line bg-danger-soft px-2.5 text-[13px] text-danger">
                      +{r.lateDays} {r.lateDays === 1 ? "día" : "días"}
                    </span>
                  }
                />
              ))}
            </Panel>
          </div>
        </div>

        <div className="grow-col flex min-h-0 min-w-0 flex-col gap-5">
          <Panel
            icon={<CalendarDays className="size-6 text-muted" />}
            title="Trabajos"
            aside={<span className="text-sm text-muted">{d.pool.length} por tomar</span>}
            className="max-h-[420px] xl:max-h-none xl:flex-[0_1_auto]"
            footer={
              <Link href="/trabajos" className="group flex items-center justify-end gap-1.5 px-5 py-3 text-sm text-muted hover-fine:hover:text-fg">
                Ver todos en Trabajos <ArrowRight className="size-4 transition-transform duration-200 ease-(--ease-out) group-hover:translate-x-0.5" />
              </Link>
            }
          >
            {pool.length === 0 && <Empty>No hay trabajos por tomar.</Empty>}
            {pool.slice(0, 6).map((r) => {
              const k = dayKey(r.dueAt);
              const hot = r.late || k <= addDays(today, 1);
              return (
                <Link key={r.id} href={`/trabajos/${r.code}`} className="reveal row grid grid-cols-[22px_minmax(0,1fr)_auto] items-center gap-3.5 px-5 py-2.5">
                  <FileText className="size-[22px] text-muted" strokeWidth={1.6} />
                  <span className="min-w-0">
                    <span className="block truncate text-[15px] font-medium">{r.title}</span>
                    <span className="block truncate text-[13px] text-muted">
                      {r.code} · {r.clientName}
                      {r.itemsDone > 0 && r.itemsDone < r.itemsTotal && <span className="text-warning"> · falta {r.itemsTotal - r.itemsDone}</span>}
                    </span>
                  </span>
                  <span className="relative flex items-center">
                    {canTake && (
                      <span className="act home-take-slot mr-2 flex">
                        <TakeButton jobId={r.id} redirectTo={`/trabajos/${r.code}`} />
                      </span>
                    )}
                    {hot ? (
                      <span className={cn("inline-flex h-7 items-center rounded-md border px-2.5 text-[13px]", r.late ? "border-danger-line bg-danger-soft text-danger" : "border-warning-line bg-warning-soft text-warning")}>
                        {r.late ? `+${r.lateDays} ${r.lateDays === 1 ? "día" : "días"}` : dueLabel(r.dueAt, new Date(), k === today)}
                      </span>
                    ) : (
                      <span className="text-sm text-muted">{dueLabel(r.dueAt)}</span>
                    )}
                  </span>
                </Link>
              );
            })}
          </Panel>

          <QuotesPanel d={d} admin={admin} />
        </div>
      </div>
    </div>
  );
}

function Line({ href, code, title, sub, right }: { href: string; code: string; title: string; sub: string; right: ReactNode }) {
  return (
    <Link href={href} className="row grid grid-cols-[88px_minmax(0,1fr)_auto] items-center gap-3 border-b border-line px-5 py-3 last:border-b-0">
      <span className="text-sm text-muted">{code}</span>
      <span className="min-w-0">
        <span className="block truncate text-[15px] font-medium">{title}</span>
        <span className="block truncate text-[13px] text-muted">{sub}</span>
      </span>
      {right}
    </Link>
  );
}

/* ---------- Agenda de la semana ---------- */

function WeekAgenda({ week }: { week: Dashboard["week"] }) {
  const agendaRef = useRef<HTMLElement>(null);
  useHoverPriority(agendaRef, ".home-day-segments > .sdk-segmented-item");
  const today = todayLima();
  const [sel, setSel] = useState(today);
  const max = Math.max(3, ...week.map((d) => d.jobs.length));
  const rank = { urgente: 3, alta: 2, normal: 1 } as const;
  // Color de la barra = la prioridad más alta del día (Mark, 27/11).
  const tone = (d: Dashboard["week"][number]) => {
    const top = d.jobs.reduce((m, j) => Math.max(m, rank[j.urgency]), 0);
    return top === 3 ? "bg-danger" : top === 2 ? "bg-warning" : top === 1 ? "bg-muted" : "bg-line";
  };
  const lineColor = { urgente: "bg-danger", alta: "bg-warning", normal: "bg-muted" } as const;
  const day = week.find((d) => d.day === sel) ?? week[0];
  const isToday = day.day === today;
  const title = `${isToday ? "Hoy · " : day.day === addDays(today, 1) ? "Mañana · " : ""}${dayLabel(day.day)}`;
  return (
    <section ref={agendaRef} className="home-week-agenda enter flex min-w-0 flex-col rounded-xl border bg-surface" style={{ "--i": 4 } as React.CSSProperties}>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3.5">
        <h2 className="flex items-center gap-3 text-[17px] font-semibold tracking-[-0.01em] whitespace-nowrap">
          <CalendarDays className="size-6 text-muted" strokeWidth={1.6} />
          Agenda de la semana
        </h2>
        <Link href="/agenda?v=mes" className="text-[13px] text-muted hover-fine:hover:text-fg">
          Ver mes →
        </Link>
      </header>
      <div className="agenda-layout grid min-h-0 flex-1 gap-4 p-4 md:grid-cols-[minmax(0,272px)_minmax(0,1fr)] md:gap-0">
        <Segmented label="Días de la semana" value={day.day} onChange={setSel} orientation="vertical" className="home-day-segments w-full" options={week.map((item) => ({
          value: item.day,
          label: <>
            <span className="flex items-center gap-2 text-[15px] font-medium whitespace-nowrap">
              {dayLabel(item.day)}
              {item.day === today && <span className="rounded-md bg-line px-1.5 py-0.5 text-[11px] font-normal text-fg-2">Hoy</span>}
            </span>
            <span className="h-1.5 overflow-hidden rounded-full bg-line">
              <span className={cn("grow-x block h-full rounded-full", tone(item))} style={{ width: `${Math.round((item.jobs.length / max) * 100)}%` }} />
            </span>
            <span className={cn("text-right text-[14px] tabular-nums", item.jobs.length ? "text-fg-2" : "text-faint")}>{item.jobs.length}</span>
          </>,
        }))} />
        <div key={day.day} className="enter flex min-h-0 min-w-0 flex-col md:pl-8">
          <h3 className="text-[26px] font-semibold tracking-[-0.02em]">{title}</h3>
          <p className="mt-1 text-[15px] text-muted">
            {day.jobs.length === 0 ? "Sin entregas: día libre." : `${day.jobs.length} ${day.jobs.length === 1 ? "entrega programada" : "entregas programadas"}`}
          </p>
          <div className="agenda-entries scroll-thin mt-4 flex max-h-[260px] flex-col gap-2.5 overflow-y-auto pr-1">
            {day.jobs.map((j) => (
              <Link key={j.id} href={`/trabajos/${j.code}`} className="row grid grid-cols-[auto_4px_minmax(0,1fr)_auto] items-center gap-3.5 rounded-xl border bg-bg/40 py-2 pr-4 pl-2">
                <span className="rounded-lg bg-line px-3 py-1.5 text-[15px] tabular-nums">{j.time}</span>
                <span className={cn("h-7 w-1 rounded-full", lineColor[j.urgency])} />
                <span className="flex min-w-0 items-baseline gap-2">
                  <span className="shrink-0 text-[16px] font-medium">{j.client}</span>
                  {j.stage && <span className="truncate text-[14.5px] text-muted">– {j.stage}</span>}
                </span>
                <span className="font-mono text-[14px] text-muted">{j.code}</span>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function weekNumber(day: string) {
  const d = new Date(`${day}T12:00:00Z`);
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 4 - (d.getUTCDay() || 7)));
  return Math.ceil(((t.getTime() - Date.UTC(t.getUTCFullYear(), 0, 1)) / 86_400_000 + 1) / 7);
}

/* ---------- Carga | Cotizaciones (RF-50): el admin cambia con un clic; el empleado ve solo Cotizaciones ---------- */

function QuotesPanel({ d, admin }: { d: Dashboard; admin: boolean }) {
  const [tab, setTab] = useState<"carga" | "cotizaciones">("cotizaciones");
  const show = admin ? tab : "cotizaciones";
  const max = Math.max(1, ...d.load.map((l) => l.open));
  const head = admin ? (
    <Segmented className="home-quote-segments" label="Carga o cotizaciones" value={tab} onChange={setTab} options={[
      { value: "carga", label: "Carga" },
      { value: "cotizaciones", label: <>Cotizaciones
        {d.quotes.length > 0 && <span title={d.alerts.quotes ? `${d.alerts.quotes} requieren atención` : undefined} className={cn("grid h-5 min-w-5 place-items-center rounded-full bg-line px-1 text-[11px] font-semibold", d.alerts.quotes ? "text-warning" : "text-fg-2")}>{d.quotes.length}</span>}
      </> },
    ]} />
  ) : null;
  return (
    <section className="home-quotes-panel enter flex min-h-[220px] flex-1 flex-col overflow-hidden rounded-xl border bg-surface">
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-line px-5 py-3">
        {head ?? (
          <h2 className="flex items-center gap-3 text-[17px] font-semibold tracking-[-0.01em]">
            <FileText className="size-6 text-muted" />
            Cotizaciones sin respuesta
            <span className="grid h-6 min-w-6 place-items-center rounded-full bg-line px-1.5 text-xs font-semibold text-muted">{d.quotes.length}</span>
          </h2>
        )}
        {admin && (
          <Link href="/trabajos" className="text-[13px] whitespace-nowrap text-muted hover-fine:hover:text-fg" title="Ver en Trabajos">
            <span className="hidden 2xl:inline">Ver en Trabajos </span>→
          </Link>
        )}
      </header>
      <div key={show} className="scroll-thin min-h-0 flex-1 overflow-y-auto" style={{ animation: "fade 160ms ease-out" }}>
        {show === "cotizaciones" ? (
          d.quotes.length === 0 ? (
            <Empty>No hay cotizaciones esperando.</Empty>
          ) : (
            d.quotes.map((r) => (
              <Link key={r.id} href={`/trabajos/${r.code}`} className="row mx-4 grid grid-cols-[96px_minmax(0,1fr)_auto] items-center gap-3 border-b border-line py-3 last:border-b-0">
                <span className={cn("flex items-center self-stretch border-l-[3px] pl-3 text-sm text-muted", bar[r.urgency])}>{r.code}</span>
                <span className="truncate text-[15px] font-medium">{r.clientName}</span>
                <span className="text-right">
                  <span className="block text-[15px] font-semibold tabular-nums">{formatMoney(r.total)}</span>
                  <span className="block text-[13px] text-warning">{r.ageDays === 0 ? "hoy" : r.ageDays === 1 ? "ayer" : `hace ${r.ageDays} días`}</span>
                </span>
              </Link>
            ))
          )
        ) : d.load.length === 0 ? (
          <Empty>Nadie tiene trabajos tomados.</Empty>
        ) : (
          d.load.map((p) => (
            <Link key={p.id} href={`/trabajos?resp=${p.id}`} className="row grid grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-3 border-b border-line px-5 py-3 last:border-b-0">
              <span className={cn("grid size-9 place-items-center rounded-full border bg-bg text-[11px] font-semibold", p.ext && "border-dashed")}>{initials(p.name)}</span>
              <span className="min-w-0">
                <span className="block truncate text-[15px] font-medium">
                  {p.name}
                  {p.ext && <span className="ml-1.5 text-xs font-normal text-faint">externo</span>}
                </span>
                <span className="block truncate text-[13px] text-muted">Próxima: {p.next ? dueLabel(p.next, new Date(), true) : "—"}</span>
              </span>
              <span className="text-right">
                <span className="block text-[13px] text-muted">{p.open} en curso</span>
                <span className="mt-1 flex justify-end gap-[3px]">
                  {Array.from({ length: Math.min(6, p.open) }).map((_, i) => (
                    <span key={i} className="h-1 w-3 rounded-[2px] bg-fg" style={{ opacity: 0.35 + (0.65 * (i + 1)) / max }} />
                  ))}
                </span>
              </span>
            </Link>
          ))
        )}
      </div>
    </section>
  );
}

/* ---------- Finalizados | Por cobrar | Pagos de hoy: lo del Inicio anterior sigue a un clic ---------- */

type DoneTab = "finalizados" | "cobrar" | "pagos";

function DonePanel({ d, admin }: { d: Dashboard; admin: boolean }) {
  const [tab, setTab] = useState<DoneTab>("cobrar");
  const [direction, setDirection] = useState(1);
  const panelId = useId();
  const reduceMotion = useReducedMotion();
  const tabs: { k: DoneTab; label: string; n?: number; alert?: number }[] = [
    { k: "cobrar", label: "Por cobrar", n: d.pending.rows.length, alert: d.alerts.pending },
    { k: "finalizados", label: "Finalizados", n: d.finishedWeek.length },
    ...(admin && d.money ? [{ k: "pagos" as const, label: "Pagos hoy", n: d.money.todayCount }] : []),
  ];
  return (
    <section className="home-done-panel enter flex min-h-[200px] flex-col overflow-hidden rounded-xl border bg-surface">
      <header className="flex shrink-0 items-center gap-3 border-b border-line px-4 py-3">
        <span className="hidden size-6 shrink-0 place-items-center 2xl:grid">
          {tab === "finalizados" ? <CircleCheck className="size-6 text-success" /> : tab === "cobrar" ? <Coins className="size-6 text-warning" /> : <Coins className="size-6 text-muted" />}
        </span>
        <Segmented<DoneTab> label="Qué ver" className="home-done-segments" value={tab} onChange={(next) => {
          if (tab === next) return;
          setDirection(tabs.findIndex((item) => item.k === next) > tabs.findIndex((item) => item.k === tab) ? 1 : -1);
          setTab(next);
        }} options={tabs.map((item) => ({
          value: item.k,
          id: `${panelId}-${item.k}`,
          controls: `${panelId}-content`,
          label: <>{item.label}
            {item.n !== undefined && <span className={cn("font-mono text-xs", item.k === "cobrar" ? "text-warning" : "text-muted")}>{item.n}</span>}
            {!!item.alert && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1 text-[11px] font-semibold text-on-primary">{item.alert}</span>}
          </>,
        }))} />
      </header>
      <AnimatePresence mode="wait" initial={false} custom={direction}>
      <motion.div
        key={tab}
        id={`${panelId}-content`}
        role="region"
        aria-labelledby={`${panelId}-${tab}`}
        custom={direction}
        variants={{
          enter: (side: number) => ({ opacity: reduceMotion ? 1 : 0, x: reduceMotion ? 0 : side * 8 }),
          visible: { opacity: 1, x: 0, transition: { duration: reduceMotion ? 0 : 0.36, ease: [0.4, 0, 0.2, 1] } },
          leave: (side: number) => ({ opacity: reduceMotion ? 1 : 0, x: reduceMotion ? 0 : side * -5, transition: { duration: reduceMotion ? 0 : 0.2, ease: [0.4, 0, 0.2, 1] } }),
        }}
        initial="enter"
        animate="visible"
        exit="leave"
        className="scroll-thin min-h-0 flex-1 overflow-y-auto"
      >
        {tab === "finalizados" &&
          (d.finishedWeek.length === 0 ? (
            <Empty>Aún no se finalizó nada esta semana.</Empty>
          ) : (
            d.finishedWeek.map((r) => (
              <Line
                key={r.id}
                href={`/trabajos/${r.code}`}
                code={r.code}
                title={r.clientName}
                sub={r.title}
                right={
                  <span className="inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[13px]">
                    <span className="size-1.5 rounded-full bg-success" />
                    {r.finishedAt ? dayLabel(dayKey(r.finishedAt)) : "—"}
                  </span>
                }
              />
            ))
          ))}
        {tab === "cobrar" && (
          <>
            {d.pending.rows.length === 0 && <Empty>Todo cobrado.</Empty>}
            {d.pending.rows.map((r) => {
              const over = r.finishedAgo !== null && r.finishedAgo >= d.alerts.pendingDays;
              return (
                <Line
                  key={r.id}
                  href={`/trabajos/${r.code}`}
                  code={r.code}
                  title={r.clientName}
                  sub={r.title}
                  right={
                    <span className="text-right">
                      <span className={cn("block text-[15px] font-semibold tabular-nums", over && "text-warning")}>{formatMoney(r.pending)}</span>
                      {over && <span className="block text-[13px] text-warning">finalizado hace {r.finishedAgo} días</span>}
                    </span>
                  }
                />
              );
            })}
            {admin && d.pending.rows.length > 0 && <p className="px-5 py-2.5 text-right text-[13px] text-muted">Total por cobrar: <span className="font-semibold text-warning tabular-nums">{formatMoney(d.pending.total)}</span></p>}
          </>
        )}
        {tab === "pagos" && d.money && (
          <>
            <div className="grid grid-cols-2 border-b border-line">
              <div className="px-5 py-3">
                <p className="text-[13px] text-muted">Hoy</p>
                <p className="mt-0.5 text-[22px] font-semibold tabular-nums">{formatMoney(d.money.today)}</p>
              </div>
              <div className="border-l border-line px-5 py-3">
                <p className="text-[13px] text-muted">Ingresos del mes</p>
                <p className="mt-0.5 text-[22px] font-semibold tabular-nums">{formatMoney(d.money.month)}</p>
              </div>
            </div>
            {d.money.todayPayments.length === 0 && <Empty>Hoy todavía no se registraron pagos.</Empty>}
            {d.money.todayPayments.map((p) => (
              <Line
                key={p.id}
                href={`/trabajos/${p.code}`}
                code={p.code}
                title={p.client}
                sub={[METHOD_LABEL[p.method as keyof typeof METHOD_LABEL] ?? p.method, p.who].filter(Boolean).join(" · ")}
                right={<span className={cn("text-[15px] font-semibold tabular-nums", p.kind === "devolucion" && "text-danger")}>{p.kind === "devolucion" ? "−" : ""}{formatMoney(p.amount)}</span>}
              />
            ))}
            <Link href="/pagos" className="block px-5 py-2.5 text-right text-[13px] text-muted hover-fine:hover:text-fg">
              Ver todos los pagos →
            </Link>
          </>
        )}
      </motion.div>
      </AnimatePresence>
    </section>
  );
}
