"use client";
import { cloneElement, type ReactElement, type CSSProperties } from "react";

import "./jobs-skin.css";

import { CategoryGlyph } from "./category-glyph";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { History, Hourglass, AlertCircle, Ban, CalendarDays, Check, ChevronDown, ChevronRight, CircleCheck, CircleDashed, Clock3, Coins, FileText, Flag, LayoutGrid, Layers, Search, UserRound, X } from "lucide-react";
import type { JobRow } from "@/lib/queries/jobs";
import { normalizeText, STATUS_SHORT, URGENCY_LABEL } from "@/lib/domain";
import type { Urgency } from "@/db/schema";
import { addDays, dayKey, dueLabel, todayLima, weekStart } from "@/lib/dates";
import { cn, formatMoney } from "@/lib/utils";
import { DeliveryCalendar } from "@/components/jobs/delivery-calendar";
import { Avatar, TakeButton } from "@/components/jobs/bits";
import { JobActionButtons } from "@/components/jobs/job-buttons";
import { useSearchKey } from "@/components/jobs/job-list";
import { Kbd } from "@/components/jobs/bits";

type Filter = "todos" | "curso" | "cotizados" | "cobrar" | "tomar" | "atrasados" | "terminados" | "finalizados" | "aprobar" | "mios";

const isClosed = (r: JobRow) => r.status === "finalizado" || r.status === "cancelado";
const isPool = (r: JobRow) => !r.responsibleId && !r.externoId && ["confirmado", "en_proceso", "correcciones"].includes(r.status);

const filterColor = (key: string) => key === "tomar" || key === "cobrar" ? "var(--warning)" : key === "atrasados" ? "var(--danger)" : key === "terminados" || key === "finalizados" ? "var(--success)" : key === "mios" || key === "aprobar" || key === "curso" ? "var(--info)" : "var(--muted)";
const FILTERS: { k: Filter; label: string; icon: ReactNode; test: (r: JobRow, meId?: string) => boolean; hidden?: boolean; sub?: string }[] = [
  { k: "todos", label: "Todos", icon: <LayoutGrid className="size-[18px]" />, test: () => true },
  { k: "mios", label: "Mis trabajos", icon: <UserRound className="size-[18px] text-info" />, test: (r, meId) => r.responsibleId === meId },
  { k: "curso", label: "En curso", icon: <Layers className="size-[18px]" />, test: (r) => !isClosed(r) },
  // Solo cotizaciones, las que esperan el adelanto (Mark, 28/11).
  { k: "cotizados", label: "Cotizados", icon: <FileText className="size-[18px] text-fg-2" />, test: (r) => r.status === "cotizacion" },
  // «Por cobrar» llega desde el Inicio; no tiene botón propio en la lista.
  { k: "cobrar", label: "Por cobrar", icon: <Coins className="size-[18px] text-warning" />, test: (r) => r.status !== "cancelado" && r.status !== "cotizacion" && r.pending > 0.004, hidden: true },
  { k: "tomar", label: "Por tomar", icon: <Clock3 className="size-[18px] text-warning" />, test: isPool },
  { k: "atrasados", label: "Atrasados", icon: <AlertCircle className="size-[18px] text-danger" />, test: (r) => r.late },
  { k: "terminados", label: "Terminados", icon: <CircleCheck className="size-[18px] text-success" />, test: (r) => r.status === "terminado" },
  { k: "finalizados", label: "Finalizados", icon: <Flag className="size-[18px] text-muted" />, test: (r) => isClosed(r) },
  // Esperando el visto bueno del cliente (En revisión); nombre corto pedido por Mark (28/11).
  { k: "aprobar", label: "Por aprobar", sub: "por el cliente", icon: <Hourglass className="size-[18px] text-info" />, test: (r) => r.status === "en_revision" },
];

type Group = { key: string; label: string; danger?: boolean; rows: JobRow[] };

