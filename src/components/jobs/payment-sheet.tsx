"use client";
import { uploadReceipt } from "@/components/payments/upload-receipt";
import { receiptAccept, receiptError } from "@/lib/payment-receipt";
import { JobDialogSurface } from "./job-dialog-surface";

import "./payment-skin.css";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition, type ReactNode } from "react";
import { CalendarDays, CircleCheck, Undo2, Check, ChevronDown, CircleDollarSign, Coins, FileText, Hash, Info, MessageSquare, Paperclip, Search, UserRound, X } from "lucide-react";
import { toast } from "sonner";
import { flashField } from "@/lib/flash-field";
import * as D from "@radix-ui/react-dialog";
import { searchOpenJobs, type JobPick } from "@/actions/catalog";
import { getJobMoney, registerPayment, registerRefund, type JobMoney } from "@/actions/payments";
import { METHOD_LABEL, METHODS, PAY_STATE_LABEL, payState, round2 } from "@/lib/domain";
import { dayMonthNum, dueLabel, todayLima } from "@/lib/dates";
import { MethodIcon } from "@/components/ui/method-icon";
import { cn, formatMoney } from "@/lib/utils";
import { REFUND_REASON, type RefundInput } from "@/lib/validation/jobs";
import type { PaymentMethod } from "@/db/schema";
import { DialogRoot } from "@/components/ui/dialog";
import { Stepper } from "@/components/ui/stepper";
import { DropZone } from "@/components/ui/drop-zone";
import { DatePicker } from "@/components/ui/date-picker";

async function attachAfterRegistration(paymentId: string, file: File) {
  try {
    await uploadReceipt(paymentId, file);
    toast.success("Comprobante guardado en Drive.");
  } catch {
    toast.error("El movimiento quedó registrado sin comprobante. Adjunta el archivo desde Pagos.");
  }
}

/** Registrar pago (RF-14): ventana flotante (rediseño de Mark, 27/11). Desde la ficha, el trabajo ya viene elegido. */
export function PaymentSheet({ open, onOpenChange, jobId, driveReady }: { open: boolean; onOpenChange: (v: boolean) => void; jobId: string | null; driveReady: boolean | null }) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      {open && <PaymentForm initialJobId={jobId} close={() => onOpenChange(false)} driveReady={driveReady} />}
    </D.Root>
  );
}

function Block({ icon, title, opt, children, className }: { icon: ReactNode; title: string; opt?: boolean; children: ReactNode; className?: string }) {
  return (
    <section className={cn("payment-block rounded-xl border bg-surface px-4 py-4", className)}>
      <h3 className="mb-3 flex items-center gap-3 text-[16px] font-medium">
        <span className="text-muted [&>svg]:size-5">{icon}</span>
        {title}
        {opt && <span className="font-normal text-muted">(opcional)</span>}
      </h3>
      {children}
    </section>
  );
}

