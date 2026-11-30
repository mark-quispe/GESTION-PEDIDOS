"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import {
  AlertTriangle,
  Clock,
  Pencil,
  Send,
  BarChart3,
  Briefcase,
  CircleCheck,
  Coins,
  Trash2,
  UserRound,
  CalendarDays,
  Check,
  ChevronDown,
  CircleDollarSign,
  FileText,
  Flame,
  Info,
  Layers,
  MessageSquare,
  Tag,
  Undo2,
  X,
  Zap,
  RotateCcw,
  Redo2,
  UserMinus,
} from "lucide-react";
import * as D from "@radix-ui/react-dialog";
import { toast } from "sonner";
import { flashField } from "@/lib/flash-field";
import { cancelJob, editJob, releaseJob, requestCorrection } from "@/actions/jobs";
import { voidPayment } from "@/actions/payments";
import { getNewJobData, type NewJobData } from "@/actions/catalog";
import type { PaymentMethod, Urgency, UrgencyConfig } from "@/db/schema";
import { formatDeadline, METHOD_LABEL, METHODS, paidNet, round2, URGENCIES, URGENCY_LABEL } from "@/lib/domain";
import { addDays, dayKey, dayMonthNum, timeLima, todayLima, weekdayShort } from "@/lib/dates";
import { DatePicker, Dropdown } from "@/components/ui/date-picker";
import { MethodIcon } from "@/components/ui/method-icon";
import { cn, formatMoney } from "@/lib/utils";
import { CANCEL_REASON, type CancelInput } from "@/lib/validation/jobs";
import { DialogContent, DialogRoot } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/field";
import { Stepper } from "@/components/ui/stepper";
import { DropZone } from "@/components/ui/drop-zone";
import { HoldButton } from "@/components/ui/hold-button";
import { LinesEditor, lineTotal, type Line } from "@/components/jobs/lines-editor";
import { useJobDialogs } from "@/components/jobs/job-dialogs";
import type { JobJSON, Me } from "@/components/jobs/types";

function useMoney(job: JobJSON) {
  return useMemo(() => {
    const extras = round2(job.extras.reduce((a, e) => a + e.amount, 0));
    const total = round2(job.price + extras);
    const paid = paidNet(job.payments);
    return { extras, total, paid, pending: round2(Math.max(0, total - paid)) };
  }, [job]);
}

/* ---------- Soltar (RF-61) ---------- */

export function ReleaseDialog({ job, open, onOpenChange, me }: { job: JobJSON; open: boolean; onOpenChange: (v: boolean) => void; me: Me }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  // Solo cuenta como suyo lo que marcó quien lo tiene; lo que hizo otra persona antes sigue a nombre de ella (Mark, 28/11).
  const holderId = job.externoId ?? job.responsibleId;
  const byHolder = (i: JobJSON["items"][number]) => (i.doneByExterno?.id ?? i.doneBy?.id) === holderId;
  const doneItems = job.items.filter((i) => i.doneAt && byHolder(i));
  const othersDone = job.items.filter((i) => i.doneAt && !byHolder(i));
  const left = job.items.filter((i) => !i.doneAt);
  const h = (xs: typeof job.items) => round2(xs.reduce((a, i) => a + i.hours, 0));
  // El admin saca a otra persona (o al externo); quien lo tiene lo suelta.
  const other = job.responsibleId !== me.id;
  const name = job.externo?.name ?? job.responsible?.name ?? "";
  const save = () =>
    start(async () => {
      const r = await releaseJob({ jobId: job.id, note: note || undefined });
      if (!r.ok) return void toast.error(r.error);
      toast.success(other ? `${name.split(" ")[0]} ya no está en este trabajo. Volvió a Por tomar.` : left.length ? "Soltado. Lo que falta volvió a Por tomar." : "Soltado.");
      onOpenChange(false);
      router.refresh();
    });
  // Rediseño de Mark (28/11): grupos en tarjetas con sus horas e ítems en pastillas; lo que vuelve a Por tomar en ámbar.
  const count = (n: number) => `${n} ${n === 1 ? "ítem" : "ítems"}`;
  return (
    <DialogRoot open={open} onOpenChange={onOpenChange}>
      {open && (
        <D.Portal>
          <D.Overlay className="overlay fixed inset-0 z-50 bg-scrim backdrop-blur-[3px]" />
          <D.Content
            aria-describedby={undefined}
            className="modal fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-24px)] w-[calc(100vw-24px)] max-w-[780px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border bg-side shadow-[0_30px_80px_rgba(0,0,0,0.5)] focus:outline-none [&_*]:leading-[normal]"
          >
            <header className="px-6 pt-5 pb-4">
              <div className="flex items-start justify-between gap-4">
                <p className="text-[14px] text-muted">
                  <span className="font-mono">{job.code}</span> · {other ? "sacar" : "soltar"}
                </p>
                <D.Close aria-label="Cerrar" className="press -mt-1 grid size-9 place-items-center rounded-lg text-muted hover-fine:hover:text-fg">
                  <X className="size-5" />
                </D.Close>
              </div>
              <div className="mt-3 flex items-start gap-4">
                <span className={cn("grid size-[52px] shrink-0 place-items-center rounded-xl border", other ? "bg-danger/10 text-danger" : "bg-surface text-fg-2")}>
                  {other ? <UserMinus className="size-6" strokeWidth={1.7} /> : <Redo2 className="size-6" strokeWidth={1.7} />}
                </span>
                <div>
                  <D.Title className="text-[26px] font-semibold tracking-[-0.02em]">{other ? `Sacar a ${name} del trabajo` : left.length ? "Soltar trabajo con pendiente" : "Soltar el trabajo"}</D.Title>
                  <p className="mt-1.5 text-[15.5px] text-fg-2">
                    {other
                      ? `El trabajo vuelve a Por tomar. Lo que ${name.split(" ")[0]} ya hizo queda a su nombre y queda en el Historial.`
                      : `El trabajo volverá a quedar sin tomar.${doneItems.length ? " Lo avanzado queda registrado a tu nombre" : ""}${left.length ? `${doneItems.length ? " y" : ""} lo pendiente volverá a la cola.` : "."}`}
                  </p>
                </div>
              </div>
            </header>

            <div className="scroll-thin flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 pb-5 [&>*]:shrink-0">
              {doneItems.length > 0 && <ReleaseGroup icon={<Layers />} title={other ? `Queda a nombre de ${name.split(" ")[0]}` : "Queda a tu nombre"} hours={h(doneItems)} n={count(doneItems.length)} items={doneItems} />}
              {othersDone.length > 0 && <ReleaseGroup icon={<UserRound />} title="Ya lo hizo otra persona · sigue a su nombre" hours={h(othersDone)} n={count(othersDone.length)} items={othersDone} showWho />}
              {left.length > 0 && <ReleaseGroup icon={<Clock />} title="Volverá a Por tomar" hours={h(left)} n={count(left.length)} items={left} warn />}
              <label className="block">
                <span className="mb-2 flex items-center gap-2 text-[15.5px] font-medium">
                  {other ? "Motivo y nota para quien lo tome" : "Nota para quien lo tome"} <span className="text-[13px] font-normal text-muted">Opcional</span>
                </span>
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  rows={3}
                  placeholder={other ? "Por qué lo sacas, dónde están los archivos, qué falta…" : "Dónde dejaste los archivos, qué falta revisar…"}
                  className="w-full resize-y rounded-xl border bg-bg/60 px-4 py-3 text-[15px] outline-none placeholder:text-faint focus:border-muted"
                />
              </label>
            </div>

            <footer className="flex items-center justify-end gap-3 border-t border-line px-6 py-4">
              <D.Close className="press h-12 rounded-lg px-4 text-[16px] text-fg-2 hover-fine:hover:text-fg">Cancelar</D.Close>
              {!other && (
                <button type="button" onClick={() => onOpenChange(false)} className="press h-12 rounded-lg border bg-surface px-5 text-[16px] font-medium">
                  Seguir con él
                </button>
              )}
              <button
                type="button"
                onClick={save}
                disabled={pending}
                className={cn("press inline-flex h-12 items-center gap-2.5 rounded-lg border px-5 text-[16px] font-semibold disabled:opacity-50", other ? "border-danger-line bg-danger/15 text-danger" : "border-warning bg-warning/15 text-fg")}
              >
                <Undo2 className="size-5" /> {other ? `Sacar a ${name.split(" ")[0]}` : "Soltar trabajo"}
              </button>
            </footer>
          </D.Content>
        </D.Portal>
      )}
    </DialogRoot>
  );
}