function groups(rows: JobRow[]): Group[] {
  const endOfWeek = addDays(weekStart(todayLima()), 6);
  const all = rows.filter((r) => !isClosed(r)).sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  // Cotizaciones y trabajos en revisión dependen del cliente (adelanto o aprobación): van en su propio grupo (29/12).
  const waiting = all.filter((r) => !r.late && (r.status === "cotizacion" || r.status === "en_revision"));
  const open = all.filter((r) => !waiting.includes(r));
  const closed = rows.filter(isClosed).sort((a, b) => (b.finishedAt ?? b.dueAt).localeCompare(a.finishedAt ?? a.dueAt));
  return [
    { key: "late", label: "Atrasados", danger: true, rows: open.filter((r) => r.late) },
    { key: "week", label: "Esta semana", rows: open.filter((r) => !r.late && dayKey(r.dueAt) <= endOfWeek) },
    { key: "next", label: "Próximos", rows: open.filter((r) => !r.late && dayKey(r.dueAt) > endOfWeek) },
    { key: "waiting", label: "Esperando al cliente", rows: waiting },
    { key: "closed", label: "Finalizados y cancelados", rows: closed },
  ].filter((g) => g.rows.length > 0);
}

/* ---------- Celdas ---------- */

function Estado({ r }: { r: JobRow }) {
  const st = r.status;
  const look =
    st === "en_proceso" || st === "en_revision"
      ? { cls: "border-border bg-line text-muted", icon: <CircleDashed className="size-4" strokeWidth={2} /> }
      : st === "terminado" || st === "finalizado"
        ? { cls: "border-border bg-line text-muted", icon: <CircleCheck className="size-4" strokeWidth={2} /> }
        : st === "cotizacion" || st === "correcciones"
          ? { cls: "border-border bg-line text-muted", icon: <FileText className="size-4" strokeWidth={2} /> }
          : st === "cancelado"
            ? { cls: "text-faint", icon: <Ban className="size-4" strokeWidth={2} /> }
            : { cls: "text-fg-2", icon: <CircleCheck className="size-4" strokeWidth={2} /> };
  return (
    <span className="flex min-w-0 flex-col items-start gap-0.5">
      <span className={cn("inline-flex h-7 max-w-full items-center gap-1.5 rounded-full border px-2.5 text-[13px] whitespace-nowrap", look.cls)}>
        {look.icon}
        <span className="truncate" title={STATUS_SHORT[st]}>{st === "terminado" ? "Terminado" : STATUS_SHORT[st]}</span>
      </span>
      {st === "terminado" && <span className="pl-1 text-[10px] font-semibold tracking-wide text-muted">LISTO PARA ENVIAR</span>}
      {isPool(r) && r.itemsDone > 0 && r.itemsDone < r.itemsTotal && <span className="pl-1 text-xs text-muted">falta {r.itemsTotal - r.itemsDone} de {r.itemsTotal}</span>}
    </span>
  );
}

function Asignado({ r, canTake }: { r: JobRow; canTake: boolean }) {
  const name = r.externoName ?? r.responsibleName;
  if (name)
    return (
      <span className="flex w-full min-w-0 items-start gap-2.5 text-sm text-fg-2">
        <Avatar name={name} ext={!!r.externoName} className="size-7 shrink-0 text-[10px]" />
        <span className="min-w-0 flex-1 whitespace-normal break-words [overflow-wrap:anywhere]" title={name}>{r.externoName ? `${name.split(" ")[0]} · externo` : name}</span>
      </span>
    );
  if (isPool(r))
    return (
      canTake ? <TakeButton jobId={r.id} inline redirectTo={`/trabajos/${r.code}`} /> :
        <span className="inline-flex items-center gap-2 text-sm whitespace-nowrap text-muted">
          <UserRound className="size-[18px]" strokeWidth={1.8} />
          <span className="max-2xl:md:hidden">Por tomar</span>
        </span>
    );
  return <span className="text-sm text-faint">—</span>;
}

export function Prioridad({ u, className }: { u: Urgency; className?: string; full?: boolean }) {
  return (
    <span title={URGENCY_LABEL[u]} className={cn("urgency-label inline-flex items-center gap-2 text-[13px] font-medium whitespace-nowrap text-fg-2", className)}>
      <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", u === "urgente" ? "bg-danger" : u === "alta" ? "bg-warning" : "bg-muted")} />
      {URGENCY_LABEL[u]}
    </span>
  );
}


