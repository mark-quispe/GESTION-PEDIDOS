"use client";
import { PaymentReceipt, ReceiptViewer } from "./payment-receipt";
import { Segmented } from "@/components/ui/segmented";

import { DesignPage } from "@/components/admin/design-page";
import { useHoverPriority } from "@/lib/use-hover-priority";
import { DialogContent, DialogRoot } from "@/components/ui/dialog";
import { DatePicker } from "@/components/ui/date-picker";
import "../jobs/payment-skin.css";
import "./payments-board.css";
import { useEntryStagger } from "@/lib/use-entry-stagger";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSyncExternalStore, useRef, useOptimistic, useState, useTransition } from "react";
import {
  ReceiptText,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  X,
  ChevronDown,
  Search,
  SlidersHorizontal,
  Minus,
} from "lucide-react";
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
type Filter = "todos" | PaymentMethod | "revisar" | "precios" | "conComprobante" | "sinComprobante";
type Change = {
  id: string;
  jobId: string | null;
  at: string;
  who: string | null;
  summary: string | null;
  code: string;
  client: string;
};

const wideQuery = "(min-width:1180px)";
function watchWidth(callback: () => void) {
  const query = window.matchMedia(wideQuery);
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}
const normalize = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
export function PaymentsBoard({
  rows,
  changes,
  period,
  day,
  from,
  to,
  today,
  initialFilter,
  demo,
}: {
  rows: PaymentRow[];
  changes: Change[];
  period: Period;
  day: string;
  from: string;
  to: string;
  today: string;
  initialFilter: Filter;
  demo: boolean;
}) {
  const boardRef = useRef<HTMLDivElement>(null);

  useEntryStagger(
    boardRef,
    ".pay-kpi, .pay-ledger, .pay-row, .pay-detail, .pay-event",
    ".pay-summary, .pay-ledger, .pay-detail",
  );
  useHoverPriority(boardRef, ".pay-kpi, .pay-ledger, .pay-detail");
  useHoverPriority(boardRef, ".pay-control, .pay-row, .pay-event");
  const wide = useSyncExternalStore(
    watchWidth,
    () => window.matchMedia(wideQuery).matches,
    () => false,
  );
  const [query, setQuery] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const term = normalize(query.trim());
  const matches = (values: (string | null)[]) => !term || values.some((v) => v && normalize(v).includes(term));
  const router = useRouter();
  const [periodSelection, setPeriodSelection] = useState({ source: period, value: period });
  if (periodSelection.source !== period) {
    setPeriodSelection({ source: period, value: period });
  }
  const displayPeriod = periodSelection.value;
  const [filters, setFilters] = useState<Filter[]>(initialFilter === "todos" ? [] : [initialFilter]);
  const selectedMethods = METHODS.filter((method) => filters.includes(method));
  const pricesOnly = filters.includes("precios") && filters.length === 1;
  const toggleFilter = (value: Filter) =>
    setFilters((current) => {
      if (value === "todos") return [];
      if (current.includes(value)) return current.filter((item) => item !== value);
      if (value === "conComprobante" || value === "sinComprobante") {
        return [...current.filter((item) => item !== "conComprobante" && item !== "sinComprobante"), value];
      }
      return [...current, value];
    });
  const [selId, setSelId] = useState<string | null>();
  const [, start] = useTransition();
  const [savingReview, startReview] = useTransition();
  const [reviewed, setOptimistic] = useOptimistic(
    Object.fromEntries(rows.map((r) => [r.id, !!r.reviewedAt])) as Record<string, boolean>,
    (s, patch: Record<string, boolean>) => ({ ...s, ...patch }),
  );

  const go = (p: Period, d: string) => router.push(`/pagos?p=${p}&d=${d}`);
  const step = (dir: 1 | -1) => {
    if (period === "dia") return go(period, addDays(day, dir));
    if (period === "semana") return go(period, addDays(day, 7 * dir));
    const d = new Date(`${day.slice(0, 8)}01T12:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() + dir);
    go(period, d.toISOString().slice(0, 10));
  };
  const mon = (d: string) =>
    new Intl.DateTimeFormat("es-PE", { month: "short", timeZone: "UTC" })
      .format(new Date(`${d}T12:00:00Z`))
      .replace(".", "")
      .toLowerCase();
  const label =
    period === "dia"
      ? `${dayLabel(day)} ${mon(day)}`
      : period === "semana"
        ? `${dayMonth(`${from}T12:00:00-05:00`)} – ${dayMonth(`${addDays(to, -1)}T12:00:00-05:00`)}`
        : new Intl.DateTimeFormat("es-PE", { month: "long", year: "numeric", timeZone: "UTC" })
            .format(new Date(`${from}T12:00:00Z`))
            .toLowerCase();

  const live = rows.filter((r) => !r.voidedAt);
  const done = live.filter((r) => reviewed[r.id]).length;
  const signed = (r: PaymentRow) => (r.kind === "devolucion" ? -r.amount : r.amount);
  const toReview = round2(live.filter((r) => !reviewed[r.id]).reduce((a, r) => a + signed(r), 0));
  const net = round2(live.reduce((a, r) => a + signed(r), 0));
  const visible = rows.filter(
    (r) =>
      !pricesOnly &&
      matches([r.client, r.code, r.jobTitle, r.operationNumber]) &&
      (!selectedMethods.length || selectedMethods.includes(r.method)) &&
      (!filters.includes("conComprobante") || !!r.receiptLink) &&
      (!filters.includes("sinComprobante") || !r.receiptLink) &&
      (!filters.includes("revisar") || (!reviewed[r.id] && !r.voidedAt)),
  );
  const split = wide && selId !== null && !pricesOnly && rows.length > 0;
  const sel = visible.find((r) => r.id === selId) ?? (split ? visible.at(-1) : null);

  const reviewable = visible.filter((r) => !r.voidedAt);
  const checkedCount = reviewable.filter((r) => reviewed[r.id]).length;
  const allChecked = reviewable.length > 0 && checkedCount === reviewable.length;
  const selectLabel = allChecked ? "Desmarcar todo" : "Seleccionar todo";

  function review(targets: PaymentRow[], value: boolean) {
    const ids = targets.filter((r) => !r.voidedAt && reviewed[r.id] !== value).map((r) => r.id);
    if (!ids.length || savingReview) return;
    startReview(async () => {
      setOptimistic(Object.fromEntries(ids.map((id) => [id, value])));
      try {
        const result = await setReviewed(ids, value);
        if (!result.ok) toast.error(result.error);
      } catch {
        toast.error("No se pudo guardar la revisión. Vuelve a intentarlo.");
        router.refresh();
      }
    });
  }
  const toggle = (r: PaymentRow) => review([r], !reviewed[r.id]);

  const received = round2(live.filter((r) => r.kind === "pago").reduce((sum, r) => sum + r.amount, 0));
  const refunds = live.filter((r) => r.kind === "devolucion");
  const progress = live.length ? Math.round((done / live.length) * 100) : 0;
  const filterOptions: [Filter, string][] = [
    ["todos", "Todos"],
    ...METHODS.map((m): [Filter, string] => [m, METHOD_LABEL[m]]),
    ["revisar", "Por revisar"],
    ["conComprobante", "Con comprobante"],
    ["sinComprobante", "Sin comprobante"],
    ["precios", "Precios cambiados (" + changes.length + ")"],
  ];
  const results = changes.filter((c) => matches([c.client, c.code, c.summary, c.who]));
  const title = period === "dia" ? "Neto del día" : period === "semana" ? "Neto de la semana" : "Neto del mes";
  const dateControls = (
    <>
      <Segmented<Period>
        className="pay-period-selector"
        label="Periodo"
        value={displayPeriod}
        onChange={(next) => {
          if (next !== displayPeriod) {
            setPeriodSelection({ source: period, value: next });
            start(() => go(next, day));
          }
        }}
        options={[
          { value: "dia", label: "Día" },
          { value: "semana", label: "Semana" },
          { value: "mes", label: "Mes" },
        ]}
      />
      <div className="pay-navigate">
        <button type="button" aria-label="Anterior" onClick={() => step(-1)}>
          <ChevronLeft size={17} />
        </button>
        <span aria-live="polite">{label}</span>
        <button type="button" aria-label="Siguiente" onClick={() => step(1)} disabled={period === "dia" && day >= today}>
          <ChevronRight size={17} />
        </button>
      </div>
      {day !== today && (
        <button type="button" className="pay-control" onClick={() => go(period, todayLima())}>
          Hoy
        </button>
      )}
      {!demo && (
        <a
          href={`/api/export?tablas=pagos&desde=${from}&hasta=${addDays(to, -1)}`}
          title="Exportar pagos vigentes del periodo"
          className="pay-control pay-export"
        >
          <Download size={16} />
          Exportar
        </a>
      )}
    </>
  );

  return (
    <div ref={boardRef} className="payments-board">
      <DesignPage title="Pagos" actions={dateControls}>
        <section className="design-card pay-summary" aria-label="Resumen del periodo">
          <div className="pay-kpi">
            <span>{title}</span>
            <strong>{formatMoney(net)}</strong>
            <small>Después de devoluciones</small>
          </div>
          <div className="pay-kpi">
            <span>Pagos recibidos</span>
            <strong>{formatMoney(received)}</strong>
            <small>
              {live.length - refunds.length === 1 ? "1 pago" : live.length - refunds.length + " pagos"} ·{" "}
              {rows.length - live.length === 1 ? "1 anulado" : rows.length - live.length + " anulados"}
            </small>
          </div>
          <div className="pay-kpi">
            <span>Devoluciones</span>
            <strong>{formatMoney(received - net)}</strong>
            <small>{refunds.length === 1 ? "1 devolución" : refunds.length + " devoluciones"}</small>
          </div>
          <div className="pay-kpi">
            <span>Por revisar</span>
            <strong className={done < live.length ? "text-warning" : ""}>{formatMoney(toReview)}</strong>
            <small>
              {done} de {live.length} revisados{" "}
              <progress aria-label="Movimientos revisados" value={done} max={live.length || 1} title={progress + " %"} />
            </small>
          </div>
        </section>
        <div className="pay-workspace" data-split={split}>
          <section className="design-card pay-ledger">
            <div className="pay-tools">
              <h2>
                {pricesOnly ? "Cambios de precio" : "Movimientos"}{" "}
                <span aria-live="polite">{pricesOnly ? results.length : visible.length}</span>
              </h2>
              <label className="pay-search">
                <Search size={16} />
                <input
                  aria-label="Buscar por cliente, trabajo u operación"
                  placeholder="Cliente, trabajo u operación"
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </label>
              <button
                type="button"
                aria-expanded={showFilters}
                aria-controls="payment-filters"
                className="pay-control fog-button"
                onClick={() => setShowFilters(!showFilters)}
              >
                <SlidersHorizontal size={15} /> Filtros rápidos {filters.length > 0 && <span>{filters.length}</span>}
                <ChevronDown size={15} />
              </button>
            </div>
            <div
              id="payment-filters"
              className="pay-filters"
              role="group"
              aria-label="Filtros rápidos"
              hidden={!showFilters}
            >
              {filterOptions.map(([key, text]) => {
                const active = key === "todos" ? !filters.length : filters.includes(key);
                return (
                  <button type="button" key={key} aria-pressed={active} onClick={() => toggleFilter(key)}>
                    {active && <Check size={14} />}
                    {text}
                  </button>
                );
              })}
            </div>
            {!showFilters && filters.length > 0 && (
              <div className="pay-filters">
                {filterOptions
                  .filter(([k]) => filters.includes(k))
                  .map(([k, l]) => (
                    <button key={k} type="button" aria-label={"Quitar filtro " + l} onClick={() => toggleFilter(k)}>
                      {l}
                      <X size={14} />
                    </button>
                  ))}
              </div>
            )}
            {filters.includes("precios") && (
              <div className="pay-changes">
                {!pricesOnly && <h3>Cambios de precio</h3>}
                {results.length === 0 && (
                  <p className="pay-empty">Sin cambios de precio {term ? "para esta búsqueda" : "en este periodo"}.</p>
                )}
                {results.map((c) => (
                  <Link key={c.id} href={"/trabajos/" + c.code} className="pay-row pay-change">
                    <span>
                      {dayMonth(c.at)}
                      <small>{timeLima(c.at)}</small>
                    </span>
                    <span>
                      {c.client}
                      <small>
                        {c.code} · {c.who}
                      </small>
                    </span>
                    <span>{c.summary}</span>
                  </Link>
                ))}
              </div>
            )}
            {!pricesOnly &&
              (visible.length === 0 ? (
                <div className="pay-empty">
                  <ReceiptText size={26} strokeWidth={1.5} />
                  <strong>{rows.length ? "Sin coincidencias" : "Sin movimientos en este periodo"}</strong>
                  {rows.length ? (
                    <button
                      className="pay-control"
                      onClick={() => {
                        setQuery("");
                        setFilters([]);
                      }}
                    >
                      Limpiar búsqueda y filtros
                    </button>
                  ) : (
                    period !== "mes" && (
                      <button className="pay-control" onClick={() => go("mes", day)}>
                        Ver el mes
                      </button>
                    )
                  )}
                </div>
              ) : (
                <>
                  <div className="pay-grid pay-columns">
                    <button
                      type="button"
                      className="pay-all"
                      role="checkbox"
                      aria-checked={allChecked ? true : checkedCount ? "mixed" : false}
                      aria-label={selectLabel}
                      disabled={savingReview || !reviewable.length}
                      onClick={() => review(reviewable, !allChecked)}
                    >
                      <span className="pay-check">
                        {allChecked ? <Check size={14} strokeWidth={2.4} /> : checkedCount > 0 ? <Minus size={14} /> : null}
                      </span>
                      <span>{selectLabel}</span>
                      <span className="pay-counter">
                        {checkedCount} de {reviewable.length}
                      </span>
                    </button>
                    <span className="pay-method">Medio y operación</span>
                    <span>Monto</span>
                  </div>
                  <div className="pay-list" aria-busy={savingReview}>
                    {visible.map((r) => {
                      const refund = r.kind === "devolucion";
                      const voided = !!r.voidedAt;
                      const on = !!reviewed[r.id];
                      const stamp = period === "dia" ? timeLima(r.paidAt) : dayMonth(r.paidAt);
                      const selected = sel?.id === r.id;
                      return (
                        <div key={r.id} className="pay-row pay-movement" data-selected={selected} data-void={voided}>
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={on}
                            aria-label={(on ? "Quitar revisado" : "Marcar revisado") + " · " + r.client + " · " + r.code}
                            disabled={voided || savingReview}
                            onClick={() => toggle(r)}
                            className="pay-grid pay-toggle"
                          >
                            <span className="pay-check">{on && <Check size={14} strokeWidth={2.4} />}</span>
                            <span className="pay-when">{stamp}</span>
                            <span className="pay-who">
                              <span className="pay-client">{r.client}</span>
                              <small>
                                {r.code} · {r.createdBy ?? "—"}
                              </small>
                              <small className="pay-compact">
                                {stamp} · {METHOD_LABEL[r.method]}
                                {r.operationNumber && " · " + r.operationNumber}
                              </small>
                              {voided ? (
                                <small>Anulado</small>
                              ) : refund ? (
                                <small className="text-danger">
                                  Devolución{r.reason && " · " + refundReasonText(r.reason)}
                                </small>
                              ) : (
                                r.label?.startsWith("extra") && <small className="text-warning">{r.label}</small>
                              )}
                            </span>
                            <span className="pay-method">
                              <i style={{ background: "var(--pay-" + r.method + ")" }} />
                              {METHOD_LABEL[r.method]}
                              <small>{r.operationNumber ?? "—"}</small>
                            </span>
                            <span className={cn("pay-amount", refund && !voided && "text-danger")}>
                              {refund ? "− " : ""}
                              {formatMoney(r.amount)}
                            </span>
                          </button>
                          {!demo && r.receiptLink && <ReceiptViewer payment={r} compact />}
                          <button
                            type="button"
                            className="pay-open"
                            title="Ver detalle"
                            aria-label={"Ver detalle · " + r.client + " · " + r.code}
                            aria-pressed={selected}
                            onClick={(e) => {
                              opener.current = e.currentTarget;
                              setSelId(r.id);
                            }}
                          >
                            <ChevronRight size={17} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                  <p className="pay-caption">Pulsa una fila para marcarla como revisada. La flecha abre el detalle.</p>
                </>
              ))}
          </section>
          {split && !sel && (
            <aside className="design-card pay-breakdown">
              <h2>Neto por medio de pago</h2>
              <dl>
                {METHODS.map((method) => (
                  <div className="pay-line" key={method}>
                    <dt>
                      <i style={{ background: "var(--pay-" + method + ")" }} />
                      {METHOD_LABEL[method]}
                    </dt>
                    <dd>
                      {formatMoney(live.filter((r) => r.method === method).reduce((total, r) => total + signed(r), 0))}
                    </dd>
                  </div>
                ))}
              </dl>
            </aside>
          )}
          {sel && (
            <Detail
              key={sel.id}
              r={sel}
              wide={wide}
              reviewed={!!reviewed[sel.id]}
              onClose={() => {
                setSelId(null);
                opener.current?.focus({ preventScroll: true });
              }}
              savingReview={savingReview}
              onToggle={() => toggle(sel)}
            />
          )}
        </div>
      </DesignPage>
    </div>
  );
}
function Detail({
  r,
  wide,
  reviewed,
  onClose,
  onToggle,
  savingReview,
}: {
  r: PaymentRow;
  wide: boolean;
  reviewed: boolean;
  onClose: () => void;
  onToggle: () => void;
  savingReview: boolean;
}) {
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

  const title = mode === "corregir" ? "Corregir pago" : refund ? "Detalle de la devolución" : "Detalle del pago";
  const footer =
    mode === "ver" ? (
      r.voidedAt ? null : (
        <>
          <button type="button" className="pay-control text-danger" onClick={() => setVoiding(true)}>
            Anular
          </button>
          <button type="button" className="pay-control" onClick={() => setMode("corregir")}>
            Corregir
          </button>
        </>
      )
    ) : (
      <>
        <button type="button" className="pay-control" disabled={pending} onClick={() => setMode("ver")}>
          Cancelar
        </button>
        <button type="button" className="pay-control pay-save" onClick={save} disabled={pending || reason.trim().length < 3}>
          Guardar corrección
        </button>
      </>
    );
  const body =
    mode === "corregir" ? (
      <div className="pay-form">
        <p className="text-[13px] text-muted">
          <Link href={`/trabajos/${r.code}`} className="text-fg">
            {r.code} · {r.client}
          </Link>
          . El valor anterior queda guardado en el historial.
        </p>
        <div className="grid grid-cols-2 gap-3 pay-fields">
          <Field
            label="Monto"
            aside={<span className="text-[13px] text-faint">antes {formatMoney(r.amount)}</span>}
            className="col-span-2"
          >
            <Stepper label="Monto" value={amount} prefix="S/" step={1} decimals={2} onChange={setAmount} />
          </Field>
          <div className="pay-date">
            Fecha
            <DatePicker value={date} onChange={setDate} today={todayLima()} label="Fecha del movimiento" />
          </div>
          <Field label="N° de operación">
            <Input value={op} onChange={(e) => setOp(e.target.value)} />
          </Field>
        </div>
        <Field label="Medio">
          <Choice
            label="Medio"
            value={method}
            onChange={setMethod}
            cols={2}
            options={METHODS.map((m) => ({ value: m, label: METHOD_LABEL[m] }))}
            size="md"
          />
        </Field>
        {delta !== 0 && (
          <p className="rounded-md border border-warning-line bg-warning-soft px-3 py-2 text-xs">
            <span className="text-warning">Cambia lo pendiente del trabajo.</span> {r.code} quedaría con{" "}
            {newPending >= 0 ? `${formatMoney(newPending)} pendientes` : `${formatMoney(-newPending)} pagados de más`}.
          </p>
        )}
        <Field label="Motivo de la corrección · obligatorio">
          <Textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="En Yape figura otro monto…"
            className="min-h-16"
          />
        </Field>
      </div>
    ) : (
      <div className="pay-info">
        <div>
          <div className="pay-line">
            <span>
              <i style={{ background: "var(--pay-" + r.method + ")" }} />
              {METHOD_LABEL[r.method]}
            </span>
            {r.voidedAt ? (
              <span>Anulado</span>
            ) : (
              <button
                type="button"
                onClick={onToggle}
                disabled={savingReview}
                aria-pressed={reviewed}
                className={cn("pay-review", reviewed ? "text-success" : "text-warning")}
              >
                {reviewed && <Check size={14} />}
                {reviewed ? "Revisado" : "Por revisar"}
              </button>
            )}
          </div>
          <p className={cn("pay-sum", refund && "text-danger", r.voidedAt && "line-through")}>
            {refund ? "− " : ""}
            {formatMoney(r.amount)}
          </p>
          <p>
            {r.client} ·{" "}
            <Link className="hover:underline" href={"/trabajos/" + r.code}>
              {r.code} ↗
            </Link>
          </p>
          <p className="text-muted text-[13px]">{r.jobTitle}</p>
          {refund && r.reason && <p className="text-muted text-[13px]">{refundReasonText(r.reason)}</p>}
        </div>
        <dl className="pay-data">
          <Item
            k="Fecha y hora"
            v={`${dayLabel(dayKey(r.paidAt))} ${new Intl.DateTimeFormat("es-PE", { month: "short", timeZone: "America/Lima" }).format(new Date(r.paidAt)).replace(".", "").toLowerCase()} · ${timeLima(r.paidAt)}`}
          />
          <Item k="N° de operación" v={r.operationNumber ?? "—"} />
          <Item k="Tipo" v={r.label ?? (refund ? "Devolución" : "Pago")} />
          <Item k="Registró" v={r.createdBy ?? "—"} />
          <Item
            k="Pendiente del trabajo"
            v={r.jobPending > 0 ? formatMoney(r.jobPending) : `${formatMoney(0)} · pagado`}
            tone={r.jobPending > 0 ? "text-warning" : "text-success"}
          />
          <Item k="Precio" v={formatMoney(r.jobTotal)} />
        </dl>
        {r.voidedAt && (
          <p className="rounded-md bg-hover px-3 py-2 text-xs text-muted">
            Anulado por {r.voidedBy} · {dayMonth(r.voidedAt)} · «{r.voidReason}»
          </p>
        )}

        <PaymentReceipt payment={r} />
        <div>
          <h3>Historial del pago</h3>
          <div className="pay-history text-[13px]">
            <div className="pay-event">
              <span className="mt-1.5 size-[7px] rounded-full bg-faint" />
              <span>
                Registrado por <b className="font-medium">{r.createdBy ?? "—"}</b>
                <br />
                <span className="text-[13px] text-muted">{when(r.createdAt)}</span>
              </span>
            </div>
            {r.history.map((h, i) => (
              <HistoryLine key={i} h={h} when={when} />
            ))}
          </div>
        </div>
      </div>
    );
  return (
    <>
      {wide ? (
        <aside className="design-card pay-detail" data-editing={mode === "corregir"}>
          <header className="pay-line">
            <h2>{title}</h2>
            <button type="button" aria-label="Cerrar" className="pay-close" onClick={onClose}>
              <X size={17} />
            </button>
          </header>
          <div className="pay-body">{body}</div>
          {footer && <footer>{footer}</footer>}
        </aside>
      ) : (
        <DialogRoot
          open
          onOpenChange={(open) => {
            if (!open) onClose();
          }}
        >
          <DialogContent title={title} className="payment-skin pay-modal" footer={footer}>
            {body}
          </DialogContent>
        </DialogRoot>
      )}
      <VoidPaymentDialog
        payment={voiding ? { id: r.id, amount: r.amount, label: refund ? "Devolución" : "Pago" } : null}
        onClose={() => setVoiding(false)}
      />
    </>
  );
}
function HistoryLine({
  h,
  when,
}: {
  h: { at: string; who: string | null; summary: string };
  when: (iso: string) => string;
}) {
  const tone =
    h.summary.includes("revisado") && !h.summary.includes("quitó")
      ? "bg-success"
      : h.summary.includes("anuló")
        ? "bg-danger"
        : "bg-faint";
  return (
    <div className="pay-event">
      <span className={cn("mt-1.5 size-[7px] rounded-full", tone)} />
      <span>
        <b className="font-medium">{h.who ?? "—"}</b> {h.summary}
        <br />
        <span className="text-[13px] text-muted">{when(h.at)}</span>
      </span>
    </div>
  );
}

function Item({ k, v, tone }: { k: string; v: string; tone?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[13px] text-muted">{k}</dt>
      <dd className={cn("mt-1 text-sm", tone)}>{v}</dd>
    </div>
  );
}