function PaymentForm({ initialJobId, close, driveReady }: { initialJobId: string | null; close: () => void; driveReady: boolean | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [jobId, setJobId] = useState(initialJobId);
  const [loaded, setMoney] = useState<JobMoney | null>(null);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(!initialJobId);
  const [hits, setHits] = useState<JobPick[]>([]);
  const [amount, setAmount] = useState(0);
  const [method, setMethod] = useState<PaymentMethod>("yape");
  const [day, setDay] = useState(todayLima());
  const [op, setOp] = useState("");
  const [note, setNote] = useState("");
  const [file, setFile] = useState<File | null>(null);

  useEffect(() => {
    if (!jobId) return;
    getJobMoney(jobId).then((m) => {
      setMoney(m);
      if (m) setAmount(m.pending);
    });
  }, [jobId]);

  const money = jobId && loaded?.id === jobId ? loaded : null;
  const settled = money !== null && money.pending <= 0;

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(async () => setHits(await searchOpenJobs(q)), 150);
    return () => clearTimeout(t);
  }, [q, open]);

  const save = () =>
    start(async () => {
      if (!jobId) return void toast.error("Elige el trabajo");
      if (!money) return void toast.error("Espera a que se cargue el saldo del trabajo.");
      if (settled) return void toast.error("Este trabajo ya está pagado. No tiene saldo pendiente.");
      const error = file && receiptError(file.type, file.size);
      if (error) return void toast.error(error);
      const r = await registerPayment({ jobId, amount, method, paidDate: day, operationNumber: op || undefined, note: note || undefined });
      if (!r.ok) return void toast.error(r.error);
      toast.success(r.data?.confirmed ? `Pago de ${formatMoney(amount)} registrado. Llegó al 50 %: el pedido pasó a Confirmado.` : `Pago de ${formatMoney(amount)} registrado.`);
      close();
      if (file && r.data) await attachAfterRegistration(r.data.paymentId, file);
      router.refresh();
    });

  const after = money ? round2(money.paid + amount) : 0;
  const afterState = money ? payState(money.total, after) : null;

  return (
    <D.Portal>
      <D.Overlay className="overlay fixed inset-0 z-50 bg-scrim backdrop-blur-[3px]" />
      <JobDialogSurface
        className="payment-skin modal fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-24px)] w-[calc(100vw-24px)] max-w-[1120px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border bg-side shadow-[0_30px_80px_rgba(0,0,0,0.5)] focus:outline-none [&_*]:leading-[normal]"
      >
        <header className="flex items-start justify-between gap-4 px-6 pt-5 pb-4">
          <div className="flex items-center gap-4">
            <span className="payment-heading-icon grid size-[60px] shrink-0 place-items-center rounded-2xl border border-info-line bg-info-soft">
              <Coins className="size-7 text-info" strokeWidth={1.6} />
            </span>
            <div>
              <D.Title className="text-[24px] font-semibold tracking-[-0.02em]">Registrar pago</D.Title>
              <D.Description className="mt-1 text-[15px] text-muted">Registra un abono o pago total de un trabajo.</D.Description>
            </div>
          </div>
          <D.Close aria-label="Cerrar" className="press grid size-11 place-items-center rounded-lg border bg-surface text-muted hover-fine:hover:text-fg">
            <X className="size-5" />
          </D.Close>
        </header>

        <div className="payment-layout scroll-thin grid min-h-0 flex-1 gap-5 overflow-y-auto px-5 pb-5 lg:grid-cols-[minmax(0,1fr)_310px]">
          <div className="flex min-w-0 flex-col gap-4">
            <Block icon={<FileText strokeWidth={1.6} />} title="Trabajo">
              <div data-field="payJob" className="relative rounded-lg">
                <label className="flex h-11 items-center gap-3 rounded-lg border bg-bg/60 px-3.5 focus-within:border-muted">
                  <Search className="size-[18px] text-muted" />
                  <input
                    autoFocus={!initialJobId}
                    value={open ? q : money ? `${money.code} · ${money.title}` : q}
                    onFocus={() => setOpen(true)}
                    onChange={(e) => {
                      setQ(e.target.value);
                      setOpen(true);
                    }}
                    placeholder="Buscar por código, nombre o cliente…"
                    aria-label="Buscar trabajo"
                    className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted"
                  />
                  <button type="button" aria-label="Abrir la lista" onClick={() => setOpen((v) => !v)} className="text-muted">
                    <ChevronDown className={cn("size-5 transition-transform duration-200", open && "rotate-180")} />
                  </button>
                </label>
                {open && (
                  <div className="payment-block payment-results pop-in absolute top-[calc(100%+6px)] right-0 left-0 z-10 max-h-64 origin-top overflow-y-auto rounded-xl border bg-surface shadow-[0_16px_40px_rgba(0,0,0,0.45)]">
                    {hits.map((h) => (
                      <button
                        key={h.id}
                        type="button"
                        onClick={() => {
                          setJobId(h.id);
                          setOpen(false);
                          setQ("");
                        }}
                        className={cn("row flex w-full items-center gap-3 px-3.5 py-2.5 text-left", h.id === jobId && "bg-hover")}
                      >
                        <span className="w-[72px] shrink-0 font-mono text-[12.5px] text-muted">{h.code}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm">{h.title}</span>
                          <span className="block truncate text-xs text-muted">{h.clientName}</span>
                        </span>
                        <span className="text-xs text-muted tabular-nums">{formatMoney(h.price)}</span>
                      </button>
                    ))}
                    {hits.length === 0 && <p className="px-3.5 py-3 text-[13px] text-faint">Escribe el código, el trabajo o el cliente.</p>}
                  </div>
                )}
              </div>
            </Block>

            <Block icon={<CircleDollarSign strokeWidth={1.6} />} title="Monto y medio de pago">
              {settled && (
                <p role="status" className="mb-4 flex items-start gap-2.5 rounded-xl border border-success-line bg-success-soft px-4 py-3 text-sm text-success">
                  <CircleCheck className="mt-0.5 size-5 shrink-0" />
                  <span><strong>Este trabajo ya está pagado.</strong> No tiene saldo pendiente para registrar otro pago. Elige otro trabajo.</span>
                </p>
              )}
              <fieldset disabled={pending || !money || settled} className="min-w-0">
              <div className="grid gap-4 lg:grid-cols-[180px_minmax(0,1fr)]">
                <div>
                  <p className="mb-2 text-[14px] text-muted">Monto a registrar</p>
                  <div data-field="payAmount" className="rounded-lg">
                    <Stepper label="Monto a registrar" value={amount} step={1} prefix="S/" decimals={2} onChange={setAmount} className="payment-amount h-12 bg-bg/60" />
                  </div>
                  {money && money.pending > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <button type="button" onClick={() => setAmount(money.pending)} className="press rounded-md border px-2 py-1 text-xs text-muted hover-fine:hover:text-fg">
                        Todo · {formatMoney(money.pending)}
                      </button>
                      <button type="button" onClick={() => setAmount(round2(money.pending / 2))} className="press rounded-md border px-2 py-1 text-xs text-muted hover-fine:hover:text-fg">
                        Mitad
                      </button>
                    </div>
                  )}
                </div>
                <div>
                  <p className="mb-2 text-[14px] text-muted">Medio de pago</p>
                  <div role="radiogroup" aria-label="Medio de pago" className="payment-methods flex flex-wrap gap-1.5">
                    {METHODS.map((m) => (
                      <button
                        key={m}
                        type="button"
                        role="radio"
                        aria-checked={method === m}
                        onClick={() => setMethod(m)}
                        className={cn(
                          "press inline-flex h-11 items-center gap-2 rounded-lg border px-3 text-[14px] transition-colors",
                          method === m ? "border-info-line bg-info-soft text-info" : "bg-bg/60 text-fg-2 hover-fine:hover:border-border-strong",
                        )}
                      >
                        <MethodIcon method={m} />
                        {METHOD_LABEL[m]}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <div className="mt-4 grid gap-4 border-t border-line pt-4 sm:grid-cols-2">
                <div className="block">
                  <span className="mb-2 flex items-center gap-2.5 text-[15px] font-medium">
                    <CalendarDays className="size-5 text-muted" strokeWidth={1.6} /> Fecha de pago
                  </span>
                  <DatePicker
                    value={day}
                    today={todayLima()}
                    max={todayLima()}
                    onChange={setDay}
                    label="Fecha de pago"
                    className="payment-date w-full"
                  />
                </div>
                <label className="block">
                  <span className="mb-2 flex items-center gap-2.5 text-[15px] font-medium">
                    <Hash className="size-5 text-muted" strokeWidth={1.6} /> N.º de operación <span className="font-normal text-muted">(opcional)</span>
                  </span>
                  <input
                    value={op}
                    onChange={(e) => setOp(e.target.value)}
                    placeholder="Ej. 123456"
                    className="h-11 w-full rounded-lg border bg-bg/60 px-3.5 font-mono text-[15px] outline-none placeholder:text-faint focus:border-muted"
                  />
                </label>
              </div>
              {driveReady !== null && <div className="mt-4 border-t border-line pt-4">
                <p className="mb-2 flex items-center gap-2.5 text-[15px] font-medium">
                  <Paperclip className="size-5 text-muted" strokeWidth={1.6} /> Comprobante <span className="font-normal text-muted">(opcional)</span>
                </p>
                <DropZone
                  file={file}
                  onFile={setFile}
                  title="Arrastra o selecciona una imagen"
                  accept={receiptAccept}
                  where={money ? `Drive › ${money.code} › Pagos` : "Drive › Pagos"}
                  disabledHint={driveReady ? null : "Drive sin conectar: la captura se podrá subir cuando el admin lo conecte."}
                />
              </div>}
              <label className="mt-4 block border-t border-line pt-4">
                <span className="mb-2 flex items-center gap-2.5 text-[15px] font-medium">
                  <MessageSquare className="size-5 text-muted" strokeWidth={1.6} /> Observaciones <span className="font-normal text-muted">(opcional)</span>
                </span>
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  rows={3}
                  maxLength={300}
                  placeholder="Ej. Pago del adelanto."
                  className="w-full resize-y rounded-lg border bg-bg/60 px-3.5 py-2.5 text-[15px] outline-none placeholder:text-faint focus:border-muted"
                />
              </label>
              </fieldset>
            </Block>
          </div>

          <aside className="payment-summary flex min-w-0 flex-col gap-4">
            <Block icon={<FileText strokeWidth={1.6} />} title="Trabajo seleccionado">
              {money ? (
                <div>
                  <p className="font-mono text-[13px] text-muted">{money.code}</p>
                  <p className="mt-1 text-[17px] font-semibold">{money.title}</p>
                  <p className="mt-2 flex items-center gap-2 text-[14px] text-muted">
                    <UserRound className="size-4" /> {money.clientName}
                  </p>
                  <p className="mt-1 text-[13px] text-faint">Entrega {dueLabel(money.dueAt).toLowerCase()}</p>
                </div>
              ) : (
                <p className="text-[14px] text-faint">Elige un trabajo para ver lo que debe.</p>
              )}
            </Block>
            {money && (
              <section className="payment-block payment-block payment-balance overflow-hidden rounded-xl border bg-surface">
                <h3 className="flex items-center gap-3 px-4 pt-4 pb-2 text-[16px] font-medium">
                  <Coins className="size-5 text-muted" strokeWidth={1.6} /> Estado de pago
                </h3>
                <div className="flex justify-between px-4 py-2 text-[15px]">
                  <span className="text-fg-2">Total del trabajo</span>
                  <span className="text-[20px] font-semibold tabular-nums">{formatMoney(money.total)}</span>
                </div>
                <div className="flex justify-between px-4 py-2 text-[15px] text-success">
                  <span>Pagado</span>
                  <span className="text-[20px] font-semibold tabular-nums">{formatMoney(money.paid)}</span>
                </div>
                <div className={cn("flex justify-between px-4 py-2.5 text-[15px]", money.pending > 0 ? "bg-warning-soft text-warning" : "text-success")}>
                  <span>Pendiente</span>
                  <span className="text-[22px] font-semibold tabular-nums">{formatMoney(money.pending)}</span>
                </div>
                {money.payments.length > 0 && (
                  <div className="border-t border-line px-4 py-2.5">
                    <p className="mb-1 text-xs text-muted">Pagos anteriores</p>
                    {money.payments.map((p) => (
                      <p key={p.id} className={cn("flex justify-between py-0.5 text-[12.5px]", p.voided && "text-faint line-through")}>
                        <span className="text-muted">
                          {dayMonthNum(p.paidAt)} · {METHOD_LABEL[p.method as PaymentMethod]}
                          {p.kind === "devolucion" && " · devolución"}
                        </span>
                        <span className="tabular-nums">
                          {p.kind === "devolucion" ? "− " : ""}
                          {formatMoney(p.amount)}
                        </span>
                      </p>
                    ))}
                  </div>
                )}
              </section>
            )}
            <p className="payment-preview flex gap-3 rounded-2xl border border-info-line bg-info-soft px-4 py-3.5 text-[13.5px] text-fg-2">
              <Info className="mt-0.5 size-[18px] shrink-0 text-info" />
              {settled ? (
                <span className="text-success">Pago completo. Este trabajo no necesita otro abono.</span>
              ) : money && afterState ? (
                <span>
                  El pago se registrará y lo pendiente quedará en <b className="font-semibold">{formatMoney(Math.max(0, money.total - after))}</b> ·{" "}
                  <span className={afterState === "pagado" ? "text-success" : afterState === "de_mas" ? "text-warning" : ""}>{PAY_STATE_LABEL[afterState]}</span>.
                </span>
              ) : (
                <span>El pago se registrará y se actualizará el saldo pendiente del trabajo.</span>
              )}
            </p>
          </aside>
        </div>

        <footer className="flex items-center justify-between gap-3 border-t border-line px-6 py-4">
          <p className="hidden text-[13px] text-faint sm:block">Queda confirmado al guardar. El admin lo revisa en Pagos.</p>
          <div className="ml-auto flex gap-3">
            <button type="button" onClick={close} className="press h-11 rounded-lg border bg-surface px-5 text-[15px] font-medium">
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => (!jobId ? flashField("payJob", "Elige el trabajo") : amount <= 0 ? flashField("payAmount", "Escribe el monto") : save())}
              disabled={pending || !money || settled || amount <= 0}
              className="press inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-5 text-[15px] font-medium text-on-primary disabled:opacity-45"
            >
              <Check className="size-5" strokeWidth={2.2} />
              {pending ? "Guardando…" : settled ? "Trabajo pagado" : "Registrar pago"}
            </button>
          </div>
        </footer>
      </JobDialogSurface>
    </D.Portal>
  );
}