type Opt = { value: string; label: string };

/** Desplegable con casillas (Estado, Medio, Responsable, Curso, Entrega). */
function Drop({ label, options, value, onChange }: { label: string; options: Opt[]; value: string[]; onChange: (v: string[]) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={cn("press inline-flex h-10 items-center gap-2 rounded-lg border bg-surface px-3.5 text-[14px] whitespace-nowrap", value.length ? "border-muted text-fg" : "text-fg-2")}
      >
        {label}
        {value.length > 0 && <span className="text-xs text-muted">{value.length}</span>}
        <ChevronDown className={cn("size-4 text-muted transition-transform duration-200", open && "rotate-180")} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="pop-in absolute top-[calc(100%+6px)] left-0 z-20 max-h-72 w-56 origin-top-left overflow-y-auto rounded-lg border bg-surface p-1.5 shadow-[0_16px_40px_rgba(0,0,0,0.45)]">
            {options.length === 0 && <p className="px-2.5 py-2 text-[13px] text-faint">Sin opciones.</p>}
            {options.map((o) => {
              const on = value.includes(o.value);
              return (
                <button
                  key={o.value}
                  type="button"
                  onClick={() => onChange(on ? value.filter((x) => x !== o.value) : [...value, o.value])}
                  className="row flex w-full items-center justify-between gap-3 rounded-md px-2.5 py-2 text-left text-sm"
                >
                  <span className="truncate">{o.label}</span>
                  <span className={cn("grid size-4 shrink-0 place-items-center rounded-[4px] border", on ? "border-fg bg-fg text-bg" : "border-[#4a4a4a]")}>{on && <Check className="size-3" strokeWidth={3} />}</span>
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}


/* ---------- Pantalla ---------- */

export type LastViewed = { code: string; title: string } | null;

function UpcomingRange({ rows, thisWeek = false }: { rows: JobRow[]; thisWeek?: boolean }) {
  const start = addDays(weekStart(todayLima()), thisWeek ? 0 : 7);
  const end = thisWeek ? addDays(start, 6) : rows.reduce((latest, row) => {
    const day = dayKey(row.dueAt);
    return day > latest ? day : latest;
  }, start);
  const date = (day: string) => day.split("-").reverse().join("/");
  return (
    <span className="inline-flex flex-wrap items-center gap-2 rounded-lg border border-line bg-bg/40 px-2.5 py-1.5 text-[12px] font-normal text-muted sm:text-[13px]">
      <CalendarDays aria-hidden className="size-3.5 shrink-0" />
      <span>Desde <time dateTime={start} className="font-medium text-fg-2 tabular-nums">{date(start)}</time></span>
      <span>hasta <time dateTime={end} className="font-medium text-fg-2 tabular-nums">{date(end)}</time></span>
    </span>
  );
}

/** Trabajos (RF-12), con la distribución que pidió Mark el 27/11. */
export function JobsBoard({ rows, canTake, last, initialQ = "", respName, isAdmin, initialFilter, meId }: { rows: JobRow[]; canTake: boolean; last: LastViewed; initialQ?: string; respName?: string | null; isAdmin: boolean; initialFilter?: string; meId: string }) {
  const [entering, setEntering] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setEntering(false), 1800);
    return () => clearTimeout(timer);
  }, []);
  const boardRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const board = boardRef.current;
    if (!board) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let active: Element[] = [];
    let candidate: Element[] = [];
    // Mark, 18/12: al crecer la casilla, la lista se reacomoda y el ítem se sale de debajo de un
    // mouse quieto; el navegador dispara over/out solo y la casilla parpadeaba sin parar (se notaba
    // con un solo ítem en el grupo). Como en useHoverPriority: solo cambia si el mouse se movió de verdad.
    let x = 0;
    let y = 0;
    let cx = 0;
    let cy = 0;
    let moved = true;
    const move = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      cx = event.clientX;
      cy = event.clientY;
      if (!moved && Math.abs(cx - x) + Math.abs(cy - y) > 4) {
        moved = true;
        schedule(event.target);
      }
    };
    const schedule = (target: EventTarget | null) => {
      if (!moved) return;
      const next: Element[] = [];
      let element = target instanceof Element ? target : null;
      while (element && element !== board && board.contains(element)) {
        if (element.matches("section, a, button, label")) next.push(element);
        element = element.parentElement;
      }
      if (next.length === candidate.length && next.every((item, i) => item === candidate[i])) return;
      candidate = next;
      clearTimeout(timer);
      timer = setTimeout(() => {
        active.forEach((item) => item.removeAttribute("data-hover-priority"));
        next.forEach((item) => item.setAttribute("data-hover-priority", ""));
        active = next;
        moved = false;
        x = cx;
        y = cy;
      }, 60);
    };
    const enter = (event: PointerEvent) => {
      if (event.pointerType === "mouse") schedule(event.target);
    };
    const leave = (event: PointerEvent) => {
      if (event.pointerType === "mouse") schedule(event.relatedTarget);
    };
    board.addEventListener("pointermove", move);
    board.addEventListener("pointerover", enter);
    board.addEventListener("pointerout", leave);
    return () => {
      clearTimeout(timer);
      active.forEach((item) => item.removeAttribute("data-hover-priority"));
      board.removeEventListener("pointermove", move);
      board.removeEventListener("pointerover", enter);
      board.removeEventListener("pointerout", leave);
    };
  }, []);
  // Los resúmenes del Inicio llegan con ?f=… y la lista abre ya filtrada (Mark, 28/11).
  const [filter, setFilter] = useState<Filter>(() => (FILTERS.some((f) => f.k === initialFilter) ? (initialFilter as Filter) : "todos"));
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [q, setQ] = useState(initialQ);
  const [expandedGroups, setExpandedGroups] = useState<string[]>(initialFilter && initialFilter !== "todos" ? ["late", "next", "waiting", "closed"] : []);
  const collapseTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  useEffect(() => () => {
    Object.values(collapseTimers.current).forEach(clearTimeout);
  }, []);
  const search = useSearchKey();
  const count = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.k, rows.filter((r) => f.test(r, meId)).length])) as Record<Filter, number>, [rows, meId]);
  const [prio, setPrio] = useState<Urgency[]>([]);
  const [resp, setResp] = useState<string[]>([]);
  const term = normalizeText(q);
  const test = (r: JobRow) => FILTERS.find((f) => f.k === filter)!.test(r, meId);
  const visible = rows.filter(
    (r) =>
      test(r) &&
      (!term || normalizeText(`${r.code} ${r.clientName} ${r.course ?? ""} ${r.title} ${r.clientPhone}`).includes(term)) &&
      (!prio.length || prio.includes(r.urgency)) &&
      (!isAdmin || !resp.length || resp.includes(r.externoId ?? r.responsibleId ?? "pozo")),
  );
  const people = [...new Map(rows.filter((r) => r.responsibleId || r.externoId).map((r) => [(r.externoId ?? r.responsibleId)!, r.externoName ? `${r.externoName} · externo` : r.responsibleName!])).entries()]
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const gs = groups(visible);
  const selectedJob = visible.find((job) => job.id === selectedId) ?? visible[0] ?? null;


  const kpis: { k: Filter; label: string; icon: ReactNode }[] = [
    { k: "curso", label: "En curso", icon: <Layers className="size-6 text-muted" strokeWidth={1.6} /> },
    { k: "tomar", label: "Por tomar", icon: <Clock3 className="size-6 text-warning" strokeWidth={1.6} /> },
    { k: "atrasados", label: "Atrasados", icon: <AlertCircle className="size-6 text-danger" strokeWidth={1.6} /> },
    { k: "terminados", label: "Terminados", icon: <CircleCheck className="size-6 text-success" strokeWidth={1.6} /> },
  ];

  return (
    <div ref={boardRef} data-entering={entering || undefined} className="jobs-skin jobs-master grid gap-5 [&_*]:leading-[normal]">
      <div className="flex min-w-0 flex-col gap-4">
        <header>
          <p className="font-mono text-[11px] text-muted">02 · Trabajos</p>
          <h1 className="mt-2 text-[30px] font-semibold tracking-[-0.025em]">TRABAJOS</h1>
          <p className="mt-1.5 text-[15px] text-muted">Todos los trabajos del estudio, organizados por estado y entrega.</p>
        </header>

        <div className="jobs-kpis grid grid-cols-2 gap-3.5 xl:grid-cols-5">
          {kpis.map((k, i) => (
            <button
              key={k.k}
              onClick={() => {
                Object.values(collapseTimers.current).forEach(clearTimeout);
                setExpandedGroups(filter === k.k ? [] : ["late", "next", "waiting", "closed"]);
                setFilter(filter === k.k ? "todos" : k.k);
              }}
              aria-pressed={filter === k.k}
              style={{ "--i": i } as React.CSSProperties}
              className={cn("enter press flex h-[50px] items-center gap-3.5 rounded-lg border bg-surface px-4 text-left transition-colors hover-fine:hover:border-border-strong", filter === k.k && "border-muted bg-line/60")}
            >
              {cloneElement(k.icon as ReactElement<{ style?: CSSProperties }>, { style: { color: filterColor(k.k) } })}
              <span className="flex-1 text-[15px]">{k.label}</span>
              <span style={{ color: filterColor(k.k) }} className={cn("number-pop text-[22px] font-medium tabular-nums", k.k === "atrasados" ? "text-danger" : k.k === "tomar" ? "text-warning" : k.k === "terminados" ? "text-success" : "text-fg")}>{count[k.k]}</span>
            </button>
          ))}
          {last ? <Link href={`/trabajos/${last.code}`} title={last.title} className="enter press flex h-[50px] min-w-0 items-center gap-3 rounded-lg border bg-surface px-4 text-left">
            <History className="size-5 shrink-0 text-muted" />
            <span className="min-w-0 flex-1"><span className="block text-sm font-medium">Último trabajo</span><span className="block truncate text-xs text-muted">{last.code} · {last.title}</span></span>
            <ChevronRight className="size-4 shrink-0 text-muted" />
          </Link> : <div className="flex h-[50px] items-center gap-3 rounded-lg border bg-surface px-4 text-sm text-muted"><History className="size-5" />Sin trabajo reciente</div>}
        </div>

        <div className="jobs-actions flex flex-wrap items-center gap-3">
          <JobActionButtons fog className="fog-actions" />
          <label className="flex h-[38px] min-w-[220px] flex-1 items-center gap-2.5 rounded-md border bg-surface px-3 text-muted focus-within:border-muted">
            <Search className="size-4 shrink-0" strokeWidth={1.8} />
            <input
              ref={search}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Código, cliente o curso"
              aria-label="Buscar trabajos"
              className="min-w-0 flex-1 bg-transparent text-[15px] text-fg outline-none placeholder:text-muted"
            />
            {q ? (
              <button type="button" aria-label="Borrar búsqueda" onClick={() => setQ("")} className="grid size-6 place-items-center rounded text-muted hover-fine:hover:text-fg">
                <X className="size-3.5" />
              </button>
            ) : (
              <Kbd className="hidden md:inline-flex">/</Kbd>
            )}
          </label>
        </div>

        {isAdmin && <div className="flex items-center gap-3">
          <Drop label="Responsable" value={resp} onChange={setResp} options={[{ value: "pozo", label: "Por tomar" }, ...people]} />
          {!!resp.length && <button type="button" onClick={() => setResp([])} className="text-sm text-muted">Limpiar responsable</button>}
        </div>}
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] xl:hidden">
          {FILTERS.filter((f) => !f.hidden || f.k === filter).map((f) => (
            <button
              key={f.k}
              onClick={() => {
                Object.values(collapseTimers.current).forEach(clearTimeout);
                setExpandedGroups(f.k === "todos" ? [] : ["late", "next", "waiting", "closed"]);
                setFilter(f.k);
              }}
              aria-pressed={filter === f.k}
              className={cn("press inline-flex h-9 shrink-0 items-center gap-2 rounded-full border px-3 text-sm", filter === f.k ? "border-muted bg-line text-fg" : "bg-surface text-fg-2")}
            >
              {cloneElement(f.icon as ReactElement<{ style?: CSSProperties }>, { style: { color: filterColor(f.k) } })}
              {f.label}
              {f.sub && <span className="text-[11.5px] font-normal text-muted">{f.sub}</span>}
              <span className="text-muted tabular-nums">{count[f.k]}</span>
            </button>
          ))}
        </div>

        {respName && (
          <Link href="/trabajos" className="inline-flex h-[34px] items-center gap-2 self-start rounded-md border bg-surface px-3 text-[13px]">
            Solo de {respName} <span className="text-faint">· ver todos</span>
          </Link>
        )}

        <div className="jobs-master-layout grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"><div className="flex min-w-0 flex-col gap-4">
        {gs.length === 0 && <p className="rounded-lg border border-dashed px-5 py-12 text-center text-sm text-faint">{q ? `Nada coincide con «${q}».` : "No hay trabajos aquí."}</p>}
        {gs.map((g, gi) => (
          <section
            key={g.key}
            onMouseEnter={() => {
              if (g.key === "late" || g.key === "next") {
                clearTimeout(collapseTimers.current[g.key]);
                setExpandedGroups((v) => v.includes(g.key) ? v : [...v, g.key]);
              }
            }}
            onMouseLeave={() => {
              if (filter !== "todos") return;
              if (g.key === "late" || g.key === "next") {
                clearTimeout(collapseTimers.current[g.key]);
                collapseTimers.current[g.key] = setTimeout(() => {
                  setExpandedGroups((v) => v.filter((key) => key !== g.key));
                }, 500);
              }
            }}
            className="jobs-group enter overflow-hidden rounded-xl border bg-surface/85"
            style={{ "--i": gi + 4 } as React.CSSProperties}
          >
            <h2 className={cn("flex items-center gap-3 px-5 pt-3.5 pb-2 text-[18px] font-semibold", g.danger ? "text-danger" : "text-fg")}>
              {g.key === "closed" || g.key === "next" || g.key === "late" || g.key === "waiting" ? (
                <button
                  type="button"
                  onClick={() => setExpandedGroups((v) => v.includes(g.key) ? v.filter((key) => key !== g.key) : [...v, g.key])}
                  aria-expanded={expandedGroups.includes(g.key)}
                  aria-controls={`jobs-group-${g.key}`}
                  className="jobs-group-toggle flex w-full items-center gap-3 pb-1.5 text-left"
                >
                  <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
                    {g.label}
                    {g.key === "next" && <UpcomingRange rows={g.rows} />}
                  </span>
                  <span className={cn("grid h-7 min-w-7 place-items-center rounded-full px-2 text-[13px] font-medium", g.danger ? "bg-danger text-white" : "bg-line text-fg-2")}>{g.rows.length}</span>
                  <ChevronDown className={cn("ml-auto size-5 text-muted transition-transform", expandedGroups.includes(g.key) && "rotate-180")} />
                </button>
              ) : <><span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">{g.label}{g.key === "week" && <UpcomingRange rows={g.rows} thisWeek />}</span><span className={cn("grid h-7 min-w-7 place-items-center rounded-full px-2 text-[13px] font-medium", g.danger ? "bg-danger text-white" : "bg-line text-fg-2")}>{g.rows.length}</span></>}
            </h2>
            <div
              id={`jobs-group-${g.key}`}
              className="jobs-group-content"
              data-collapsed={(g.key === "closed" || g.key === "next" || g.key === "late" || g.key === "waiting") && !expandedGroups.includes(g.key)}
              inert={(g.key === "closed" || g.key === "next" || g.key === "late" || g.key === "waiting") && !expandedGroups.includes(g.key)}
            >
            <div className="min-h-0 overflow-hidden">
            <div className="jobs-rows">
            {g.rows.map((r, ri) => (
              <button type="button" key={r.id} onClick={() => setSelectedId(r.id)} aria-pressed={selectedJob?.id === r.id}
                style={{ "--job-entry-delay": `${Math.min(ri * 85, 900)}ms` } as React.CSSProperties}
                className={cn("jobs-item row grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-line px-5 py-4 text-left last:border-b-0 sm:grid-cols-[minmax(0,1fr)_110px_90px]", selectedJob?.id === r.id && "border-border-strong bg-hover")}>
                <span className="min-w-0"><span className="block truncate text-[15px] font-semibold">{r.title}</span><span className="mt-1 block text-[13px] text-muted">{r.code} · {r.clientName}</span></span>
                <span className="hidden sm:block"><Prioridad u={r.urgency} /></span>
                <span className="text-right text-[13px] text-muted">{dueLabel(r.dueAt)}</span>
              </button>
            ))}            </div>
            </div>
            </div>
          </section>
        ))}
          </div>
          <div className="jobs-preview min-w-0 self-start rounded-2xl border bg-surface p-6 xl:sticky xl:top-5">
            {selectedJob ? <>
              <div className="flex items-center gap-5"><span className="grid size-20 shrink-0 place-items-center rounded-2xl border bg-bg/40 text-fg-2 [&>svg]:size-10"><CategoryGlyph code={selectedJob.code.split("-")[0].replace(/\d+$/, "")} /></span><div className="min-w-0">              <p className="mb-3 text-sm font-medium text-muted">{selectedJob.code} · {selectedJob.clientName}</p>
              <h2 className="text-[28px] leading-tight font-semibold tracking-tight">{selectedJob.title}</h2>
</div></div>
              <div className="preview-overview mt-7 grid grid-cols-2 gap-3 2xl:grid-cols-4">
                <div><h3>ESTADO</h3><Estado r={selectedJob} /></div>
                <div><h3>PRIORIDAD</h3><Prioridad full u={selectedJob.urgency} /></div>
                <div><h3>PAGO</h3><span className="inline-flex items-center gap-1.5 rounded-full bg-line px-2.5 py-1 text-[13px] text-fg-2">{selectedJob.pending <= .004 && <CircleCheck className="size-4" />}{selectedJob.pending <= .004 ? "Pagado" : "Pendiente"}</span></div>
                <div><h3>ASIGNADO</h3><Asignado r={selectedJob} canTake={canTake} /></div>
              </div>
              <div className="preview-metrics mt-5 grid gap-3 sm:grid-cols-3">
                <div><h3><Coins className="size-4" />PAGO TOTAL</h3><p className="mt-3 text-[22px] font-semibold tabular-nums">{formatMoney(selectedJob.total)}</p><p className="mt-1 text-xs text-muted">{selectedJob.total > 0 ? Math.min(100, Math.round(selectedJob.paid / selectedJob.total * 100)) : 100}% pagado</p></div>
                <div><h3><CalendarDays className="size-4" />ENTREGA</h3><p className="mt-3 text-base font-semibold">{dueLabel(selectedJob.dueAt)}</p><p className="mt-1 text-sm text-muted">{new Intl.DateTimeFormat("es-PE", { timeZone: "America/Lima", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(selectedJob.dueAt))}</p></div>
                <div><h3><Layers className="size-4" />AVANCE</h3><p className="mt-3 text-sm">{selectedJob.itemsDone} de {selectedJob.itemsTotal} ítems</p><div className="mt-3 h-2 overflow-hidden rounded-full bg-line" role="progressbar" aria-label="Ítems completados" aria-valuemin={0} aria-valuemax={selectedJob.itemsTotal || 1} aria-valuenow={selectedJob.itemsDone}><div className="h-full rounded-full bg-[#4bbcab]" style={{ width: `${selectedJob.itemsTotal ? selectedJob.itemsDone / selectedJob.itemsTotal * 100 : 0}%` }} /></div></div>
              </div>
              <div className="preview-items mt-6 border-t border-line pt-5">
                <h3 className="mb-3 text-base font-semibold">ÍTEMS DEL TRABAJO</h3>
                <div className="scroll-thin max-h-[280px] overflow-y-auto">
                  {selectedJob.previewItems?.map((item) => <div key={item.id} className="flex items-start gap-3 border-b border-line py-3 last:border-b-0">
                    <span className="mt-0.5 text-muted">{item.doneAt ? <CircleCheck className="size-5" /> : <CircleDashed className="size-5" />}</span>
                    <span className="min-w-0 flex-1 text-sm font-medium">{item.name}</span>
                    <span className="text-right text-xs text-muted">{item.doneAt ? "Completado · " + new Intl.DateTimeFormat("es-PE", { timeZone: "America/Lima", day: "numeric", month: "short" }).format(new Date(item.doneAt)) : "Pendiente"}</span>
                  </div>)}
                  {!selectedJob.previewItems?.length && <p className="py-3 text-sm text-muted">Sin ítems registrados.</p>}
                </div>
              </div>              <div className="mt-5 flex flex-wrap gap-3 border-t border-line pt-5"><Link href={`/trabajos/${selectedJob.code}`} className="fog-button inline-flex items-center gap-2 rounded-lg border px-4 py-2.5 text-sm font-medium">Abrir trabajo <ChevronRight className="size-4" /></Link></div>
            </> : <p className="text-sm text-muted">Selecciona un trabajo para ver su resumen.</p>}
          </div>
      <aside className="jobs-quick-sidebar flex min-w-0 flex-col gap-4 self-start">
        <section className="jobs-quick-filters enter rounded-lg border bg-surface p-2.5" style={{ "--i": 1 } as React.CSSProperties}>
          <h3 className="px-1.5 pt-1 pb-2.5 text-[16px] font-medium">Filtros rápidos</h3>
          {FILTERS.filter((f) => !f.hidden || f.k === filter).map((f) => (
            <button
              key={f.k}
              onClick={() => {
                Object.values(collapseTimers.current).forEach(clearTimeout);
                setExpandedGroups(f.k === "todos" ? [] : ["late", "next", "waiting", "closed"]);
                setFilter(f.k);
              }}
              aria-pressed={filter === f.k}
              className={cn("row flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-left text-[15px]", filter === f.k ? "bg-line text-fg" : "text-fg-2")}
            >
              {cloneElement(f.icon as ReactElement<{ style?: CSSProperties }>, { style: { color: filterColor(f.k) } })}
              <span className="flex-1">
                {f.label}
                {f.sub && <span className="ml-1.5 text-[12px] text-muted">{f.sub}</span>}
              </span>
              <span style={{ color: filterColor(f.k) }} className={cn("text-sm tabular-nums", filter === f.k ? "font-medium text-fg" : "text-muted", (f.k === "tomar" || f.k === "cobrar") && "font-semibold")}>{count[f.k]}</span>
            </button>
          ))}
        </section>
        <section className="enter rounded-lg border bg-surface px-4 pt-3 pb-4" style={{ "--i": 2 } as React.CSSProperties}>
          <h3 className="pb-3 text-[16px] font-medium">Prioridad</h3>
          <div className="grid grid-cols-3 gap-2">
            {(["normal", "alta", "urgente"] as Urgency[]).map((u) => {
              const on = prio.includes(u);
              const n = rows.filter((r) => test(r) && r.urgency === u).length;
              return (
                <button
                  key={u}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setPrio((p) => (on ? p.filter((x) => x !== u) : [...p, u]))}
                  title={`${n} ${n === 1 ? "trabajo" : "trabajos"}`}
                  className={cn("urgency-label press inline-flex h-9 items-center justify-center gap-2 rounded-lg border px-3 text-[13px] font-medium whitespace-nowrap transition-colors", on ? "border-border-strong bg-hover" : "border-transparent text-muted")}
                >
                  <Prioridad u={u} />
                </button>
              );
            })}
          </div>
        </section>

        <DeliveryCalendar rows={rows} />
      </aside>
        </div>
      </div>



    </div>
  );
}
