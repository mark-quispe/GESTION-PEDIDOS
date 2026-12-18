"use client";
import { Segmented } from "@/components/ui/segmented";

import "../jobs/payment-skin.css";
import "./payments-board.css";
import { useEntryStagger } from "@/lib/use-entry-stagger";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useOptimistic, useState, useTransition } from "react";
import { ReceiptText, Check, ChevronLeft, ChevronRight, Download, X } from "lucide-react";
import { toast } from "sonner";
import { correctPayment, setReviewed } from "@/actions/payments";
import type { PaymentRow } from "@/lib/queries/payments";
import { METHOD_LABEL, METHODS, round2 } from "@/lib/domain";
import { addDays, dayKey, dayLabel, dayMonth, timeLima, todayLima } from "@/lib/dates";
import { refundReasonText } from "@/lib/validation/jobs";
import { cn, formatMoney } from "@/lib/utils";
import type { PaymentMethod } from "@/db/schema";
import { Field, Input, Textarea } from "@/components/ui/field";
import { Choice } from "@/components/ui/choice";
import { Stepper } from "@/components/ui/stepper";
import { VoidPaymentDialog } from "@/components/jobs/job-file-dialogs";

export type Period = "dia" | "semana" | "mes";
type Filter = "todos" | PaymentMethod | "revisar" | "precios";
type Change = { id: string; jobId: string | null; at: string; who: string | null; summary: string | null; code: string; client: string };

const GRID = "grid-cols-[22px_minmax(0,1fr)_auto] md:grid-cols-[26px_52px_minmax(0,1fr)_110px_110px]";
const smallBtn = "press inline-flex h-8 items-center gap-2 rounded-md border bg-surface px-3 text-[13px] font-medium whitespace-nowrap";