function ReleaseGroup({ icon, title, hours, n, items, warn, showWho }: { icon: ReactNode; title: string; hours: number; n: string; items: JobJSON["items"]; warn?: boolean; showWho?: boolean }) {
  return (
    <div className={cn("overflow-hidden rounded-xl border", warn ? "border-warning-line bg-warning/[0.07]" : "bg-surface")}>
      <p className={cn("flex items-center gap-3 border-b px-4 py-3 text-[17px] font-semibold", warn ? "border-warning-line text-warning" : "border-line")}>
        <span className="[&>svg]:size-5">{icon}</span>
        <span className="min-w-0 flex-1 truncate">{title}</span>
        <span className="rounded-full bg-line px-2.5 py-0.5 text-[13.5px] font-medium text-fg-2 tabular-nums">{hours} h aprox.</span>
        <span className="rounded-full bg-line px-2.5 py-0.5 text-[13.5px] font-medium text-fg-2">{n}</span>
      </p>
      {items.map((i) => (
        <p key={i.id} className={cn("flex items-center gap-3 border-t px-4 py-2.5 text-[15px] first-of-type:border-t-0", warn ? "border-warning-line/50" : "border-line")}>
          <span className="rounded-md border bg-bg/50 px-2 py-0.5 font-mono text-[13px] font-semibold">{i.code}</span>
          <span className="h-4 w-px bg-border" />
          <span className="min-w-0 flex-1 truncate">{i.name}</span>
          {showWho && <span className="text-[13px] text-muted">{(i.doneByExterno?.name ?? i.doneBy?.name ?? "").split(" ")[0]}</span>}
          <span className="rounded-full bg-line px-2.5 py-0.5 text-[13px] text-fg-2 tabular-nums">{i.hours} h aprox.</span>
        </p>
      ))}
    </div>
  );
}

/* ---------- Correcciones (RF-65) ---------- */

export function CorrectionDialog({
  job,
  open,
  onOpenChange,
  me,
  externos,
  driveReady,
}: {
  job: JobJSON;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  me: Me;
  externos: { id: string; name: string }[];
  driveReady: boolean;
}) {
  return (
    <DialogRoot open={open} onOpenChange={onOpenChange}>
      {open && <CorrectionForm job={job} close={() => onOpenChange(false)} me={me} externos={externos} driveReady={driveReady} />}
    </DialogRoot>
  );
}