/* ---------- Devolución (RF-42) ---------- */

export type RefundPreset = { jobId: string; amount?: number; reason?: RefundInput["reasonKind"]; cancel?: boolean };

export function RefundDialog({ preset, onClose, driveReady }: { preset: RefundPreset | null; onClose: () => void; driveReady: boolean | null }) {
  return (
    <DialogRoot open={!!preset} onOpenChange={(v) => !v && onClose()}>
      {preset && <RefundForm preset={preset} close={onClose} driveReady={driveReady} />}
    </DialogRoot>
  );
}

function RefundForm({ preset, close, driveReady }: { preset: RefundPreset; close: () => void; driveReady: boolean | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [m, setM] = useState<JobMoney | null>(null);
  const [amount, setAmount] = useState(preset.amount ?? 0);
  const [reason, setReason] = useState<RefundInput["reasonKind"] | null>(preset.reason ?? null);
  const [note, setNote] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("yape");
  const [day, setDay] = useState(todayLima());
  const [op, setOp] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [cancel, setCancel] = useState(preset.cancel ?? false);

  useEffect(() => {
    getJobMoney(preset.jobId).then((x) => {
      setM(x);
      // «Pagó de más»: el monto sale del resumen (lo pagado menos el precio).
      if (x && preset.reason === "pago_de_mas" && !preset.amount) setAmount(round2(Math.max(0, x.paid - x.total)));
    });
  }, [preset.jobId, preset.reason, preset.amount]);

  const save = () =>
    start(async () => {
      if (!reason) return void toast.error("Elige el motivo");
      const error = file && receiptError(file.type, file.size);
      if (error) return void toast.error(error);
      const r = await registerRefund({
        jobId: preset.jobId,
        amount,
        method,
        paidDate: day,
        operationNumber: op || undefined,
        reasonKind: reason,
        reasonNote: note || undefined,
        cancelJob: cancel,
        removeItemIds: reason === "quito_item" && picked.length ? picked : undefined,
      });
      if (!r.ok) return void toast.error(r.error);
      toast.success(`Devolución de ${formatMoney(amount)} registrada.`);
      close();
      if (file && r.data) await attachAfterRegistration(r.data.paymentId, file);
      router.refresh();
    });

  const after = m ? round2(m.paid - amount) : 0;
  const [custom, setCustom] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const over = m ? round2(Math.max(0, m.paid - m.total)) : 0;
  const togglePick = (id: string) => {
    const next = picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id];
    setPicked(next);
    if (!m) return;
    const sum = round2(m.items.filter((i) => next.includes(i.id)).reduce((a, i) => a + i.amount, 0));
    setCustom(true);
    setAmount(Math.min(sum, m.paid));
    const names = m.items.filter((i) => next.includes(i.id)).map((i) => `${i.code} ${i.name}`);
    setNote(names.length ? `Quitó: ${names.join(", ")}` : "");
  };
  const quick = (label: string, value: number) => {
    const on = !custom && Math.abs(amount - value) < 0.005;
    return (
      <button
        type="button"
        onClick={() => (setCustom(false), setAmount(value))}
        className={cn(
          "press flex h-14 flex-col items-center justify-center rounded-lg border text-[13px] transition-colors",
          on ? "border-border-strong bg-hover text-fg" : "bg-bg/40 text-fg-2 hover-fine:hover:border-border-strong",
        )}
      >
        {label}
        <span className={cn("mt-0.5 text-[15px] font-semibold tabular-nums", on && "text-fg")}>{formatMoney(value)}</span>
      </button>
    );
  };

  return (
    <D.Portal>
      <D.Overlay className="overlay fixed inset-0 z-50 bg-scrim backdrop-blur-[3px]" />
      <JobDialogSurface
        aria-describedby={undefined}
        className="refund-skin modal fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-24px)] w-[calc(100vw-24px)] max-w-[1080px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border bg-side shadow-[0_30px_80px_rgba(0,0,0,0.5)] focus:outline-none [&_*]:leading-[normal]"
      >
        <header className="flex items-start justify-between gap-4 px-6 pt-5 pb-4">
          <div>
            <p className="text-[15px] text-muted">02 · Trabajos{m ? ` · ${m.code}` : ""}</p>
            <div className="mt-2 flex items-center gap-4">
              <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-warning/15 text-warning">
                <Undo2 className="size-6" strokeWidth={1.7} />
              </span>
              <div>
                <D.Title className="text-[28px] font-semibold tracking-[-0.02em]">Registrar devolución</D.Title>
                <p className="mt-0.5 text-[15px] text-muted">Se resta de lo pagado y queda en Pagos y en el Historial.</p>
              </div>
            </div>
          </div>
          <D.Close aria-label="Cerrar" className="press grid size-10 place-items-center rounded-lg text-muted hover-fine:hover:text-fg">
            <X className="size-6" />
          </D.Close>
        </header>

        {m ? (
          <div className="scroll-thin flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-6 [&>*]:shrink-0 pb-5">
            <div className="payment-block grid items-center gap-4 rounded-xl border bg-surface px-5 py-4 md:grid-cols-[52px_minmax(0,1fr)_auto]">
              <span className="hidden size-[52px] place-items-center rounded-xl bg-line md:grid">
                <FileText className="size-6 text-fg-2" strokeWidth={1.6} />
              </span>
              <div className="min-w-0 md:border-l md:border-line md:pl-5">
                <p className="font-mono text-[14px] text-muted">{m.code}</p>
                <p className="mt-0.5 text-[20px] font-semibold break-words">{m.title}</p>
                <p className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[14px] text-fg-2">
                  <span className="inline-flex items-center gap-1.5">
                    <UserRound className="size-4 text-muted" /> {m.clientName}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <CircleCheck className="size-4 text-muted" /> {m.itemsDone} de {m.itemsTotal} ítems hechos
                  </span>
                </p>
              </div>
              <dl className="grid grid-cols-3 gap-3 text-center sm:gap-6 md:border-l md:border-line md:pl-6">
                <div>
                  <dt className="text-[14px] text-muted">Precio</dt>
                  <dd className="mt-1 text-[17px] font-semibold tabular-nums sm:text-[20px]">{formatMoney(m.total)}</dd>
                </div>
                <div>
                  <dt className="text-[14px] text-muted">Pagado</dt>
                  <dd className="mt-1 text-[17px] font-semibold tabular-nums sm:text-[20px]">{formatMoney(m.paid)}</dd>
                </div>
                <div>
                  <dt className="text-[14px] text-muted">{over > 0 ? "Pagado de más" : "Pendiente"}</dt>
                  <dd className={cn("mt-1 text-[17px] font-semibold tabular-nums sm:text-[20px]", (over > 0 || m.pending > 0) && "text-warning")}>{formatMoney(over > 0 ? over : m.pending)}</dd>
                </div>
              </dl>
            </div>

            <div className="payment-block rounded-xl border bg-surface p-5">
              <p className="mb-2.5 text-[18px] font-semibold">
                Motivo <span className="text-danger">*</span>
              </p>
              <div data-field="refundReason" role="radiogroup" aria-label="Motivo" className="grid gap-2.5 rounded-xl sm:grid-cols-2 xl:grid-cols-4">
                {(Object.keys(REFUND_REASON) as RefundInput["reasonKind"][]).map((k) => {
                  const on = reason === k;
                  return (
                    <button
                      key={k}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => {
                        setReason(k);
                        setCancel(k === "cancelo");
                        if (k === "pago_de_mas" && over > 0) {
                          setCustom(false);
                          setAmount(over);
                        }
                      }}
                      className={cn("press flex min-h-12 items-center gap-3 rounded-lg border px-4 py-2.5 text-left text-[15px] transition-colors", on ? "border-border-strong bg-hover" : "bg-surface hover-fine:hover:border-border-strong")}
                    >
                      <span className={cn("grid size-5 shrink-0 place-items-center rounded-full border-2", on ? "border-fg bg-fg text-bg" : "border-muted")}>
                        {on && <Check className="size-3" strokeWidth={3.5} />}
                      </span>
                      {REFUND_REASON[k]}
                    </button>
                  );
                })}
              </div>
              {reason === "quito_item" && m.items.length > 0 && (
                <div className="payment-block enter mt-3 rounded-xl border bg-surface p-4">
                  <p className="mb-2.5 text-[15px] font-medium">
                    ¿Qué ítem quitó? <span className="font-normal text-muted">Toca uno o varios: el monto se llena solo y, al guardar, el ítem sale del pedido y el precio baja.</span>
                  </p>
                  <div className="flex flex-col gap-2">
                    {m.items.map((it) => {
                      const on = picked.includes(it.id);
                      return (
                        <button
                          key={it.id}
                          type="button"
                          role="checkbox"
                          aria-checked={on}
                          onClick={() => togglePick(it.id)}
                          className={cn(
                            "press grid grid-cols-[22px_64px_minmax(0,1fr)_auto] items-center gap-3 rounded-lg border px-3.5 py-2.5 text-left transition-colors",
                            on ? "border-border-strong bg-hover" : "bg-bg/40 hover-fine:hover:border-border-strong",
                          )}
                        >
                          <span className={cn("grid size-5 place-items-center rounded-md border-2", on ? "border-fg bg-fg text-bg" : "border-muted")}>
                            {on && <Check className="size-3.5" strokeWidth={3} />}
                          </span>
                          <span className="rounded-md border bg-bg px-2 py-1 text-center font-mono text-[12.5px] text-muted">{it.code}</span>
                          <span className="min-w-0">
                            <span className="block truncate text-[15px]">{it.name}</span>
                            <span className="block text-[12.5px] text-muted">
                              {it.quantity > 1 ? `${it.quantity} unidades` : "1 unidad"}
                              {it.done && " · ya hecho"}
                            </span>
                          </span>
                          <span className={cn("text-[16px] font-semibold tabular-nums", on && "text-fg")}>{formatMoney(it.amount)}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={2}
                data-field="refundNote"
                placeholder="Nota: qué pasó y cuánto se queda el estudio por lo avanzado."
                className="mt-3 w-full resize-y rounded-lg border bg-bg/60 px-4 py-3 text-[15px] outline-none placeholder:text-faint focus:border-muted"
              />
            </div>

            <div className="payment-block flex flex-col gap-4 rounded-xl border bg-surface p-5">
              <p className="flex items-center gap-2.5 text-[18px] font-semibold">
                <Coins className="size-5 text-muted" strokeWidth={1.6} /> Detalles de la devolución
              </p>
              <div className="grid gap-3 sm:grid-cols-3 sm:items-end lg:grid-cols-[minmax(0,1.2fr)_1fr_1fr_1fr] lg:items-end">
                <div className="sm:col-span-3 lg:col-span-1">
                  <p className="mb-2 text-[14px] text-muted">Monto a devolver</p>
                  <div data-field="refundAmount" className="rounded-lg">
                    <Stepper label="Monto a devolver" value={amount} prefix="S/" step={1} decimals={2} max={m.paid} onChange={(v) => (setCustom(true), setAmount(v))} className="h-12 bg-bg/60" />
                  </div>
                </div>
                {over > 0 ? quick("Pagado de más", over) : quick("Todo lo pagado", m.paid)}
                {over > 0 ? quick("Todo lo pagado", m.paid) : m.advance && Math.abs(m.advance - m.paid) > 0.005 ? quick("Solo el adelanto", m.advance) : <span />}
                <button
                  type="button"
                  onClick={() => setCustom(true)}
                  className={cn(
                    "press flex h-14 items-center justify-center rounded-lg border text-[14px] transition-colors",
                    custom ? "border-border-strong bg-hover" : "bg-bg/40 text-fg-2 hover-fine:hover:border-border-strong",
                  )}
                >
                  Otro monto
                </button>
              </div>
              <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_190px_160px]">
                <div>
                  <p className="mb-2 text-[14px] text-muted">Método de devolución</p>
                  <div role="radiogroup" aria-label="Método de devolución" className="flex flex-wrap gap-2">
                    {METHODS.map((x) => (
                      <button
                        key={x}
                        type="button"
                        role="radio"
                        aria-checked={method === x}
                        onClick={() => setMethod(x)}
                        className={cn(
                          "press inline-flex h-11 items-center gap-2 rounded-lg border px-3.5 text-[14px] transition-colors",
                          method === x ? "border-border-strong bg-hover text-fg" : "bg-bg/40 text-fg-2 hover-fine:hover:border-border-strong",
                        )}
                      >
                        <MethodIcon method={x} /> {METHOD_LABEL[x]}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="block"><span className="mb-2 block text-[14px] text-muted">Fecha de devolución</span><DatePicker value={day} onChange={setDay} max={todayLima()} today={todayLima()} label="Fecha de devolución" /></div>
                <label className="block">
                  <span className="mb-2 block text-[14px] text-muted">N.º de operación</span>
                  <input
                    value={op}
                    onChange={(e) => setOp(e.target.value)}
                    placeholder="opcional"
                    className="h-11 w-full rounded-lg border bg-bg/60 px-3.5 font-mono text-[15px] outline-none placeholder:text-faint focus:border-muted"
                  />
                </label>
              </div>
              {driveReady !== null && <DropZone
                accept={receiptAccept}
                file={file}
                onFile={setFile}
                title="Adjuntar comprobante (opcional) · captura del Yape, Plin o transferencia"
                where={`Drive › ${m.code} › Pagos`}
                disabledHint={driveReady ? null : "Drive sin conectar: la captura se podrá subir cuando el admin lo conecte."}
              />}
            </div>

            {m.status !== "cancelado" && (
              <button
                type="button"
                role="checkbox"
                aria-checked={cancel}
                onClick={() => setCancel((v) => !v)}
                className={cn("press flex items-center gap-4 rounded-xl border px-5 py-4 text-left transition-colors", cancel ? "border-danger bg-danger/10" : "bg-surface hover-fine:hover:border-border-strong")}
              >
                <span className={cn("grid size-6 shrink-0 place-items-center rounded-md border-2", cancel ? "border-danger bg-danger text-bg" : "border-muted")}>
                  {cancel && <Check className="size-4" strokeWidth={3} />}
                </span>
                <span>
                  <span className="block text-[16px] font-medium">
                    Pasar el trabajo a <span className="text-danger">Cancelado</span> al guardar
                  </span>
                  <span className="mt-0.5 block text-[14px] text-muted">
                    Sale de Por tomar, de la Agenda y del Inicio. Lo hecho ({m.itemsDone} {m.itemsDone === 1 ? "ítem" : "ítems"}) queda a nombre de quien lo hizo.
                  </span>
                </span>
              </button>
            )}

            <div className="payment-block flex gap-4 rounded-xl border bg-surface px-5 py-4 text-[14px] text-fg-2">
              <Info className="mt-0.5 size-5 shrink-0 text-muted" />
              <div>
                <p className="mb-1.5 text-[16px] font-medium text-fg">Qué pasa al devolver</p>
                <p>• Se registra como un movimiento en negativo: no se borra ningún pago.</p>
                <p>• Lo pagado baja y queda en Pagos y en el Historial con el motivo.</p>
                {/* RF-16 (18/12): un Confirmado que se queda sin nada pagado vuelve a Cotización. */}
                {m.status === "confirmado" && !cancel && after <= 0.004 && (
                  <p className="mt-1.5 font-medium text-warning">• Es el único pago: el trabajo volverá a Cotización y saldrá de Por tomar.</p>
                )}
                {/* Devolver más de lo pagado de más deja una deuda: se avisa antes de guardar (29/12). */}
                {!cancel && m.status !== "cancelado" && amount > 0 && after < m.total - 0.004 && (amount > over + 0.004 || reason === "pago_de_mas") && (
                  <p className="mt-1.5 font-medium text-warning">
                    • {reason === "pago_de_mas" && over <= 0.004 ? "Este trabajo no tiene pagos de más. " : ""}Después de devolver faltará cobrar {formatMoney(round2(m.total - Math.max(0, after)))}.
                  </p>
                )}
              </div>
            </div>
          </div>
        ) : (
          <p className="px-6 py-10 text-center text-sm text-faint">Cargando…</p>
        )}

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-6 py-4">
          <p className="text-[15px]">
            <span className="block text-muted">Después de guardar</span>
            <span className={cancel ? "text-danger" : "text-warning"}>
              {cancel ? "Cancelado · " : ""}devuelve {formatMoney(amount)} · pagado queda en {formatMoney(Math.max(0, after))}
            </span>
          </p>
          <div className="refund-actions flex gap-3">
            <button type="button" onClick={close} className="press h-12 rounded-lg border bg-surface px-6 text-[15px] font-medium">
              Volver
            </button>
            <button
              type="button"
              onClick={() => (!reason ? flashField("refundReason", "Elige el motivo") : amount <= 0 ? flashField("refundAmount", "Escribe cuánto se devuelve") : save())}
              disabled={pending}
              className="press inline-flex h-12 items-center gap-2 rounded-lg border border-danger-line bg-danger-soft px-5 text-[15px] font-medium text-danger disabled:opacity-45"
            >
              <Undo2 className="size-5" /> {pending ? "Guardando…" : "Registrar devolución"}
            </button>
          </div>
        </footer>
      </JobDialogSurface>
    </D.Portal>
  );
}