/** Pagos (RF-15, RF-16), igual al Design final «Pagos · revisar y ver detalle». */
export function PaymentsBoard({
  rows,
  changes,
  period,
  day,
  from,
  to,
  today,
  initialFilter,
}: {
  rows: PaymentRow[];
  changes: Change[];
  period: Period;
  day: string;
  from: string;
  to: string;
  today: string;
  initialFilter: Filter;
}) {
  const boardRef = useRef<HTMLDivElement>(null);
  useEntryStagger(boardRef, ".pay-kpi, .pay-list, .pay-row");
  useEffect(() => {
    const root = boardRef.current;
    if (!root) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let active: Element | null = null;
    let candidate: Element | null = null;
    const schedule = (target: EventTarget | null) => {
      const next = target instanceof Element ? target.closest(".pay-kpi, .pay-row, .pay-event, .pay-control") : null;
      const contained = next && root.contains(next) ? next : null;
      if (candidate === contained) return;
      candidate = contained;
      clearTimeout(timer);
      timer = setTimeout(() => {
        active?.removeAttribute("data-hover-priority");
        contained?.setAttribute("data-hover-priority", "");
        active = contained;
      }, 60);
    };
    const over = (event: PointerEvent) => { if (event.pointerType === "mouse") schedule(event.target); };
    const out = (event: PointerEvent) => { if (event.pointerType === "mouse") schedule(event.relatedTarget); };
    root.addEventListener("pointerover", over);
    root.addEventListener("pointerout", out);
    return () => {
      clearTimeout(timer);
      active?.removeAttribute("data-hover-priority");
      root.removeEventListener("pointerover", over);
      root.removeEventListener("pointerout", out);
    };
  }, []);
  const router = useRouter();
  const [periodSelection, setPeriodSelection] = useState({ source: period, value: period });
  if (periodSelection.source !== period) {
    setPeriodSelection({ source: period, value: period });
  }
  const displayPeriod = periodSelection.value;
  const [filters, setFilters] = useState<Filter[]>(initialFilter === "todos" ? [] : [initialFilter]);
  const selectedMethods = METHODS.filter((method) => filters.includes(method));
  const pricesOnly = filters.includes("precios") && filters.length === 1;
  const toggleFilter = (value: Filter) => setFilters((current) =>
    value === "todos" ? [] : current.includes(value) ? current.filter((item) => item !== value) : [...current, value],
  );
  const [selId, setSelId] = useState<string | null>(rows.at(-1)?.id ?? null);
  const [, start] = useTransition();
  const [reviewed, setOptimistic] = useOptimistic(
    Object.fromEntries(rows.map((r) => [r.id, !!r.reviewedAt])) as Record<string, boolean>,
    (s, p: { id: string; v: boolean }) => ({ ...s, [p.id]: p.v }),
  );

  const go = (p: Period, d: string) => router.push(`/pagos?p=${p}&d=${d}`);
  const step = (dir: 1 | -1) => {
    if (period === "dia") return go(period, addDays(day, dir));
    if (period === "semana") return go(period, addDays(day, 7 * dir));
    const d = new Date(`${day.slice(0, 8)}01T12:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() + dir);
    go(period, d.toISOString().slice(0, 10));
  };
  const mon = (d: string) => new Intl.DateTimeFormat("es-PE", { month: "short", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`)).replace(".", "").toLowerCase();
  const label =
    period === "dia"
      ? `${dayLabel(day)} ${mon(day)}`
      : period === "semana"
        ? `${dayMonth(`${from}T12:00:00-05:00`)} – ${dayMonth(`${addDays(to, -1)}T12:00:00-05:00`)}`
        : new Intl.DateTimeFormat("es-PE", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${from}T12:00:00Z`)).toLowerCase();

  const live = rows.filter((r) => !r.voidedAt);
  const done = live.filter((r) => reviewed[r.id]).length;
  const signed = (r: PaymentRow) => (r.kind === "devolucion" ? -r.amount : r.amount);
  const toReview = round2(live.filter((r) => !reviewed[r.id]).reduce((a, r) => a + signed(r), 0));
  const net = round2(live.reduce((a, r) => a + signed(r), 0));
  const visible = rows.filter((r) =>
    !pricesOnly &&
    (!selectedMethods.length || selectedMethods.includes(r.method)) &&
    (!filters.includes("revisar") || (!reviewed[r.id] && !r.voidedAt)),
  );
  const sel = rows.find((r) => r.id === selId) ?? null;

  const toggle = (r: PaymentRow) =>
    start(async () => {
      const v = !reviewed[r.id];
      setOptimistic({ id: r.id, v });
      const res = await setReviewed(r.id, v);
      if (!res.ok) toast.error(res.error);
      router.refresh();
    });

  return (
    <div ref={boardRef} className="payment-skin payments-board flex min-h-dvh min-w-0 flex-1">
      <section className="flex min-w-0 flex-1 flex-col gap-4 px-4 pt-4 pb-28 md:pt-[30px] md:pr-7 md:pb-7 md:pl-9">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>

            <h1 className="text-[30px] leading-tight font-semibold tracking-[-0.025em]">Pagos</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Segmented<Period> className="pay-period-selector" label="Periodo" value={displayPeriod} onChange={(next) => { if (next !== displayPeriod) {
                setPeriodSelection({ source: period, value: next });
                start(() => go(next, day));
              } }} options={[
              { value: "dia", label: "Día" },
              { value: "semana", label: "Semana" },
              { value: "mes", label: "Mes" },
            ]} />
            <button type="button" aria-label="Anterior" onClick={() => step(-1)} className="press grid size-[34px] place-items-center rounded-md border bg-surface">
              <ChevronLeft className="size-4" />
            </button>
            <span className="pay-period-date px-1 font-mono text-[13px] whitespace-nowrap">{label}</span>
            <button type="button" aria-label="Siguiente" onClick={() => step(1)} disabled={period === "dia" && day >= today} className="press grid size-[34px] place-items-center rounded-md border bg-surface disabled:opacity-40">
              <ChevronRight className="size-4" />
            </button>
            {day !== today && (
              <button type="button" onClick={() => go(period, todayLima())} className={smallBtn}>
                Hoy
              </button>
            )}
          </div>
        </header>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          <div className="payment-block pay-kpi min-w-0 border flex flex-col justify-between gap-3 bg-surface p-4 md:p-5">
            <p className="text-sm text-muted">Neto del {period === "dia" ? "día" : period === "semana" ? "periodo" : "mes"}</p>
            <p className="text-[22px] font-medium tracking-tight tabular-nums">{formatMoney(net)}</p>
          </div>
          <div className="payment-block pay-kpi min-w-0 border flex flex-col justify-between gap-3 bg-surface p-4 md:p-5">
            <p className="text-sm text-muted">Por revisar</p>
            <p className="text-[22px] font-medium tracking-tight text-warning tabular-nums">{formatMoney(toReview)}</p>
          </div>
          <div className="col-span-2 payment-block pay-kpi min-w-0 border flex flex-col justify-between gap-3 bg-surface p-4 md:p-5 lg:col-span-1">
            <p className="flex flex-wrap justify-between gap-1 text-sm text-muted">Pagos revisados <span className="font-medium text-fg tabular-nums">{done} de {live.length}</span></p>
            <div className="mb-2 h-1.5 overflow-hidden rounded-full bg-line">
              <div className="h-full rounded-full bg-success motion-safe:transition-[width]" style={{ width: `${live.length ? (done / live.length) * 100 : 0}%` }} />
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <details className="pay-quick-filters min-w-0 flex-1">
            <summary className="pay-control inline-flex min-h-10 cursor-pointer list-none items-center gap-2 rounded-lg border bg-surface px-3 text-[13px] font-medium">
              Filtros rápidos
              <span className="text-muted">{filters.length ? filters.length + " activos" : "Todos"}</span>
              <ChevronRight aria-hidden="true" className="size-3.5 transition-transform" />
            </summary>
            <div role="group" aria-label="Filtros rápidos" className="flex flex-wrap gap-2 pt-3 pb-1">
            {(
              [
                ["todos", "Todos"],
                ...METHODS.map((m) => [m, METHOD_LABEL[m]] as const),
                ["revisar", "Por revisar"],
                ["precios", `Precios cambiados${changes.length ? ` ${changes.length}` : ""}`],
              ] as [Filter, string][]
            ).map(([k, l]) => (
              <button
                key={k}
                type="button"
                aria-pressed={k === "todos" ? !filters.length : filters.includes(k)}
                onClick={() => toggleFilter(k)}
                className={cn("press min-h-9 rounded-lg border px-3 text-[13px] transition-colors duration-150", (k === "todos" ? !filters.length : filters.includes(k)) ? "border-fg bg-fg text-bg" : "border-border text-muted hover-fine:hover:text-fg")}
              >
                {l}
              </button>
            ))}
            </div>
          </details>
          <a href={`/api/export?tabla=pagos&desde=${from}&hasta=${addDays(to, -1)}`} className={cn(smallBtn, "pay-control")}>
            <Download className="size-3.5" /> Exportar
          </a>
        </div>

        {filters.includes("precios") && (
          <div className="payment-block pay-list min-w-0 border bg-surface">
            {changes.length === 0 && <p className="px-4 py-8 text-center text-[13px] text-faint">Sin cambios de precio en este periodo.</p>}
            {changes.map((c) => (
              <Link key={c.id} href={`/trabajos/${c.code}`} className="pay-row row grid grid-cols-[minmax(0,0.8fr)_minmax(0,0.8fr)_minmax(0,2fr)] gap-3 border-t border-line px-4 py-2.5 text-[13px] first:border-t-0">
                <span className="font-mono text-xs text-muted">
                  {dayMonth(c.at)} {timeLima(c.at)}
                </span>
                <span className="font-mono text-xs">{c.code}</span>
                <span className="min-w-0">
                  <span className="text-muted">{c.who} </span>
                  {c.summary}
                  <span className="block text-xs text-faint">{c.client}</span>
                </span>
              </Link>
            ))}
          </div>
        )}
        {!pricesOnly && (<div className="payment-block pay-list min-w-0 border bg-surface">
            <div className={cn("grid gap-3 bg-bg px-4 py-3 font-medium text-[11px] text-muted", GRID)}>
              <span />
              <span className="hidden md:block">{period === "dia" ? "Hora" : "Fecha"}</span>
              <span>Cliente · trabajo</span>
              <span className="hidden md:block">Medio · operación</span>
              <span className="text-right">Monto</span>
            </div>
            {visible.length === 0 && <p className="border-t border-line px-4 py-8 text-center text-[13px] text-faint">{rows.length ? "Nada con este filtro." : "Sin pagos en este periodo."}</p>}
            {visible.map((r) => {
              const refund = r.kind === "devolucion";
              const voided = !!r.voidedAt;
              const on = !!reviewed[r.id];
              return (
                <div
                  key={r.id}
                  onClick={() => setSelId(r.id)}
                  className={cn(
                    "pay-row row grid cursor-pointer items-center gap-3 border-t border-line px-4 py-4",
                    GRID,
                    selId === r.id && "bg-hover",
                    voided && "bg-hover/70 opacity-60",
                  )}
                >
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    aria-label={on ? "Quitar revisado" : "Marcar revisado"}
                    disabled={voided}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggle(r);
                    }}
                    className={cn("check grid size-[18px] place-items-center rounded-[4px] border transition-colors duration-150", on ? "border-success/50 bg-success/12" : "border-[#4a4a4a]")}
                  >
                    {on && <Check className="check-mark size-[13px] text-success" strokeWidth={2.4} />}
                  </button>
                  <span className="hidden font-mono text-[13px] text-muted md:block">{period === "dia" ? timeLima(r.paidAt) : dayMonth(r.paidAt)}</span>
                  <span className={cn("min-w-0", voided && "line-through")}>
                    <span className="block truncate text-sm">
                      <button type="button" className="text-left text-[15px] font-medium hover:underline" onClick={() => setSelId(r.id)}>{r.client}</button>
                      {refund && <span className="ml-1.5 text-xs text-danger">Devolución</span>}
                      {r.label?.startsWith("extra") && <span className="ml-1.5 text-xs text-warning">{r.label}</span>}
                    </span>
                    <span className="font-mono text-[11px] text-muted">
                      {r.code} · {r.createdBy ?? "—"}
                    </span>
                    {refund && r.reason && (
                      <span className="mt-0.5 block text-xs text-muted">
                        Motivo: <span className="text-fg">{refundReasonText(r.reason)}</span>
                      </span>
                    )}
                  </span>
                  <span className="hidden text-[13px] md:block">
                    <span className="block">{METHOD_LABEL[r.method]}</span>
                    <span className="font-mono text-[11px] text-muted">{r.operationNumber ?? "—"}</span>
                  </span>
                  <span className={cn("text-right font-mono", voided ? "text-muted line-through" : refund ? "text-danger" : "text-fg")}>
                    {refund ? "− " : ""}
                    {formatMoney(r.amount)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
        <p className="text-xs text-faint">Marca la casilla cuando el pago aparece en tu app o en el banco. Si no cuadra, ábrelo y corrígelo.</p>
      </section>

      {sel && <Detail key={sel.id} r={sel} reviewed={!!reviewed[sel.id]} onClose={() => setSelId(null)} onToggle={() => toggle(sel)} />}
    </div>
  );
}

function Detail({ r, reviewed, onClose, onToggle }: { r: PaymentRow; reviewed: boolean; onClose: () => void; onToggle: () => void }) {
  const router = useRouter();
  const [mode, setMode] = useState<"ver" | "corregir">("ver");
  const [voiding, setVoiding] = useState(false);
  const [pending, start] = useTransition();
  const [amount, setAmount] = useState(r.amount);
  const [method, setMethod] = useState<PaymentMethod>(r.method);
  const [date, setDate] = useState(dayKey(r.paidAt));
  const [op, setOp] = useState(r.operationNumber ?? "");
  const [reason, setReason] = useState("");
  const refund = r.kind === "devolucion";
  const delta = round2((amount - r.amount) * (refund ? -1 : 1));
  const newPending = round2(r.jobPending - delta);
  const when = (iso: string) => `${dayKey(iso) === todayLima() ? "hoy" : dayMonth(iso)} ${timeLima(iso)}`;

  const save = () =>
    start(async () => {
      const res = await correctPayment({ paymentId: r.id, amount, method, paidDate: date, operationNumber: op, reason });
      if (!res.ok) return void toast.error(res.error);
      toast.success("Pago corregido. El valor anterior quedó en el historial.");
      setMode("ver");
      router.refresh();
    });

  return (
    <aside className="sheet fixed inset-y-0 right-0 z-40 flex w-full max-w-[420px] flex-col border-l bg-bg/96 shadow-[0_0_60px_rgba(0,0,0,0.4)] xl:sticky xl:top-0 xl:z-auto xl:h-dvh xl:shadow-none" data-state="open">
      <header className="flex items-center justify-between border-b border-line px-6 pt-[26px] pb-4">
        <div>

          <h2 className="text-base font-medium">{mode === "ver" ? (refund ? "Detalle de la devolución" : "Detalle del pago") : "Corregir pago"}</h2>
        </div>
        <button type="button" aria-label="Cerrar" onClick={onClose} className="press grid size-[34px] place-items-center rounded-md border bg-surface text-muted">
          <X className="size-4" />
        </button>
      </header>
      {mode === "ver" ? (
        <div className="scroll-thin flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-6 py-5">
          <div className="payment-block border bg-surface p-5">
            <p className="flex items-center justify-between">
              <span className="font-mono text-xs text-muted">
                {refund ? "Devolución" : "Pago"} · {METHOD_LABEL[r.method]}
              </span>
              <button
                type="button"
                onClick={onToggle}
                disabled={!!r.voidedAt}
                className={cn("press inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[13px]", reviewed ? "border-success-line text-success" : "border-warning-line text-warning")}
              >
                {reviewed ? (
                  <>
                    <Check className="size-3" strokeWidth={2.4} /> Revisado
                  </>
                ) : (
                  "Por revisar"
                )}
              </button>
            </p>
            <p className={cn("mt-2.5 mb-0.5 font-mono text-[34px] font-medium tracking-[-0.02em]", refund && "text-danger", r.voidedAt && "line-through")}>
              {refund ? "− " : ""}
              {formatMoney(r.amount)}
            </p>
            <p className="text-sm text-muted">
              <Link href={`/trabajos/${r.code}`} className="text-fg hover-fine:hover:underline">
                {r.code}
              </Link>{" "}
              · {r.client}
            </p>
          </div>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3.5 border-t border-line pt-4">
            <Item k="Fecha y hora" v={`${dayLabel(dayKey(r.paidAt))} ${new Intl.DateTimeFormat("es-PE", { month: "short", timeZone: "America/Lima" }).format(new Date(r.paidAt)).replace(".", "").toLowerCase()} · ${timeLima(r.paidAt)}`} />
            <Item k="N° de operación" v={r.operationNumber ?? "—"} mono />
            <Item k="Tipo" v={r.label ?? (refund ? "Devolución" : "Pago")} />
            <Item k="Registró" v={r.createdBy ?? "—"} />
            <Item k="Pendiente del trabajo" v={r.jobPending > 0 ? formatMoney(r.jobPending) : `${formatMoney(0)} · pagado`} mono tone={r.jobPending > 0 ? "text-warning" : "text-success"} />
            <Item k="Precio" v={formatMoney(r.jobTotal)} mono />
          </dl>
          {r.voidedAt && (
            <p className="rounded-md bg-hover px-3 py-2 text-xs text-muted">
              Anulado por {r.voidedBy} · {dayMonth(r.voidedAt)} · «{r.voidReason}»
            </p>
          )}
          <div className="flex items-center gap-3 rounded-xl border border-dashed bg-surface p-4">
            <ReceiptText aria-hidden="true" className="size-6 shrink-0 text-muted" />
            <div className="flex min-w-0 flex-col gap-1.5">
              {r.receiptLink ? (
                <>
                  <p className="truncate text-[13px]">captura-{r.operationNumber ?? r.code}.jpg</p>
                  <p className="font-mono text-[11px] text-muted">Drive · {r.code} / Pagos</p>
                  <a href={r.receiptLink} target="_blank" rel="noreferrer" className={cn(smallBtn, "mt-1.5 self-start")}>
                    Abrir
                  </a>
                </>
              ) : (
                <>
                  <p className="text-[13px] text-muted">Sin captura del comprobante</p>
                  <p className="font-mono text-[11px] text-faint">Drive · {r.code} / Pagos</p>
                </>
              )}
            </div>
          </div>
          <div className="payment-block flex flex-col gap-2.5 border bg-surface p-4">
            <h3 className="text-sm font-semibold">Historial del pago</h3>
            <div className="pay-history text-[13px]">
              <div className="pay-event">
              <span className="mt-1.5 size-[7px] rounded-full bg-faint" />
              <span>
                Registrado por <b className="font-medium">{r.createdBy ?? "—"}</b>
                <br />
                <span className="font-mono text-[11px] text-muted">{when(r.createdAt)}</span>
              </span>
              </div>
              {r.history.map((h, i) => (
                <HistoryLine key={i} h={h} when={when} />
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="scroll-thin flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 py-5">
          <p className="text-[13px] text-muted">
            <Link href={`/trabajos/${r.code}`} className="text-fg">
              {r.code} · {r.client}
            </Link>
            . El valor anterior queda guardado en el historial.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Monto" aside={<span className="font-mono text-[11px] text-faint">antes {formatMoney(r.amount)}</span>} className="col-span-2">
              <Stepper label="Monto" value={amount} prefix="S/" step={1} decimals={2} onChange={setAmount} />
            </Field>
            <Field label="Fecha">
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
            <Field label="N° de operación">
              <Input value={op} onChange={(e) => setOp(e.target.value)} className="font-mono" />
            </Field>
          </div>
          <Field label="Medio">
            <Choice label="Medio" value={method} onChange={setMethod} cols={2} options={METHODS.map((m) => ({ value: m, label: METHOD_LABEL[m] }))} size="sm" />
          </Field>
          {delta !== 0 && (
            <p className="rounded-md border border-warning-line bg-warning-soft px-3 py-2 text-xs">
              <span className="text-warning">Cambia lo pendiente del trabajo.</span> {r.code} quedaría con {newPending >= 0 ? `${formatMoney(newPending)} pendientes` : `${formatMoney(-newPending)} pagados de más`}.
            </p>
          )}
          <Field label="Motivo de la corrección · obligatorio">
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="En Yape figura otro monto…" className="min-h-16" />
          </Field>
        </div>
      )}
      <footer className="flex items-center gap-2 border-t border-line px-6 py-3.5">
        {mode === "ver" ? (
          !r.voidedAt && (
            <>
              <button type="button" onClick={() => setVoiding(true)} className="press inline-flex h-8 items-center rounded-md border border-danger/40 px-3 text-[13px] font-medium text-danger">
                Anular
              </button>
              <span className="flex-1" />
              <button type="button" onClick={() => setMode("corregir")} className="press rounded-lg bg-fg px-4 py-2 text-sm font-medium text-bg">
                Corregir
              </button>
            </>
          )
        ) : (
          <>
            <span className="flex-1" />
            <button type="button" onClick={() => setMode("ver")} className={smallBtn}>
              Cancelar
            </button>
            <button type="button" onClick={save} disabled={pending || reason.trim().length < 3} className="press inline-flex h-8 items-center rounded-md bg-primary px-3 text-[13px] font-medium text-on-primary disabled:opacity-45">
              Guardar corrección
            </button>
          </>
        )}
      </footer>
      <VoidPaymentDialog payment={voiding ? { id: r.id, amount: r.amount, label: refund ? "Devolución" : "Pago" } : null} onClose={() => setVoiding(false)} />
    </aside>
  );
}

function HistoryLine({ h, when }: { h: { at: string; who: string | null; summary: string }; when: (iso: string) => string }) {
  const tone = h.summary.includes("revisado") && !h.summary.includes("quitó") ? "bg-success" : h.summary.includes("anuló") ? "bg-danger" : "bg-faint";
  return (
    <div className="pay-event">
      <span className={cn("mt-1.5 size-[7px] rounded-full", tone)} />
      <span>
        <b className="font-medium">{h.who ?? "—"}</b> {h.summary}
        <br />
        <span className="font-mono text-[11px] text-muted">{when(h.at)}</span>
      </span>
    </div>
  );
}

function Item({ k, v, mono, tone }: { k: string; v: string; mono?: boolean; tone?: string }) {
  return (
    <div className="min-w-0">
      <dt className="font-mono text-[11px] text-muted">{k}</dt>
      <dd className={cn("mt-1 truncate text-sm", mono && "font-mono", tone)}>{v}</dd>
    </div>
  );
}