function CorrectionForm({ job, close, me, externos, driveReady }: { job: JobJSON; close: () => void; me: Me; externos: { id: string; name: string }[]; driveReady: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const round = job.correctionRounds + 1;
  const outside = round > 2;
  const today = todayLima();
  const oldDay = dayKey(job.dueAt);
  const base = oldDay < today ? today : oldDay;
  const [request, setRequest] = useState("");
  const [shift, setShift] = useState<"0" | "1" | "2" | "3" | "otra">("1");
  const [otherDay, setOtherDay] = useState(addDays(base, 1));
  const [calOpen, setCalOpen] = useState(false);
  const [charge, setCharge] = useState<"incluida" | "se_cobra" | "error_estudio" | "extra">(outside ? "error_estudio" : "incluida");
  const [whatFailed, setWhatFailed] = useState("");
  const [amount, setAmount] = useState(0);
  const [paidNow, setPaidNow] = useState(true);
  const [method, setMethod] = useState<PaymentMethod>("yape");
  const [op, setOp] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const mineNow = job.responsibleId === me.id;
  const [who, setWho] = useState<"pozo" | "yo" | "externo">(mineNow ? "yo" : "pozo");
  const [externoId, setExternoId] = useState("");
  const newDay = shift === "otra" ? otherDay : addDays(base, Number(shift));
  const newTime = timeLima(job.dueAt);
  const charged = charge === "se_cobra" || charge === "extra";

  const save = () =>
    start(async () => {
      const r = await requestCorrection({
        jobId: job.id,
        request,
        newDueDate: newDay,
        newDueTime: newTime,
        charge,
        whatFailed: whatFailed || undefined,
        amount: charged ? amount : undefined,
        paidNow: charged && paidNow,
        method: charged && paidNow ? method : undefined,
        operationNumber: op || undefined,
        who,
        externoId: who === "externo" ? externoId || undefined : undefined,
      });
      if (!r.ok) return void toast.error(r.error);
      toast.success(`Corrección ${job.corrections.length + 1} registrada.`);
      close();
      router.refresh();
    });

  const dayName = (d: string) => `${weekdayShort(new Date(`${d}T12:00:00-05:00`))} ${dayMonthNum(new Date(`${d}T12:00:00-05:00`))}`;

  const pick = (on: boolean) => (on ? "border-warning bg-warning/10 text-fg" : "bg-bg/40 text-fg-2 hover-fine:hover:border-border-strong");
  const lbl = (icon: ReactNode, text: ReactNode, cls = "") => (
    <p className={cn("mb-3 flex items-center gap-3 text-[17px] font-medium", cls)}>
      <span className="text-muted [&>svg]:size-6">{icon}</span>
      {text}
    </p>
  );
  const chargeOpts = outside
    ? ([
        ["error_estudio", "Error del estudio", "No se cobra", <AlertTriangle key="i" className="size-6" strokeWidth={1.6} />],
        ["extra", "Pedido extra", "Se cobra aparte", <Coins key="i" className="size-6" strokeWidth={1.6} />],
      ] as const)
    : ([
        ["incluida", "Incluida", `Ronda ${round} de 2`, <Check key="i" className="size-5" strokeWidth={3} />],
        ["se_cobra", "Se cobra aparte", "Va a Extras", <Coins key="i" className="size-6" strokeWidth={1.6} />],
      ] as const);

  return (
    <D.Portal>
      <D.Overlay className="overlay fixed inset-0 z-50 bg-scrim backdrop-blur-[3px]" />
      <D.Content
        aria-describedby={undefined}
        className="modal fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-24px)] w-[calc(100vw-24px)] max-w-[1080px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border bg-side shadow-[0_30px_80px_rgba(0,0,0,0.5)] focus:outline-none [&_*]:leading-[normal]"
      >
        <header className="flex items-start justify-between gap-4 border-b border-line px-6 py-5">
          <div className="flex items-center gap-4">
            <span className="grid size-14 shrink-0 place-items-center rounded-xl bg-warning/15 text-warning">
              <Pencil className="size-6" strokeWidth={1.8} />
            </span>
            <div>
              <p className={cn("text-[15px]", outside ? "text-warning" : "text-muted")}>{outside ? `Ronda ${round} · fuera de las 2` : `Ronda ${round} de 2 incluidas`}</p>
              <D.Title className="mt-0.5 text-[28px] font-semibold tracking-[-0.02em]">{job.status === "en_revision" ? "Pidió correcciones" : `Corrección ${Math.min(round, 2)}/2`}</D.Title>
              <p className="mt-0.5 text-[16px] text-muted">
                {job.code} · {job.title}
              </p>
            </div>
          </div>
          <D.Close aria-label="Cerrar" className="press grid size-10 place-items-center rounded-lg text-muted hover-fine:hover:text-fg">
            <X className="size-6" />
          </D.Close>
        </header>

        <div className="scroll-thin flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-6 [&>*]:shrink-0 py-5">
          <label className="block">
            {lbl(<MessageSquare strokeWidth={1.6} />, "¿Qué pidió corregir?")}
            <textarea
              data-field="request"
              autoFocus
              value={request}
              onChange={(e) => setRequest(e.target.value)}
              rows={2}
              placeholder="Que la escalera vaya en L y cambiar el rotulado al formato del profesor."
              className="w-full resize-y rounded-lg border bg-bg/60 px-4 py-3 text-[16px] outline-none placeholder:text-faint focus:border-muted"
            />
          </label>

          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
            <div className="rounded-xl border bg-surface p-5">
              {lbl(<CalendarDays strokeWidth={1.6} className="text-warning" />, "Nueva fecha de entrega")}
              <div className="mb-3 flex items-center gap-4">
                <button
                  type="button"
                  title="Elegir otra fecha en el calendario"
                  onClick={() => {
                    setOtherDay(newDay);
                    setShift("otra");
                    setCalOpen(true);
                  }}
                  className="press inline-flex h-11 items-center gap-2.5 rounded-lg border bg-bg/60 px-4 text-[17px] font-semibold hover-fine:hover:border-border-strong"
                >
                  <CalendarDays className="size-5 text-warning" strokeWidth={1.6} /> {dayName(newDay)}
                </button>
                {newDay !== oldDay && <span className="text-[14px] text-faint line-through">antes {dayName(oldDay)}</span>}
              </div>
              <div role="radiogroup" aria-label="Nueva fecha" className="flex flex-wrap gap-2 [&>button]:flex-1 [&>button]:px-3">
                {(
                  [
                    ["0", "Misma fecha"],
                    ["1", "+1 día"],
                    ["2", "+2 días"],
                    ["3", "+3 días"],
                    ["otra", "Otra…"],
                  ] as const
                ).map(([v, l]) => (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={shift === v}
                    onClick={() => setShift(v)}
                    className={cn("press h-11 rounded-lg border px-2 text-[14px] whitespace-nowrap transition-colors", pick(shift === v))}
                  >
                    {l}
                  </button>
                ))}
              </div>
              {shift === "otra" && <DatePicker value={otherDay} onChange={setOtherDay} min={today} today={today} label="Otra fecha de entrega" className="mt-3" open={calOpen} onOpenChange={setCalOpen} />}
            </div>

            <div className="rounded-xl border bg-surface p-5">
              {lbl(<Layers strokeWidth={1.6} className="text-warning" />, outside ? "¿Por qué otra corrección?" : "¿Se cobra?")}
              <div role="radiogroup" aria-label="¿Se cobra?" className="grid grid-cols-2 gap-3">
                {chargeOpts.map(([v, t, d, icon]) => {
                  const on = charge === v;
                  return (
                    <button
                      key={v}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => setCharge(v)}
                      className={cn("press flex min-h-[84px] items-center gap-3.5 rounded-xl border px-4 py-3 text-left transition-colors", pick(on))}
                    >
                      <span className={cn("grid size-10 shrink-0 place-items-center rounded-full", on ? "bg-warning text-bg" : "text-muted")}>{icon}</span>
                      <span>
                        <span className="block text-[17px] font-semibold">{t}</span>
                        <span className={cn("block text-[14px]", on ? "text-warning" : "text-muted")}>{d}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {charge === "error_estudio" && (
            <label className="enter block">
              {lbl(<AlertTriangle strokeWidth={1.6} />, "¿Qué falló?")}
              <textarea
                data-field="whatFailed"
                value={whatFailed}
                onChange={(e) => setWhatFailed(e.target.value)}
                rows={2}
                placeholder="El rotulado quedó con el formato anterior aunque el cliente ya lo había pedido."
                className="w-full resize-y rounded-lg border bg-bg/60 px-4 py-3 text-[15px] outline-none placeholder:text-faint focus:border-muted"
              />
              <span className="mt-1.5 block text-[13px] text-muted">No se cobra y no descuenta de las correcciones del cliente. Queda en el Historial y en Estadísticas como error del estudio.</span>
            </label>
          )}

          {charged && (
            <div className="enter flex flex-col gap-4 rounded-xl border border-warning-line bg-warning/5 p-5">
              <div className="flex flex-wrap items-center gap-4">
                <Stepper label="Monto" value={amount} prefix="S/" decimals={2} onChange={setAmount} className="h-11 w-44 bg-bg/60" />
                <p className="min-w-0 flex-1 text-[14px] text-muted">
                  {charge === "extra" && <b className="font-medium text-warning">Consulta el monto al admin. </b>}
                  Va a <b className="font-medium text-fg-2">Extras</b>, aparte del precio pactado.
                </p>
                <div role="radiogroup" aria-label="¿Pagó ahora?" className="flex gap-2">
                  {(
                    [
                      [true, "Pagó ahora"],
                      [false, "Lo paga después"],
                    ] as const
                  ).map(([v, l]) => (
                    <button
                      key={l}
                      type="button"
                      role="radio"
                      aria-checked={paidNow === v}
                      onClick={() => setPaidNow(v)}
                      className={cn("press h-11 rounded-lg border px-4 text-[14px] transition-colors", pick(paidNow === v))}
                    >
                      {l}
                    </button>
                  ))}
                </div>
              </div>
              {paidNow ? (
                <>
                  <div className="flex flex-wrap gap-2">
                    {METHODS.map((x) => (
                      <button
                        key={x}
                        type="button"
                        role="radio"
                        aria-checked={method === x}
                        onClick={() => setMethod(x)}
                        className={cn("press inline-flex h-11 items-center gap-2 rounded-lg border px-3.5 text-[14px] transition-colors", pick(method === x))}
                      >
                        <MethodIcon method={x} /> {METHOD_LABEL[x]}
                      </button>
                    ))}
                    <input
                      value={op}
                      onChange={(e) => setOp(e.target.value)}
                      placeholder="N.º de operación"
                      className="h-11 min-w-40 flex-1 rounded-lg border bg-bg/60 px-3.5 font-mono text-[15px] outline-none placeholder:text-faint focus:border-muted"
                    />
                  </div>
                  <DropZone
                    file={file}
                    onFile={setFile}
                    title={`Pega o arrastra la captura ${method === "efectivo" ? "del recibo" : method === "transferencia" ? "de la transferencia" : `del ${METHOD_LABEL[method]}`}`}
                    where={`Drive › ${job.code} › Pagos`}
                    disabledHint={driveReady ? null : "Drive sin conectar: la captura se podrá subir cuando el admin lo conecte."}
                  />
                  <p className="text-[13px] text-muted">Queda en Pagos como «Pago corrección {job.corrections.length + 1}» · lo pendiente no cambia.</p>
                </>
              ) : (
                <p className="text-[13px] text-muted">Lo pendiente sube en {formatMoney(amount)}.</p>
              )}
            </div>
          )}

          <div className="border-t border-line pt-5">
            {lbl(<UserRound strokeWidth={1.6} />, "¿Quién hace la corrección?")}
            <div role="radiogroup" aria-label="¿Quién hace la corrección?" className="grid gap-3 sm:grid-cols-3">
              {(
                [
                  ["pozo", "Por tomar", false],
                  ["yo", "Yo la tomo", false],
                  ["externo", "Externo…", externos.length === 0],
                ] as const
              ).map(([v, l, dis]) => (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={who === v}
                  disabled={dis}
                  onClick={() => setWho(v)}
                  className={cn("press inline-flex h-12 items-center justify-center gap-2 rounded-lg border text-[16px] transition-colors disabled:opacity-40", pick(who === v))}
                >
                  {who === v && <Check className="size-5 text-warning" strokeWidth={2.4} />}
                  {l}
                </button>
              ))}
            </div>
            <p className="mt-2.5 text-[14px] text-muted">
              {who === "pozo"
                ? "Le sale a todo Producción y la toma quien pueda."
                : who === "yo"
                  ? "La corrección pasa a tu nombre y el trabajo vuelve a En proceso contigo."
                  : "Se le encarga al externo; tú sigues el avance."}
            </p>
            {who === "externo" && (
              <div data-field="externo" className="rounded-lg">
                <Dropdown
                  value={externoId}
                  onChange={setExternoId}
                  label="Externo"
                  placeholder="Elige al externo…"
                  icon={<UserRound strokeWidth={1.6} />}
                  options={externos.map((x) => ({ value: x.id, label: x.name, hint: "Externo · sin acceso" }))}
                  className="mt-2.5"
                />
              </div>
            )}
          </div>

          <p className="flex items-center gap-3 border-t border-line pt-5 text-[16px] text-muted">
            <Clock className="size-6" strokeWidth={1.6} />
            Lo recibió <span className="font-medium text-fg">{me.name}</span> · hoy {timeLima(new Date())} <span className="text-faint">(quien registra)</span>
          </p>

          <p className="flex items-start gap-4 rounded-xl border bg-surface px-5 py-4 text-[15px] text-fg-2">
            <Info className="mt-0.5 size-6 shrink-0 text-muted" strokeWidth={1.6} />
            <span>
              Vuelve a <b className="font-semibold text-fg">Correcciones</b> y el atraso se cuenta desde la <b className="font-semibold text-fg">nueva fecha</b>. El tiempo que estuvo en revisión por el cliente no cuenta
              como atraso. El cambio queda en el <b className="font-semibold text-fg">Historial</b>.
            </span>
          </p>
        </div>

        <footer className="flex justify-end gap-3 border-t border-line px-6 py-4">
          <button type="button" onClick={close} className="press h-12 rounded-lg border bg-surface px-6 text-[16px] font-medium">
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => {
              if (request.trim().length < 3) return flashField("request", "Escribe qué pidió corregir");
              if (charge === "error_estudio" && whatFailed.trim().length < 3) return flashField("whatFailed", "Escribe qué falló");
              if (who === "externo" && !externoId) return flashField("externo", "Elige al externo");
              save();
            }}
            disabled={pending}
            className="press inline-flex h-12 items-center gap-2.5 rounded-lg bg-warning px-6 text-[16px] font-semibold text-bg disabled:opacity-45"
          >
            <Send className="size-5" /> {who === "yo" && !mineNow ? "Tomar y empezar corrección" : "Enviar a corrección"}
          </button>
        </footer>
      </D.Content>
    </D.Portal>
  );
}

/* ---------- Editar (RF-16) ---------- */

export function EditDialog({
  job,
  open,
  onOpenChange,
  urgency,
  externos,
  itemsFirst,
}: {
  job: JobJSON;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  urgency: UrgencyConfig;
  externos: { id: string; name: string }[];
  /** Desde «Editar ítems»: abre con la lista de ítems ya desplegada. */
  itemsFirst?: boolean;
}) {
  const [data, setData] = useState<NewJobData | null>(null);
  useEffect(() => {
    if (open && !data) getNewJobData().then(setData);
  }, [open, data]);
  return (
    <DialogRoot open={open} onOpenChange={onOpenChange}>
      {open && <EditForm job={job} close={() => onOpenChange(false)} cfg={urgency} externos={externos} data={data} itemsFirst={itemsFirst} />}
    </DialogRoot>
  );
}

function EditForm({ job, close, cfg, data, itemsFirst }: { job: JobJSON; close: () => void; cfg: UrgencyConfig; externos: { id: string; name: string }[]; data: NewJobData | null; itemsFirst?: boolean }) {
  const router = useRouter();
  const { openRefund } = useJobDialogs();
  const [pending, start] = useTransition();
  const m = useMoney(job);
  const [urg, setUrg] = useState<Urgency>(job.urgency);
  const [lines, setLines] = useState<Line[]>(() =>
    job.items.map((i) => ({
      key: i.id,
      jobItemId: i.id,
      serviceItemId: i.serviceItemId ?? "",
      code: i.code,
      name: i.categoryCode === "OT" ? (i.detail ?? i.name) : i.name,
      unit: i.unit ?? "",
      pricingMode: i.pricingMode,
      basePrice: i.basePrice,
      frozenFactor: i.factor,
      unitHours: i.quantity ? i.hours / i.quantity : 0,
      quantity: i.quantity,
      isCustom: i.categoryCode === "OT",
      detail: i.detail ?? "",
      done: !!i.doneAt,
    })),
  );
  const [showItems, setShowItems] = useState(!!itemsFirst);
  const [extra, setExtra] = useState(job.complexityExtra);
  // Descuento, curso, profesor y responsable no se tocan aquí (pedido de Mark, 27/11).
  const discount = job.discount;
  const course = job.course ?? "";
  const professor = job.professor ?? "";
  const [title, setTitle] = useState(job.title);
  const [reason, setReason] = useState("");
  const [needReason, setNeedReason] = useState(false);
  const reasonRef = useRef<HTMLTextAreaElement>(null);

  const pct = urg === job.urgency ? job.urgencyPct : cfg[urg].pct;
  const subtotal = round2(lines.reduce((a, l) => a + lineTotal(l, l.frozenFactor ?? 1), 0));
  const price = Math.max(0, round2(subtotal * (1 + pct / 100) + extra - discount));
  const total = round2(price + m.extras);
  const overpaid = round2(Math.max(0, m.paid - total));
  const pendingAfter = round2(Math.max(0, total - m.paid));

  // Vista previa de la entrega según el plazo del nivel.
  const [openedAt] = useState(() => Date.now());
  // Con ítems nuevos el plazo corre de nuevo desde hoy, como un pedido nuevo (Mark, 28/11).
  const addedNew = lines.some((l) => !l.jobItemId);
  const restartTo = addedNew && ["terminado", "en_revision", "finalizado"].includes(job.status) ? (job.responsibleId || job.externoId ? "En proceso" : "Confirmado · por tomar") : null;
  const preview = useMemo(() => {
    if (addedNew) {
      const h = cfg[urg].hours;
      const d = new Date(openedAt + h * 3_600_000);
      if (h >= 48) return new Date(`${dayKey(d)}T18:00:00-05:00`);
      d.setMinutes(0, 0, 0);
      d.setHours(d.getHours() + 1);
      return d;
    }
    if (urg === job.urgency) return null;
    const byPlazo = new Date(openedAt + cfg[urg].hours * 3_600_000);
    const up = cfg[urg].pct > job.urgencyPct;
    const cur = new Date(job.dueAt);
    return up ? (byPlazo < cur ? byPlazo : cur) : byPlazo > cur ? byPlazo : cur;
  }, [urg, job.urgency, job.urgencyPct, job.dueAt, cfg, openedAt, addedNew]);

  const save = () =>
    start(async () => {
      const r = await editJob({
        jobId: job.id,
        urgency: urg,
        items: lines.map((l) => ({
          serviceItemId: l.serviceItemId,
          jobItemId: l.jobItemId,
          quantity: l.quantity,
          ...(l.isCustom ? { detail: l.detail, customPrice: l.basePrice, hours: l.unitHours } : {}),
        })),
        complexityExtra: extra,
        discount,
        course: course || undefined,
        professor: professor || undefined,
        section: job.section ?? undefined,
        title,
        reason,
      });
      if (!r.ok) return void toast.error(r.error);
      router.refresh();
      // Si quedó pagado de más, primero un aviso que se lee con calma; la devolución se abre desde ahí.
      if (r.data && r.data.overpaid > 0) return void setOverDone(r.data.overpaid);
      toast.success("Cambios guardados.");
      close();
    });
  const [overDone, setOverDone] = useState<number | null>(null);

  if (overDone !== null)
    return (
      <D.Portal>
        <D.Overlay className="overlay fixed inset-0 z-50 bg-scrim backdrop-blur-[3px]" />
        <D.Content
          aria-describedby={undefined}
          className="modal fixed top-1/2 left-1/2 z-50 w-[calc(100vw-24px)] max-w-[520px] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-2xl border bg-side p-6 shadow-[0_30px_80px_rgba(0,0,0,0.5)] focus:outline-none [&_*]:leading-[normal]"
        >
          <div className="flex items-start gap-4">
            <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-warning/15 text-warning">
              <Undo2 className="size-6" strokeWidth={1.8} />
            </span>
            <div>
              <p className="flex items-center gap-2 text-[14px] text-success">
                <Check className="size-4" strokeWidth={2.6} /> Cambios guardados
              </p>
              <D.Title className="mt-1 text-[22px] font-semibold tracking-[-0.01em]">Hay que hacer una devolución</D.Title>
              <p className="mt-2 text-[15px] text-fg-2">
                Con el precio nuevo, el cliente pagó <b className="font-semibold text-warning">{formatMoney(overDone)}</b> de más. Regístralo como devolución para que las cuentas cuadren.
              </p>
            </div>
          </div>
          <div className="mt-6 flex justify-end gap-3">
            <button type="button" onClick={close} className="press h-11 rounded-lg border bg-surface px-5 text-[15px] font-medium">
              Más tarde
            </button>
            <button
              type="button"
              autoFocus
              onClick={() => {
                close();
                openRefund({ jobId: job.id, amount: overDone, reason: "pago_de_mas" });
              }}
              className="press inline-flex h-11 items-center gap-2 rounded-lg bg-warning px-5 text-[15px] font-semibold text-bg"
            >
              <Undo2 className="size-5" /> Registrar devolución
            </button>
          </div>
          <p className="mt-4 text-[13px] text-muted">Si lo dejas para después, la ficha lo seguirá avisando con el botón «Devolver».</p>
        </D.Content>
      </D.Portal>
    );

  const changedDir = cfg[urg].pct > job.urgencyPct ? "up" : cfg[urg].pct < job.urgencyPct ? "down" : null;
  const LOOK: Record<Urgency, { sel: string; icon: ReactNode; desc: string }> = {
    normal: { sel: "border-fg bg-line/60", icon: <Layers className="size-6" strokeWidth={1.6} />, desc: "Entrega en plazo estándar" },
    alta: { sel: "border-warning bg-warning/10", icon: <Zap className="size-6 text-warning" strokeWidth={1.8} />, desc: "Entrega prioritaria" },
    urgente: { sel: "border-danger bg-danger/10", icon: <Flame className="size-6 text-danger" strokeWidth={1.8} />, desc: "Entrega inmediata" },
  };
  const label = (icon: ReactNode, text: ReactNode) => (
    <p className="mb-2 flex items-center gap-3 text-[16px] font-medium">
      <span className="text-muted [&>svg]:size-5">{icon}</span>
      {text}
    </p>
  );

  return (
    <D.Portal>
      <D.Overlay className="overlay fixed inset-0 z-50 bg-scrim backdrop-blur-[3px]" />
      <D.Content
        aria-describedby={undefined}
        className="modal fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-24px)] w-[calc(100vw-24px)] max-w-[1020px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border bg-side shadow-[0_30px_80px_rgba(0,0,0,0.5)] focus:outline-none [&_*]:leading-[normal]"
      >
        <header className="flex items-center justify-between gap-4 border-b border-line px-6 py-5">
          <div className="flex items-center gap-4">
            <span className="grid size-[52px] shrink-0 place-items-center rounded-xl border bg-surface">
              <Layers className="size-6 text-fg-2" strokeWidth={1.6} />
            </span>
            <div>
              <D.Title className="text-[24px] font-semibold tracking-[-0.02em]">Editar trabajo</D.Title>
              <p className="mt-1 text-[15px] text-muted">
                {job.code} · {job.title}
              </p>
            </div>
          </div>
          <D.Close aria-label="Cerrar" className="press grid size-10 place-items-center rounded-lg text-muted hover-fine:hover:text-fg">
            <X className="size-5" />
          </D.Close>
        </header>

        <div className="scroll-thin flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-6 [&>*]:shrink-0 py-5">
          <div>
            {label(
              <Zap strokeWidth={1.7} />,
              <>
                Prioridad <span className="font-normal text-muted">(urgencia)</span>
              </>,
            )}
            <div role="radiogroup" aria-label="Prioridad" className="grid gap-3 sm:grid-cols-3">
              {URGENCIES.map((u) => {
                const on = urg === u;
                return (
                  <button
                    key={u}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setUrg(u)}
                    className={cn("press relative flex items-center gap-4 rounded-xl border px-4 py-3.5 text-left transition-colors", on ? LOOK[u].sel : "bg-surface hover-fine:hover:border-border-strong")}
                  >
                    <span className="grid size-11 shrink-0 place-items-center rounded-full bg-line/70">{LOOK[u].icon}</span>
                    <span className="min-w-0">
                      <span className="block text-[17px] font-semibold">
                        {URGENCY_LABEL[u]}
                        {u === job.urgency && u !== urg && <span className="ml-2 text-xs font-normal text-faint">antes</span>}
                      </span>
                      <span className="block text-[14px] text-muted">{LOOK[u].desc}</span>
                      <span className="block text-[14px] text-muted">
                        ≈ {formatDeadline(cfg[u].hours)} · {cfg[u].pct ? <span className={u === "urgente" ? "text-danger" : "text-warning"}>+{cfg[u].pct} %</span> : "Sin recargo"}
                      </span>
                    </span>
                    {on && (
                      <span className={cn("pop-in absolute top-3 right-3 grid size-6 place-items-center rounded-full text-bg", u === "urgente" ? "bg-danger" : u === "alta" ? "bg-warning" : "bg-fg")}>
                        <Check className="size-4" strokeWidth={3} />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex items-start gap-3.5 rounded-xl border bg-surface px-4 py-3.5">
              <CalendarDays className="mt-0.5 size-5 text-muted" strokeWidth={1.6} />
              <div>
                <p className="text-[14px] text-muted">{addedNew ? "Entrega · plazo nuevo desde hoy" : "Entrega · se ajusta al plazo"}</p>
                <p className="mt-1 text-[18px] font-semibold">
                  {preview ? (
                    <>
                      {dayKey(preview) === todayLima() ? "Hoy" : `${weekdayShort(preview)} ${dayMonthNum(preview)}`} {timeLima(preview)}{" "}
                      <span className="text-[14px] font-normal text-faint line-through">
                        {weekdayShort(job.dueAt)} {dayMonthNum(job.dueAt)}
                      </span>
                    </>
                  ) : (
                    <>
                      {weekdayShort(job.dueAt)} {dayMonthNum(job.dueAt)} {timeLima(job.dueAt)}
                    </>
                  )}
                </p>
              </div>
            </div>
            <button type="button" onClick={() => setShowItems((v) => !v)} className="press flex items-start gap-3.5 rounded-xl border bg-surface px-4 py-3.5 text-left hover-fine:hover:border-border-strong">
              <Tag className="mt-0.5 size-5 text-muted" strokeWidth={1.6} />
              <div className="min-w-0 flex-1">
                <p className="text-[14px] text-muted">Ítems · adicional</p>
                <p className="mt-1 text-[18px] font-semibold">
                  {lines.length} {lines.length === 1 ? "ítem" : "ítems"} · {formatMoney(extra)}
                </p>
              </div>
              <span className="mt-6 inline-flex items-center gap-1 text-[14px] text-muted">
                {showItems ? "Ocultar" : "Editar"}
                <ChevronDown className={cn("size-4 transition-transform duration-200", showItems && "rotate-180")} />
              </span>
            </button>
          </div>

          {showItems && (
            <div className="enter rounded-xl border bg-surface px-4 py-3.5">
              {label(<Layers strokeWidth={1.6} />, "Ítems del trabajo")}
              {data ? (
                <LinesEditor lines={lines} setLines={setLines} tarifario={data.tarifario} factor={job.cycle ? (data.cycleFactors[String(job.cycle)] ?? 1) : 1} cycle={job.cycle} />
              ) : (
                <p className="text-xs text-faint">Cargando el tarifario…</p>
              )}
            </div>
          )}

          <div className="grid gap-5 sm:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
            <div>
              {label(<CircleDollarSign strokeWidth={1.6} />, "Adicional por complejidad")}
              <Stepper label="Adicional por complejidad" value={extra} step={1} prefix="S/" decimals={2} onChange={setExtra} className="h-11 bg-bg/60" />
            </div>
            <label className="block">
              {label(<FileText strokeWidth={1.6} />, "Qué pide")}
              <textarea value={title} onChange={(e) => setTitle(e.target.value)} rows={2} className="w-full resize-y rounded-lg border bg-bg/60 px-3.5 py-2.5 text-[15px] outline-none focus:border-muted" />
            </label>
          </div>

          {addedNew && (
            <p className="enter flex items-start gap-3 rounded-xl border border-warning-line bg-warning/[0.06] px-4 py-3 text-[14.5px]">
              <RotateCcw className="mt-0.5 size-5 shrink-0 text-warning" strokeWidth={1.8} />
              <span>
                <b className="font-semibold text-warning">Agregaste ítems: cuenta como pedido nuevo.</b> El plazo de entrega empieza de nuevo desde hoy
                {restartTo ? (
                  <>
                    {" "}y el trabajo vuelve a <b className="font-semibold">{restartTo}</b>
                    {job.status === "finalizado" ? " aunque esté finalizado" : ""}.
                  </>
                ) : (
                  "."
                )}{" "}
                Lo ya marcado como hecho se mantiene.
              </span>
            </p>
          )}

          <div className="overflow-hidden rounded-xl border bg-surface">
            <div className="flex items-center gap-3 border-b border-line px-4 py-3 text-[16px] font-medium">
              <BarChart3 className="size-5 text-muted" strokeWidth={1.6} /> Así queda el precio
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-center">
              <div className="px-4 py-3">
                <p className="text-[14px] text-muted">Precio</p>
                <p className="mt-1 text-[20px] font-semibold tabular-nums">
                  {formatMoney(total)} {total !== m.total && <span className="text-[13px] font-normal text-faint line-through">{formatMoney(m.total)}</span>}
                </p>
              </div>
              <div className="border-l border-line px-4 py-3">
                <p className="text-[14px] text-muted">Pagado</p>
                <p className="mt-1 text-[20px] font-semibold text-success tabular-nums">{formatMoney(m.paid)}</p>
              </div>
              <div className="border-line px-4 py-3 max-sm:border-t sm:border-l">
                {overpaid > 0 ? (
                  <>
                    <p className="text-[14px] text-muted">Pagado de más</p>
                    <p className="mt-1 text-[20px] font-semibold text-warning tabular-nums">{formatMoney(overpaid)}</p>
                  </>
                ) : (
                  <>
                    <p className="text-[14px] text-muted">Pendiente</p>
                    <p className={cn("mt-1 text-[20px] font-semibold tabular-nums", pendingAfter > 0 ? "text-warning" : "text-success")}>{formatMoney(pendingAfter)}</p>
                  </>
                )}
              </div>
              <div className="border-line px-4 py-3 max-sm:border-t max-sm:border-l sm:border-l">
                <span
                  className={cn(
                    "inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[14px] font-medium whitespace-nowrap",
                    urg === "urgente" ? "bg-danger/15 text-danger" : urg === "alta" ? "bg-warning/15 text-warning" : "bg-line text-fg-2",
                  )}
                >
                  {urg === "urgente" ? <Flame className="size-4" /> : urg === "alta" ? <Zap className="size-4" /> : <Layers className="size-4" />}
                  {URGENCY_LABEL[urg]} {pct > 0 && <span>+{pct} %</span>}
                </span>
              </div>
            </div>
            {overpaid > 0 && (
              <p className="flex items-center gap-2 border-t border-line px-4 py-2.5 text-[13px] text-warning">
                <Undo2 className="size-4" /> Pagó {formatMoney(overpaid)} de más: al guardar se abre la devolución ya llena para registrarla.
              </p>
            )}
          </div>

          <label data-field="reason" className="-m-1.5 block rounded-xl p-1.5">
            {label(
              <MessageSquare strokeWidth={1.6} />,
              <>
                Motivo <span className="font-normal text-muted">· obligatorio</span>
              </>,
            )}
            <textarea
              ref={reasonRef}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                if (e.target.value.trim().length >= 3) setNeedReason(false);
              }}
              rows={2}
              placeholder="El cliente lo necesita para hoy en la tarde."
              className={cn("w-full resize-y rounded-lg border bg-bg/60 px-3.5 py-2.5 text-[15px] outline-none placeholder:text-faint focus:border-muted", needReason && "border-danger")}
            />
            {needReason && <span className="mt-1.5 block text-[13px] text-danger">Escribe el motivo del cambio para poder guardar.</span>}
          </label>

          {changedDir && (
            <p className="flex gap-3 rounded-xl border bg-surface px-4 py-3 text-[14px] text-fg-2">
              <Info className="mt-0.5 size-[18px] shrink-0 text-muted" />
              {changedDir === "up"
                ? "Sube el precio y la entrega se acorta al plazo del nivel. La diferencia queda pendiente. El atraso se mide contra la nueva fecha."
                : "Baja el precio. Si ya pagó más, se abre la devolución ya llena. Al guardar queda en el Historial con motivo."}
            </p>
          )}
        </div>

        <footer className="flex justify-end gap-3 border-t border-line px-6 py-4">
          <button type="button" onClick={close} className="press h-11 rounded-lg border bg-surface px-5 text-[15px] font-medium">
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => {
              // El botón no se bloquea: si falta el motivo, lo pide y lleva el cursor ahí.
              if (reason.trim().length < 3) {
                setNeedReason(true);
                flashField("reason");
                return;
              }
              save();
            }}
            disabled={pending}
            className="press inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-5 text-[15px] font-medium text-on-primary disabled:opacity-45"
          >
            <Check className="size-5" strokeWidth={2.2} /> Guardar cambios
          </button>
        </footer>
      </D.Content>
    </D.Portal>
  );
}

/* ---------- Anular pedido (RF-63) ---------- */

export function CancelDialog({ job, open, onOpenChange, driveReady }: { job: JobJSON; open: boolean; onOpenChange: (v: boolean) => void; driveReady: boolean }) {
  return (
    <DialogRoot open={open} onOpenChange={onOpenChange}>
      {open && <CancelForm job={job} close={() => onOpenChange(false)} driveReady={driveReady} />}
    </DialogRoot>
  );
}

function CancelForm({ job, close, driveReady }: { job: JobJSON; close: () => void; driveReady: boolean }) {
  const router = useRouter();
  const [, start] = useTransition();
  const m = useMoney(job);
  const [reason, setReason] = useState<CancelInput["reasonKind"] | null>(null);
  const [note, setNote] = useState("");
  const [refund, setRefund] = useState(false);
  const [amount, setAmount] = useState(m.paid);
  const [method, setMethod] = useState<PaymentMethod>("yape");
  const [day, setDay] = useState(todayLima());
  const [op, setOp] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const firstPay = job.payments.find((p) => p.kind === "pago" && !p.voidedAt);
  const done = job.items.filter((i) => i.doneAt).length;

  const confirm = () => {
    if (!reason) return void toast.error("Elige el motivo");
    start(async () => {
      const r = await cancelJob({
        jobId: job.id,
        reasonKind: reason,
        note: note || undefined,
        refund,
        amount: refund ? amount : undefined,
        method: refund ? method : undefined,
        paidDate: day,
        operationNumber: op || undefined,
      });
      if (!r.ok) return void toast.error(r.error);
      toast.success(`${job.code} pasó a Cancelado.`);
      close();
      router.refresh();
    });
  };

  const [custom, setCustom] = useState(false);
  const kept = Math.max(0, round2(m.paid - (refund ? amount : 0)));
  const quick = (label: string, value: number) => {
    const on = !custom && Math.abs(amount - value) < 0.005;
    return (
      <button
        type="button"
        onClick={() => (setCustom(false), setAmount(value))}
        className={cn(
          "press flex h-14 flex-col items-center justify-center rounded-lg border text-[13px] transition-colors",
          on ? "border-warning bg-warning/10 text-fg" : "bg-bg/40 text-fg-2 hover-fine:hover:border-border-strong",
        )}
      >
        {label}
        <span className={cn("mt-0.5 text-[15px] font-semibold tabular-nums", on && "text-warning")}>{formatMoney(value)}</span>
      </button>
    );
  };

  return (
    <D.Portal>
      <D.Overlay className="overlay fixed inset-0 z-50 bg-scrim backdrop-blur-[3px]" />
      <D.Content
        aria-describedby={undefined}
        className="modal fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-24px)] w-[calc(100vw-24px)] max-w-[1080px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border bg-side shadow-[0_30px_80px_rgba(0,0,0,0.5)] focus:outline-none [&_*]:leading-[normal]"
      >
        <header className="flex items-start justify-between gap-4 px-6 pt-5 pb-4">
          <div>
            <p className="text-[15px] text-muted">02 · Trabajos · {job.code}</p>
            <div className="mt-2 flex items-center gap-4">
              <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-danger/15 text-danger">
                <Trash2 className="size-6" strokeWidth={1.7} />
              </span>
              <div>
                <D.Title className="text-[28px] font-semibold tracking-[-0.02em]">Anular pedido</D.Title>
                <p className="mt-0.5 text-[15px] text-muted">Para trabajos que quedaron en el aire. El motivo queda en la ficha, en Pagos y en el Historial.</p>
              </div>
            </div>
          </div>
          <D.Close aria-label="Cerrar" className="press grid size-10 place-items-center rounded-lg text-muted hover-fine:hover:text-fg">
            <X className="size-6" />
          </D.Close>
        </header>

        <div className="scroll-thin flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-6 [&>*]:shrink-0 pb-5">
          <div className="grid items-center gap-4 rounded-xl border bg-surface px-5 py-4 md:grid-cols-[52px_minmax(0,1fr)_auto]">
            <span className="hidden size-[52px] place-items-center rounded-xl bg-line md:grid">
              <FileText className="size-6 text-fg-2" strokeWidth={1.6} />
            </span>
            <div className="min-w-0 md:border-l md:border-line md:pl-5">
              <p className="font-mono text-[14px] text-muted">{job.code}</p>
              <p className="mt-0.5 truncate text-[20px] font-semibold">{job.title}</p>
              <p className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[14px] text-fg-2">
                <span className="inline-flex items-center gap-1.5">
                  <UserRound className="size-4 text-muted" /> {job.client.name}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Briefcase className="size-4 text-muted" /> {job.externo?.name ?? job.responsible?.name ?? "Sin tomar"}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CircleCheck className="size-4 text-muted" /> {done} de {job.items.length} ítems hechos
                </span>
              </p>
            </div>
            <dl className="grid grid-cols-3 gap-6 text-center md:border-l md:border-line md:pl-6">
              <div>
                <dt className="text-[14px] text-muted">Precio</dt>
                <dd className="mt-1 text-[20px] font-semibold tabular-nums">{formatMoney(m.total)}</dd>
              </div>
              <div>
                <dt className="text-[14px] text-muted">Pagado</dt>
                <dd className="mt-1 text-[20px] font-semibold tabular-nums">{formatMoney(m.paid)}</dd>
              </div>
              <div>
                <dt className="text-[14px] text-muted">Pendiente</dt>
                <dd className={cn("mt-1 text-[20px] font-semibold tabular-nums", m.pending > 0 && "text-warning")}>{formatMoney(m.pending)}</dd>
              </div>
            </dl>
          </div>

          <div>
            <p className="mb-2.5 text-[17px] font-medium">
              Motivo <span className="text-danger">*</span>
            </p>
            <div data-field="cancelReason" role="radiogroup" aria-label="Motivo" className="grid gap-2.5 rounded-xl sm:grid-cols-4">
              {(Object.keys(CANCEL_REASON) as CancelInput["reasonKind"][]).map((k) => {
                const on = reason === k;
                return (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setReason(k)}
                    className={cn("press flex h-12 items-center gap-3 rounded-lg border px-4 text-[15px] transition-colors", on ? "border-danger bg-danger/10" : "bg-surface hover-fine:hover:border-border-strong")}
                  >
                    <span className={cn("grid size-5 shrink-0 place-items-center rounded-full border-2", on ? "border-danger bg-danger text-bg" : "border-muted")}>
                      {on && <Check className="size-3" strokeWidth={3.5} />}
                    </span>
                    {CANCEL_REASON[k]}
                  </button>
                );
              })}
            </div>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              placeholder="No responde desde el 18/11. Se le escribió 3 veces por WhatsApp."
              className="mt-3 w-full resize-y rounded-lg border bg-bg/60 px-4 py-3 text-[15px] outline-none placeholder:text-faint focus:border-muted"
            />
          </div>

          {m.paid > 0 && (
            <div>
              <p className="mb-2.5 flex items-center gap-2.5 text-[17px] font-medium">
                <Coins className="size-5 text-muted" strokeWidth={1.6} /> Qué hacer con lo pagado · {formatMoney(m.paid)}
              </p>
              <div role="radiogroup" aria-label="Qué hacer con lo pagado" className="grid gap-3 sm:grid-cols-2">
                {(
                  [
                    [false, "Se queda con lo pagado", `Se mantiene el pago de ${formatMoney(m.paid)} y no se devuelve dinero.`, <CircleCheck key="i" className="size-6" strokeWidth={1.6} />],
                    [true, "Devolver dinero", "Se registra la devolución al cliente y el saldo pendiente se anula.", <Undo2 key="i" className="size-6" strokeWidth={1.6} />],
                  ] as const
                ).map(([v, t, d, icon]) => {
                  const on = refund === v;
                  return (
                    <button
                      key={t}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => setRefund(v)}
                      className={cn(
                        "press relative flex items-center gap-4 rounded-xl border px-5 py-4 text-left transition-colors",
                        on ? (v ? "border-warning bg-warning/10" : "border-danger bg-danger/10") : "bg-surface hover-fine:hover:border-border-strong",
                      )}
                    >
                      <span className={cn("grid size-11 shrink-0 place-items-center rounded-full", on ? (v ? "bg-warning/20 text-warning" : "bg-danger/20 text-danger") : "bg-line text-muted")}>{icon}</span>
                      <span className="min-w-0">
                        <span className="block text-[17px] font-semibold">{t}</span>
                        <span className="mt-0.5 block text-[14px] text-muted">{d}</span>
                      </span>
                      {on && (
                        <span className={cn("pop-in absolute top-3 right-3 grid size-6 place-items-center rounded-full text-bg", v ? "bg-warning" : "bg-danger")}>
                          <Check className="size-4" strokeWidth={3} />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {refund && (
            <div className="enter flex flex-col gap-4 rounded-xl border border-warning-line bg-warning/5 p-5">
              <p className="flex items-center gap-2.5 text-[16px] font-medium">
                <Coins className="size-5 text-warning" strokeWidth={1.6} /> Detalles de la devolución
              </p>
              <div className="grid gap-3 lg:grid-cols-[minmax(0,1.2fr)_1fr_1fr_1fr] lg:items-end">
                <div>
                  <p className="mb-2 text-[14px] text-muted">Monto a devolver</p>
                  <Stepper label="Monto a devolver" value={amount} prefix="S/" step={1} decimals={2} max={m.paid} onChange={(v) => (setCustom(true), setAmount(v))} className="h-12 bg-bg/60" />
                </div>
                {quick("Todo lo pagado", m.paid)}
                {firstPay && Math.abs(firstPay.amount - m.paid) > 0.005 ? quick("Solo el adelanto", firstPay.amount) : <span />}
                <button
                  type="button"
                  onClick={() => setCustom(true)}
                  className={cn(
                    "press flex h-14 items-center justify-center rounded-lg border text-[14px] transition-colors",
                    custom ? "border-warning bg-warning/10" : "bg-bg/40 text-fg-2 hover-fine:hover:border-border-strong",
                  )}
                >
                  Otro monto
                </button>
              </div>
              <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_220px_180px]">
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
                          method === x ? "border-warning bg-warning/10 text-fg" : "bg-bg/40 text-fg-2 hover-fine:hover:border-border-strong",
                        )}
                      >
                        <MethodIcon method={x} /> {METHOD_LABEL[x]}
                      </button>
                    ))}
                  </div>
                </div>
                <label className="block">
                  <span className="mb-2 block text-[14px] text-muted">Fecha de devolución</span>
                  <input
                    type="date"
                    value={day}
                    max={todayLima()}
                    onChange={(e) => setDay(e.target.value)}
                    className="h-11 w-full rounded-lg border bg-bg/60 px-3.5 text-[15px] outline-none focus:border-muted dark:[color-scheme:dark]"
                  />
                </label>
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
              <DropZone
                file={file}
                onFile={setFile}
                title="Adjuntar comprobante (opcional) · captura del Yape, Plin o transferencia"
                where={`Drive › ${job.code} › Pagos`}
                disabledHint={driveReady ? null : "Drive sin conectar."}
              />
            </div>
          )}

          <div className="flex gap-4 rounded-xl border bg-surface px-5 py-4 text-[14px] text-fg-2">
            <Info className="mt-0.5 size-5 shrink-0 text-muted" />
            <div>
              <p className="mb-1.5 text-[16px] font-medium text-fg">Qué pasa al anular</p>
              <p>
                • Pasa a <span className="text-danger">Cancelado</span>: sale de Por tomar, de la Agenda y del Inicio.
              </p>
              {done > 0 && (
                <p>
                  • Lo hecho ({done} {done === 1 ? "ítem" : "ítems"}) queda a nombre de quien lo hizo.
                </p>
              )}
              <p>• No se borra: se ve en Trabajos › Todos y en el Historial. Se puede reabrir si no se devolvió dinero.</p>
            </div>
          </div>
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-6 py-4">
          <p className="text-[15px]">
            <span className="block text-muted">Después de anular</span>
            <span className="text-danger">
              Cancelado · {refund ? `devuelve ${formatMoney(amount)} · ` : ""}se queda {formatMoney(kept)}
            </span>
          </p>
          <div className="flex gap-3">
            <button type="button" onClick={close} className="press h-12 rounded-lg border bg-surface px-6 text-[15px] font-medium">
              Volver
            </button>
            <HoldButton onConfirm={confirm} blocked={!reason} onBlocked={() => flashField("cancelReason", "Elige el motivo")} className={cn("h-12 px-5 text-[15px]", !reason && "opacity-60")}>
              <AlertTriangle className="size-5" /> Mantén 2 s para anular
            </HoldButton>
          </div>
        </footer>
      </D.Content>
    </D.Portal>
  );
}

/* ---------- Anular un pago (RF-16, solo admin) ---------- */

export function VoidPaymentDialog({ payment, onClose }: { payment: { id: string; amount: number; label: string } | null; onClose: () => void }) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [pending, start] = useTransition();
  return (
    <DialogRoot open={!!payment} onOpenChange={(v) => !v && onClose()}>
      {payment && (
        <DialogContent
          title={`Anular ${payment.label.toLowerCase()} de ${formatMoney(payment.amount)}`}
          description="No se borra: queda tachado con quién, cuándo y por qué. Ese monto vuelve a quedar pendiente."
          footer={
            <>
              <Button size="md" onClick={onClose}>
                Volver
              </Button>
              <Button
                size="md"
                variant="danger"
                disabled={pending}
                onClick={() =>
                  reason.trim().length < 3
                    ? flashField("voidReason", "Escribe el motivo")
                    : start(async () => {
                        const r = await voidPayment(payment.id, reason);
                        if (!r.ok) return void toast.error(r.error);
                        toast.success("Pago anulado.");
                        onClose();
                        router.refresh();
                      })
                }
              >
                Anular pago
              </Button>
            </>
          }
        >
          <Field label="Motivo · obligatorio">
            <Textarea data-field="voidReason" autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="La captura era de otro pedido" className="min-h-14" />
          </Field>
        </DialogContent>
      )}
    </DialogRoot>
  );
}
