"use client";

import "./payment-skin.css";
import "./new-job-skin.css";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import * as D from "@radix-ui/react-dialog";
import {
  RotateCcw,
  Bell,
  CalendarDays,
  Check,
  ChevronDown,
  ExternalLink,
  ClipboardList,
  Coins,
  FileText,
  FolderOpen,
  Info,
  Layers,
  Link2,
  ListChecks,
  SlidersHorizontal,
  Tag,
  UploadCloud,
  User,
  X,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { flashField } from "@/lib/flash-field";
import { clientContext, createJob, sameCourseJobs, type ClientContext, type ClientHit, type CourseMatch } from "@/actions/jobs";
import type { NewJobData } from "@/actions/catalog";
import { computeTotal, cycleFactor, formatDeadline, METHOD_LABEL, METHODS, round2, URGENCIES, URGENCY_LABEL } from "@/lib/domain";
import { dayKey, dayMonth, timeLima, todayLima } from "@/lib/dates";
import { cn, formatMoney } from "@/lib/utils";
import { createJobSchema } from "@/lib/validation/jobs";
import type { PaymentMethod, Urgency } from "@/db/schema";
import { DialogContent, DialogRoot } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { DatePicker, Dropdown } from "@/components/ui/date-picker";
import { MethodIcon } from "@/components/ui/method-icon";
import { Fold, MoreFields } from "@/components/ui/more-fields";
import { Stepper } from "@/components/ui/stepper";
import { DropZone } from "@/components/ui/drop-zone";
import { ClientCard, ClientPicker, type NewClient } from "@/components/jobs/client-picker";
import { LinesEditor, lineTotal, type Line } from "@/components/jobs/lines-editor";
import { ClientSummaryDialog, type SummaryData } from "@/components/jobs/client-summary";
import { queueJobFiles } from "@/components/jobs/upload-job-file";
import { uploadReceipt } from "@/components/payments/upload-receipt";

async function attachAdvanceReceipt(paymentId: string, file: File) {
  try {
    await uploadReceipt(paymentId, file);
    toast.success("Captura del adelanto guardada en Drive.");
  } catch (e) {
    toast.error(`El adelanto quedó registrado sin captura: ${e instanceof Error ? e.message : "no se pudo subir"}. Adjúntala desde Pagos.`);
  }
}

export type NewJobPrefill = {
  client?: ClientHit;
  continues?: {
    id: string;
    code: string;
    title: string;
    finishedAt: string | null;
    cycle: number;
    course: string | null;
    professor: string | null;
    section: string | null;
    retake?: boolean;
  };
};

type Who = "pozo" | "yo" | "externo";

/** Fecha de entrega según el plazo de la urgencia (RF-57). */
function dueFor(hours: number) {
  const d = new Date(Date.now() + hours * 3_600_000);
  if (hours >= 48) return { day: dayKey(d), time: "18:00" };
  d.setMinutes(0, 0, 0);
  d.setHours(d.getHours() + 1);
  return { day: dayKey(d), time: timeLima(d) };
}

export function NewJobDialog({ open, onOpenChange, data, prefill }: { open: boolean; onOpenChange: (v: boolean) => void; data: NewJobData | null; prefill: NewJobPrefill | null }) {
  return (
    <DialogRoot open={open} onOpenChange={onOpenChange}>
      {open && data && <NewJobForm data={data} prefill={prefill} close={() => onOpenChange(false)} />}
    </DialogRoot>
  );
}

function NewJobForm({ data, prefill, close }: { data: NewJobData; prefill: NewJobPrefill | null; close: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const cont = prefill?.continues;

  const [client, setClient] = useState<ClientHit | null>(prefill?.client ?? null);
  const [newClient, setNewClient] = useState<NewClient | null>(null);
  const [loadedCtx, setCtx] = useState<ClientContext | null>(null);
  const [cycle, setCycle] = useState<number | null>(cont?.cycle ?? prefill?.client?.cycle ?? null);
  const [course, setCourse] = useState(cont?.course ?? "");
  const [professor, setProfessor] = useState(cont?.professor ?? "");
  const [section, setSection] = useState(cont?.section ?? "");
  const [title, setTitle] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [extra, setExtra] = useState(0);
  const [urgency, setUrgency] = useState<Urgency>("normal");
  const initialDue = dueFor(data.urgency.normal.hours);
  const [dueDay, setDueDay] = useState(initialDue.day);
  const [dueTime, setDueTime] = useState(initialDue.time);
  const [status, setStatus] = useState<"cotizacion" | "confirmado">("cotizacion");
  const [statusTouched, setStatusTouched] = useState(false);
  const [advance, setAdvance] = useState(0);
  const [advanceTouched, setAdvanceTouched] = useState(false);
  const [method, setMethod] = useState<PaymentMethod>("yape");
  const [op, setOp] = useState("");
  const [receipt, setReceipt] = useState<File | null>(null);
  const [who, setWho] = useState<Who>("pozo");
  const [externoId, setExternoId] = useState<string>("");
  const [files, setFiles] = useState<File[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [matches, setMatches] = useState<CourseMatch[]>([]);
  const [linkTo, setLinkTo] = useState<string | null>(cont?.id ?? null);
  const [dupAsk, setDupAsk] = useState<{ code: string } | null>(null);
  const [summary, setSummary] = useState<SummaryData | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  // Al elegir al cliente: avisos y preferencias (RF-38, RF-45, RF-46).
  useEffect(() => {
    if (!client) return;
    let alive = true;
    clientContext(client.id).then((c) => {
      if (!alive || !c) return;
      setCtx(c);
      setCycle((v) => v ?? c.client.cycle ?? null);
    });
    return () => {
      alive = false;
    };
  }, [client]);

  const ctx = client && loadedCtx?.client.id === client.id ? loadedCtx : null;

  // RF-35: aviso de trabajos del mismo curso (con un respiro al escribir).
  useEffect(() => {
    const t = setTimeout(async () => {
      setMatches(
        await sameCourseJobs({
          clientId: client?.id,
          course,
          professor,
          university: client?.university ?? newClient?.university,
          dueDate: dueDay,
        }),
      );
    }, 350);
    return () => clearTimeout(t);
  }, [course, professor, client, newClient?.university, dueDay]);

  const factor = cycleFactor(data.cycleFactors, cycle);
  const pct = data.urgency[urgency].pct;
  const totals = useMemo(
    () =>
      computeTotal(
        lines.map((l) => ({
          basePrice: l.basePrice,
          quantity: l.quantity,
          pricingMode: l.pricingMode,
          hours: l.unitHours,
        })),
        factor,
        pct,
        extra,
      ),
    [lines, factor, pct, extra],
  );
  const total = totals.total;
  const advanceValue = advanceTouched ? advance : round2(total / 2);

  const prefixPreview = useMemo(() => {
    const first = lines.find((l) => !l.isCustom);
    if (!first) return lines.length ? "OT" : "··";
    return data.tarifario.find((t) => t.id === first.serviceItemId)?.categoryCode === "PC" ? "PC" : first.code.split("-")[0].slice(0, 2);
  }, [lines, data.tarifario]);
  const yy = todayLima().slice(2, 4);
  const clientName = client?.name ?? newClient?.name ?? "";

  const changeUrgency = (u: Urgency) => {
    setUrgency(u);
    const d = dueFor(data.urgency[u].hours);
    setDueDay(d.day);
    setDueTime(d.time);
  };

  const submit = (force = false) => {
    const payload = {
      clientId: client?.id,
      newClient:
        !client && newClient
          ? {
              ...newClient,
              // El ciclo se pide una sola vez, en el pedido (Mark, 28/11).
              cycle: cycle ?? newClient.cycle,
              university: newClient.university || undefined,
              career: newClient.career || undefined,
            }
          : undefined,
      cycle: cycle ?? 0,
      course: course || undefined,
      professor: professor || undefined,
      section: section || undefined,
      title,
      items: lines.map((l) => ({
        serviceItemId: l.serviceItemId,
        quantity: l.quantity,
        ...(l.isCustom ? { detail: l.detail, customPrice: l.basePrice, hours: l.unitHours } : {}),
      })),
      complexityExtra: extra,
      dueDate: dueDay,
      dueTime,
      urgency,
      initialStatus: status,
      advance: status === "confirmado" && advanceValue > 0 ? { amount: advanceValue, method, operationNumber: op || undefined } : undefined,
      who,
      externoId: who === "externo" ? externoId || undefined : undefined,
      continuesJobId: linkTo ?? undefined,
      software: ctx?.client.software ?? undefined,
      deliveryFormat: ctx?.client.usualFormat ?? undefined,
    };
    const check = createJobSchema.safeParse(payload);
    const errs: Record<string, string> = {};
    if (!payload.clientId && !payload.newClient) errs.clientId = "Elige o registra al cliente";
    if (!check.success)
      for (const i of check.error.issues) {
        const k = String(i.path[0] ?? "form");
        errs[k] ??= i.message;
      }
    if (Object.keys(errs).length) {
      setErrors(errs);
      // Lleva a la primera casilla que falta, en el orden de la ventana, y la ilumina (Mark, 28/11).
      const first = FIELD_ORDER.find((k) => errs[k]) ?? Object.keys(errs)[0];
      toast.error(errs[first] ?? "Revisa el formulario");
      flashField(first === "newClient" ? "clientId" : first);
      return;
    }
    setErrors({});
    // RF-37: si el cliente ya tiene un trabajo abierto del mismo curso, se pregunta.
    if (!force && ctx && !linkTo) {
      const same = ctx.openJobs.find((j) => course && j.course && j.course.toLowerCase() === course.toLowerCase());
      if (same) {
        setDupAsk({ code: same.code });
        return;
      }
    }
    start(async () => {
      const r = await createJob(payload);
      if (!r.ok) {
        toast.error(r.error);
        if (r.fieldErrors) setErrors(Object.fromEntries(Object.entries(r.fieldErrors).map(([k, v]) => [k, v?.[0] ?? ""])));
        return;
      }
      toast.success(`${r.data!.code} creado${status === "cotizacion" ? " como cotización" : ""}.`);
      // RF-24: los archivos se suben a Recibido desde la ficha, con su avance y reintento.
      if (data.driveReady) {
        queueJobFiles(r.data!.id, files);
        if (receipt && r.data!.advancePaymentId) void attachAdvanceReceipt(r.data!.advancePaymentId, receipt);
      } else if (files.length || receipt) toast.message("Drive sin conectar: sube los archivos desde la ficha cuando el admin lo conecte.");
      close();
      router.push(`/trabajos/${r.data!.code}`);
      router.refresh();
    });
  };

  const summaryData: SummaryData = {
    code: `${prefixPreview}${yy}-···`,
    date: new Date().toISOString(),
    clientName: clientName || "Cliente",
    course: course || null,
    cycle,
    dueAt: new Date(`${dueDay}T${dueTime}:00-05:00`).toISOString(),
    urgency,
    deadlineLabel: formatDeadline(data.urgency[urgency].hours),
    lines: lines.map((l) => ({
      name: l.isCustom ? l.detail || "Pedido personalizado" : l.name,
      quantity: l.quantity,
      unit: l.unit,
      amount: lineTotal(l, factor),
    })),
    subtotal: totals.subtotal,
    surcharge: totals.surcharge,
    extra,
    total,
    paid: status === "confirmado" ? advanceValue : 0,
    studio: data.studio,
    clientPhone: client?.whatsapp ?? newClient?.whatsapp ?? null,
    isQuote: status === "cotizacion",
  };

  // Pasos de arriba (rediseño 28/11): se marcan solos según lo llenado; clic lleva a la sección.
  // Los pasos avanzan en orden (Mark, 28/11): un paso solo se marca si los anteriores ya están,
  // y Cobro solo cuando eligieron Cotización o Confirmado con el adelanto completo.
  const raw = [
    !!(client || (newClient?.name.trim() && newClient.whatsapp.replace(/\D/g, "").length >= 9)),
    !!(cycle && title.trim() && lines.length),
    !!lines.length && statusTouched && (status === "cotizacion" || (advanceValue + 0.004 >= round2(total / 2) && (who !== "externo" || !!externoId))),
    files.length > 0,
  ];
  const stepsDone = raw.map((d, i) => d && raw.slice(0, i).every(Boolean));
  const firstOpen = stepsDone.slice(0, 3).findIndex((d) => !d);
  const curStep = firstOpen === -1 ? 3 : firstOpen;
  const goSection = (i: number) => document.getElementById(`nj-sec-${i}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  const pick = (on: boolean) => (on ? "border-info-line bg-info-soft text-info" : "bg-bg/40 text-fg-2 hover-fine:hover:border-border-strong");
  const halfShort = status === "confirmado" && advanceValue + 0.004 < round2(total / 2);
  const dmy = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
  const quick: [ReactNode, string, ReactNode][] = [
    [<User key="i" />, "Cliente", clientName || "—"],
    [<CalendarDays key="i" />, "Entrega", `${dmy(dueDay)} · ${dueTime}`],
    [
      <Zap key="i" />,
      "Urgencia",
      <span key="v" className={cn("rounded-md px-2 py-0.5 text-[13px]", urgency === "urgente" ? "bg-danger/20 text-danger" : urgency === "alta" ? "bg-warning/20 text-warning" : "bg-line text-fg-2")}>
        {URGENCY_LABEL[urgency]}
      </span>,
    ],
    [
      <Coins key="i" />,
      "Total",
      <b key="v" className="font-semibold tabular-nums">
        {formatMoney(total)}
      </b>,
    ],
    [<Layers key="i" />, "Estado inicial", status === "cotizacion" ? "Cotización" : "Confirmado"],
  ];

  // Curso, profesor y sección van en «Opcionales», junto a universidad y carrera del cliente nuevo (Mark, 28/11).
  const optionalSummary = [course, professor, section && `secc. ${section}`].filter(Boolean).join(" · ");
  const courseFields = (
    <div className="grid gap-3 sm:grid-cols-[1.4fr_1fr_120px]">
      <Field label="Curso">
        <Input value={course} onChange={(e) => setCourse(e.target.value)} placeholder="Taller de Diseño 3" />
      </Field>
      <Field label="Profesor">
        <Input value={professor} onChange={(e) => setProfessor(e.target.value)} placeholder="Sin indicar" />
      </Field>
      <Field label="Sección">
        <Input value={section} onChange={(e) => setSection(e.target.value)} placeholder="B" />
      </Field>
    </div>
  );

  return (
    <>
      <D.Portal>
        <D.Overlay className="overlay fixed inset-0 z-50 bg-scrim backdrop-blur-[3px]" />
        <D.Content
          className="payment-skin new-job-skin modal fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-24px)] w-[calc(100vw-24px)] max-w-[1240px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border bg-side shadow-[0_30px_80px_rgba(0,0,0,0.5)] focus:outline-none [&_*]:leading-[normal]"
        >
          <header className="flex flex-wrap items-center justify-between gap-4 border-b border-line px-6 py-4">
            <div className="flex items-center gap-4">
              <span className="new-job-heading-icon grid size-[52px] shrink-0 place-items-center rounded-2xl border border-info-line bg-info-soft">
                <ClipboardList className="size-6 text-info" strokeWidth={1.6} />
              </span>
              <div>
                <p className="font-mono text-[12px] text-muted">02 · Trabajos · nuevo</p>
                <D.Title className="mt-1 text-[24px] font-semibold tracking-[-0.02em]">{cont ? (cont.retake ? "Nuevo pedido desde este" : "Continuar en nuevo trabajo") : "Registrar pedido"}</D.Title>
                <D.Description className="sr-only">Selecciona el cliente, detalla el pedido y configura su entrega y cobro.</D.Description>
              </div>
            </div>
            <ol aria-label="Pasos" className="hidden flex-1 items-start justify-center md:flex">
              {["Cliente", "Pedido", "Cobro", "Archivos"].map((s, i) => {
                const done = stepsDone[i] && i !== curStep;
                const filled = i <= curStep || stepsDone[i];
                const cur = i === curStep;
                return (
                  <li key={s} className="relative flex w-28 flex-col items-center gap-1.5">
                    {i > 0 && (
                      <span className="absolute top-[13px] right-1/2 -left-1/2 h-0.5 overflow-hidden rounded-full bg-border">
                        {/* La línea se llena de izquierda a derecha al avanzar. */}
                        <span className={cn("block h-full origin-left bg-warning/70 transition-transform duration-500 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none", filled ? "scale-x-100" : "scale-x-0")} />
                      </span>
                    )}
                    <button
                      type="button"
                      aria-label={`Ir a ${s}`}
                      aria-current={cur ? "step" : undefined}
                      onClick={() => goSection(i)}
                      className={cn(
                        "press relative z-[1] grid size-7 place-items-center rounded-full text-[13px] font-semibold tabular-nums transition-[background-color,border-color,color,transform] duration-300",
                        cur && "scale-110 shadow-[0_0_0_4px_color-mix(in_srgb,var(--warning)_20%,transparent)]",
                        done ? "bg-success text-bg" : cur ? "bg-warning text-bg" : "border-2 border-border-strong bg-side text-muted",
                      )}
                    >
                      {done ? <Check key="ok" className="step-pop size-4" strokeWidth={3} /> : i + 1}
                    </button>
                    <span className={cn("text-[14px]", cur ? "font-medium text-warning" : done ? "text-fg" : "text-muted")}>{s}</span>
                  </li>
                );
              })}
            </ol>
            <D.Close aria-label="Cerrar" className="press grid size-10 place-items-center rounded-lg text-muted hover-fine:hover:text-fg">
              <X className="size-5" />
            </D.Close>
          </header>

          <div className="new-job-layout grid min-h-0 flex-1 lg:grid-cols-[minmax(0,1fr)_340px]">
            <div className="new-job-main scroll-thin flex min-h-0 min-w-0 flex-col gap-4 overflow-y-auto p-5 [&>*]:shrink-0">
              {cont && (
                <div className="flex items-start gap-3 rounded-xl border bg-surface px-4 py-3 text-[14px]">
                  <Link2 className="mt-0.5 size-4 shrink-0 text-fg-2" />
                  <p>
                    {cont.retake ? "Retoma" : "Continúa"}{" "}
                    <b className="font-medium">
                      {cont.code} · {cont.title}
                    </b>
                    <span className="mt-0.5 block text-[13px] text-muted">Copiamos cliente, curso, profesor y ciclo. Agrega solo lo nuevo.</span>
                  </p>
                </div>
              )}

              <Section id={0} n="01" title={newClient ? "Cliente nuevo" : "Cliente"}>
                {client ? (
                  <ClientCard c={ctx ? { ...client, jobs: ctx.client.jobs, debt: ctx.client.debt } : client} onChange={cont ? undefined : () => setClient(null)} />
                ) : (
                  <div data-field="clientId" className="-m-1.5 rounded-xl p-1.5">
                    <ClientPicker onPick={setClient} newClient={newClient} setNewClient={setNewClient} error={errors.clientId || errors.newClient} optional={courseFields} optionalSummary={optionalSummary} />
                  </div>
                )}
                {!newClient && (
                  <MoreFields label="Opcionales" hint="curso, profesor y sección" summary={optionalSummary}>
                    {courseFields}
                  </MoreFields>
                )}
                {ctx && !cont && ctx.finished.length > 0 && (
                  <PastJobs
                    jobs={linkTo ? ctx.finished.filter((f) => f.id === linkTo) : ctx.finished}
                    linked={linkTo}
                    onLink={(id) => {
                      setLinkTo(id);
                      // Al vincular se copian curso y ciclo si aún no se pusieron.
                      const f = ctx.finished.find((x) => x.id === id);
                      if (f) {
                        setCourse((v) => v || f.course || "");
                        setCycle((v) => v ?? f.cycle);
                      }
                    }}
                    onUnlink={() => setLinkTo(null)}
                  />
                )}
              </Section>

              <Section id={1} n="02" title="Pedido" blurred={curStep < 1}>
                <div>
                  <p className="mb-2 flex items-center justify-between text-[14px] text-fg-2">
                    <span>
                      Ciclo de la carrera <span className="text-danger">*</span>
                    </span>
                    {cycle && factor !== 1 ? <span className="font-mono text-[12px] text-muted">×{factor.toFixed(2)} en ítems ×C</span> : null}
                  </p>
                  <div data-field="cycle" role="radiogroup" aria-label="Ciclo de la carrera" className="-m-1.5 rounded-xl p-1.5 grid grid-cols-5 gap-2 sm:grid-cols-10">
                    {Array.from({ length: 10 }, (_, i) => i + 1).map((c) => (
                      <button
                        key={c}
                        type="button"
                        role="radio"
                        aria-checked={cycle === c}
                        onClick={() => setCycle(c)}
                        className={cn("press h-10 rounded-lg border text-[15px] tabular-nums transition-colors", pick(cycle === c))}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                  {errors.cycle && <p className="mt-1.5 text-[13px] text-danger">{errors.cycle}</p>}
                </div>
                <div data-field="title" className="-m-1.5 rounded-xl p-1.5">
                  <Field label="Qué pide" error={errors.title}>
                    <Textarea value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Vivienda de 2 niveles: plano cero, 2 cortes, 2 elevaciones…" className="min-h-[68px]" />
                  </Field>
                </div>
                <div data-field="items" className="-m-1.5 rounded-xl p-1.5">
                  <LinesEditor lines={lines} setLines={setLines} tarifario={data.tarifario} factor={factor} cycle={cycle} error={errors.items} />
                </div>
              </Section>

              <Section id={2} n="03" title="COBRO" blurred={curStep < 2}>

                <div className="flex flex-wrap items-center gap-4">
                  <span className="text-[14px] text-fg-2">
                    Adicional por complejidad <span className="text-[13px] text-faint">opcional</span>
                  </span>
                  <Stepper label="Adicional por complejidad" value={extra} step={1} prefix="S/" onChange={setExtra} className="w-40" />
                </div>
                <div className="grid gap-4 md:grid-cols-[auto_auto_minmax(0,1fr)] md:items-end">
                  <div>
                    <p className="mb-2 text-[14px] text-fg-2">Fecha de entrega</p>
                    <DatePicker value={dueDay} onChange={setDueDay} min={todayLima()} today={todayLima()} label="Fecha de entrega" className="payment-date" />
                  </div>
                  <div>
                    <p className="mb-2 text-[14px] text-fg-2">Hora</p>
                    <label className="flex h-11 w-36 items-center gap-2 rounded-lg border bg-bg/60 px-3 focus-within:border-muted">
                      <input
                        type="time"
                        value={dueTime}
                        onChange={(e) => setDueTime(e.target.value)}
                        aria-label="Hora de entrega"
                        className="min-w-0 flex-1 bg-transparent text-[16px] tabular-nums outline-none [color-scheme:dark]"
                      />
                    </label>
                  </div>
                  <div>
                    <p className="mb-2 flex items-center justify-between text-[14px] text-fg-2">
                      Urgencia <span className="text-[12.5px] text-muted">plazo {formatDeadline(data.urgency[urgency].hours)}</span>
                    </p>
                    <div role="radiogroup" aria-label="Urgencia" className="grid grid-cols-3 gap-2">
                      {URGENCIES.map((u) => (
                        <button
                          key={u}
                          type="button"
                          role="radio"
                          aria-checked={urgency === u}
                          data-urgency={u}
                          onClick={() => changeUrgency(u)}
                          className={cn("press flex h-11 flex-col items-center justify-center rounded-lg border transition-colors", pick(urgency === u))}
                        >
                          <span className="text-[14.5px] font-medium">{URGENCY_LABEL[u]}</span>
                          <span className={cn("text-[12px]", data.urgency[u].pct ? "text-danger" : "text-faint")}>{data.urgency[u].pct ? `+${data.urgency[u].pct}%` : "0%"}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="new-job-total flex items-center gap-4 rounded-xl border border-warning-line bg-warning-soft px-4 py-3.5">
                  <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-warning/15 text-warning">
                    <Coins className="size-5" strokeWidth={1.8} />
                  </span>
                  <span className="flex-1">
                    <span className="block text-[15px] font-medium">Total a cobrar</span>
                    <span className="mt-0.5 block text-[13px] text-muted">≈ {totals.hours} h aprox. · 2 correcciones incluidas</span>
                  </span>
                  <span key={total} className="number-pop text-[28px] font-semibold tracking-tight text-warning tabular-nums">
                    {formatMoney(total)}
                  </span>
                </div>

                <div className="grid gap-2 sm:grid-cols-[150px_1fr_1fr] sm:items-center">
                  <span className="text-[14px] text-fg-2">Estado inicial</span>
                  {(["cotizacion", "confirmado"] as const).map((v) => (
                    <button key={v} type="button" data-status={v} aria-pressed={status === v} onClick={() => (setStatus(v), setStatusTouched(true))} className={cn("new-job-status press inline-flex h-11 items-center justify-center gap-2 rounded-lg border text-[15px] font-medium transition-colors", pick(status === v))}>
                      {v === "confirmado" && status === v && <Check aria-hidden className="status-check size-4" strokeWidth={2.5} />}
                      {v === "cotizacion" ? "Cotización" : "Confirmado"}
                    </button>
                  ))}
                </div>
                {status === "cotizacion" ? (
                  <p className="flex items-start gap-2.5 rounded-lg border border-dashed border-border-strong px-3.5 py-3 text-[13.5px] text-muted">
                    <Info className="mt-0.5 size-4 shrink-0" />
                    Se guarda como cotización en Inicio › Cotizaciones. No entra a Trabajos por tomar hasta que el cliente pague el adelanto y la confirmes.
                  </p>
                ) : (
                  <div className="enter flex flex-col gap-4">
                    <div className="flex flex-col gap-4 rounded-xl border bg-bg/30 p-4">
                      <p className="text-[15px] font-medium">
                        Adelanto <span className="text-[13px] font-normal text-muted">· 50 % ahora, 50 % contra entrega</span>
                      </p>
                      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_220px] md:items-end">
                        <div>
                          <p className="mb-2 text-[14px] text-fg-2">Monto del adelanto</p>
                          <div className="flex gap-1.5">
                            <Stepper
                              label="Monto del adelanto"
                              value={advanceValue}
                              step={1}
                              prefix="S/"
                              decimals={2}
                              onChange={(v) => {
                                setAdvanceTouched(true);
                                setAdvance(v);
                              }}
                              className="min-w-0 flex-1"
                            />
                            {/* El atajo que coincide con el monto queda encendido en ámbar (Mark, 28/11). */}
                            {(
                              [
                                ["50 %", round2(total / 2)],
                                ["Todo", total],
                              ] as const
                            ).map(([l, v]) => {
                              const on = total > 0 && Math.abs(advanceValue - v) < 0.005 && (l === "Todo" || Math.abs(total - v) > 0.004 || advanceValue < total);
                              return (
                                <button
                                  key={l}
                                  type="button"
                                  aria-pressed={on}
                                  onClick={() => (setAdvanceTouched(true), setAdvance(v))}
                                  className={cn("advance-shortcut press h-11 rounded-lg border px-4 text-[15px] font-semibold transition-colors", pick(on))}
                                >
                                  {l}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                        <div>
                          <p className="mb-2 text-[14px] text-fg-2">
                            N.º de operación <span className="text-[12.5px] text-faint">opcional</span>
                          </p>
                          <Input value={op} onChange={(e) => setOp(e.target.value)} className="h-10 font-mono" />
                        </div>
                      </div>
                      <div>
                        <p className="mb-2 text-[14px] text-fg-2">Medio de pago</p>
                        <div role="radiogroup" aria-label="Medio de pago" className="payment-methods flex flex-wrap gap-1.5">
                          {METHODS.map((m) => (
                            <button
                              key={m}
                              type="button"
                              role="radio"
                              aria-checked={method === m}
                              onClick={() => setMethod(m)}
                              className={cn("press inline-flex h-10 items-center gap-2 rounded-lg border px-3 text-[14px] transition-colors", pick(method === m))}
                            >
                              <MethodIcon method={m} />
                              {METHOD_LABEL[m]}
                            </button>
                          ))}
                        </div>
                      </div>
                      <p className={cn("text-[13.5px]", halfShort ? "text-danger" : "text-muted")}>
                        {halfShort ? `Mínimo 50 %: ${formatMoney(round2(total / 2))}. ` : ""}
                        Queda por cobrar <b className="font-semibold text-warning tabular-nums">{formatMoney(Math.max(0, total - advanceValue))}</b>
                      </p>
                      <DropZone file={receipt} onFile={setReceipt} disabledHint={data.driveReady ? null : "Drive sin conectar: la captura se podrá subir cuando el admin lo conecte."} />
                    </div>
                    <div className="grid gap-2 sm:grid-cols-[150px_1fr_1fr_1fr] sm:items-center">
                      <span className="text-[14px] text-fg-2">Quién lo hace</span>
                      {(
                        [
                          ["pozo", "Por tomar", false],
                          ["yo", "Lo hago yo", !data.canTake],
                          ["externo", "Externo", data.externos.length === 0],
                        ] as const
                      ).map(([v, l, off]) => (
                        <button
                          key={v}
                          type="button"
                          disabled={off}
                          aria-pressed={who === v}
                          onClick={() => setWho(v)}
                          className={cn("press h-11 rounded-lg border text-[15px] transition-colors disabled:opacity-40", pick(who === v))}
                        >
                          {l}
                        </button>
                      ))}
                    </div>
                    {who === "pozo" && <p className="text-[13.5px] text-muted">Aparecerá en Inicio › Trabajos para que alguien de Producción lo tome.</p>}
                    {who === "externo" && (
                      <div data-field="externoId" className="-m-1.5 rounded-xl p-1.5">
                        <Dropdown
                          label="Externo"
                          value={externoId}
                          onChange={setExternoId}
                          placeholder="Elige al externo…"
                          options={data.externos.map((x) => ({
                            value: x.id,
                            label: x.name,
                            hint: x.skills.slice(0, 3).join(", ") || undefined,
                          }))}
                        />
                      </div>
                    )}
                    {errors.externoId && <p className="text-[13px] text-danger">{errors.externoId}</p>}
                  </div>
                )}
              </Section>

              <Section id={3} n="04" title="ARCHIVOS ADJUNTOS" blurred={curStep < 3} aside={<span className="text-[13px] font-normal text-faint">opcional</span>}>
                {files.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {files.map((f, i) => (
                      <span key={i} className="inline-flex h-9 items-center gap-2 rounded-lg border bg-bg/40 px-3 text-[13.5px]">
                        <span className="font-mono text-[11px] text-muted">{f.name.split(".").pop()?.toUpperCase()}</span>
                        {f.name}
                        <button type="button" aria-label="Quitar" onClick={() => setFiles((p) => p.filter((_, j) => j !== i))} className="text-faint hover-fine:hover:text-fg">
                          <X className="size-3.5" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const fs = [...e.dataTransfer.files];
                    if (fs.length) setFiles((p) => [...p, ...fs]);
                  }}
                  className="file-drop-zone flex flex-wrap items-center gap-4 rounded-xl border border-dashed border-border-strong bg-bg/30 px-4 py-3.5"
                >
                  <UploadCloud className="size-6 shrink-0 text-muted" strokeWidth={1.6} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-medium">Arrastra o elige los archivos del cliente</span>
                    <span className="mt-0.5 block text-[13px] text-muted">
                      {data.driveReady ? "Se guardan en la subcarpeta Recibido al crear el trabajo." : "Drive sin conectar: los archivos se suben desde la ficha cuando el admin lo conecte."}
                    </span>
                  </span>
                  <input
                    ref={fileInput}
                    type="file"
                    multiple
                    hidden
                    onChange={(e) => {
                      const fs = [...(e.target.files ?? [])];
                      if (fs.length) setFiles((p) => [...p, ...fs]);
                      e.target.value = "";
                    }}
                  />
                  <Button size="md" onClick={() => fileInput.current?.click()}>
                    Subir archivos
                  </Button>
                </div>
              </Section>
            </div>

            <aside className="new-job-summary scroll-thin flex min-h-0 min-w-0 flex-col gap-4 overflow-y-auto border-t border-line p-5 lg:border-t-0 lg:border-l">
              <SideCard icon={<Tag />} title="Código">
                <p className="font-mono text-[22px]">
                  {prefixPreview}
                  {yy}-···
                </p>
                <p className="mt-1 text-[13px] text-muted">Se asigna al guardar y ya no cambia.</p>
              </SideCard>
              <SideCard icon={<FolderOpen />} title="Carpeta en Drive">
                <p className="text-[14.5px] font-medium break-words">
                  {prefixPreview}
                  {yy}-··· – {clientName || "Cliente"} – {title ? title.slice(0, 32) : "Descripción corta"}
                </p>
                <p className="mt-1 text-[13px] text-muted">Recibido · Avances · Entrega final</p>
              </SideCard>
              <Avisos ctx={ctx} matches={matches} />
              <SideCard icon={<ListChecks />} title="Resumen rápido">
                <dl className="flex flex-col gap-2.5 text-[14px]">
                  {quick.map(([icon, k, v], i) => (
                    <div key={i} className="flex items-center gap-2.5">
                      <span className="text-muted [&>svg]:size-4">{icon}</span>
                      <dt className="flex-1 text-muted">{k}</dt>
                      <dd className="truncate text-right">{v}</dd>
                    </div>
                  ))}
                </dl>
              </SideCard>
              <div className="new-job-actions mt-auto flex flex-wrap gap-2 pt-2 max-lg:hidden">
                <Button size="md" onClick={() => setSummary(summaryData)} disabled={lines.length === 0}>
                  <FileText /> Resumen
                </Button>
                <Button size="md" variant="secondary" onClick={close}>
                  Descartar
                </Button>
                <Button
                  variant="primary"
                  size="md"
                  className="flex-1"
                  onClick={() => submit()}
                  disabled={pending || halfShort}
                  title={halfShort ? `Para confirmar, el adelanto debe ser al menos ${formatMoney(round2(total / 2))} (50 %)` : undefined}
                >
                  {pending ? "Guardando…" : status === "cotizacion" ? "Guardar cotización" : advanceValue > 0 ? "Crear trabajo y adelanto" : "Crear trabajo"}
                </Button>
              </div>
              <p className="text-[12.5px] leading-snug text-faint">Si ya tiene un trabajo abierto parecido, te preguntamos si es el mismo antes de crearlo.</p>
            </aside>
          </div>
          {/* Celular: Guardar siempre a la vista, sin bajar hasta el final del formulario (29/12). */}
          <footer className="new-job-mobile-bar flex items-center gap-2 border-t border-line bg-surface px-3 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] lg:hidden">
            <Button size="md" onClick={() => setSummary(summaryData)} disabled={lines.length === 0} aria-label="Resumen">
              <FileText />
            </Button>
            <Button size="md" variant="secondary" onClick={close}>
              Descartar
            </Button>
            <Button
              variant="primary"
              size="md"
              className="flex-1"
              onClick={() => submit()}
              disabled={pending || halfShort}
              title={halfShort ? `Para confirmar, el adelanto debe ser al menos ${formatMoney(round2(total / 2))} (50 %)` : undefined}
            >
              {pending ? "Guardando…" : status === "cotizacion" ? "Guardar cotización" : advanceValue > 0 ? "Crear trabajo y adelanto" : "Crear trabajo"}
            </Button>
          </footer>
        </D.Content>
      </D.Portal>

      {/* RF-37: confirmación de pedido repetido */}
      <DialogRoot open={!!dupAsk} onOpenChange={(v) => !v && setDupAsk(null)}>
        {dupAsk && (
          <DialogContent
            title="¿Es un pedido nuevo o es el mismo?"
            description={`Este cliente ya tiene abierto ${dupAsk.code} del mismo curso.`}
            footer={
              <>
                <Button
                  size="md"
                  onClick={() => {
                    close();
                    router.push(`/trabajos/${dupAsk.code}`);
                  }}
                >
                  Es el mismo: ir a {dupAsk.code}
                </Button>
                <Button
                  variant="primary"
                  size="md"
                  onClick={() => {
                    setDupAsk(null);
                    submit(true);
                  }}
                >
                  Es nuevo: crearlo
                </Button>
              </>
            }
          >
            <p className="text-sm text-muted">Si es lo mismo, mejor sigue en el trabajo que ya existe para no duplicarlo.</p>
          </DialogContent>
        )}
      </DialogRoot>
      <ClientSummaryDialog data={summary} onClose={() => setSummary(null)} />
    </>
  );
}

/** Pedidos finalizados del cliente con vista previa, para reconocer cuál continúa (Mark, 28/11). */
function PastJobs({ jobs, linked, onLink, onUnlink }: { jobs: ClientContext["finished"]; linked: string | null; onLink: (id: string) => void; onUnlink: () => void }) {
  const [open, setOpen] = useState<string | null>(null);
  // Plegado por defecto (Mark, 28/11): si es un proyecto nuevo, no hace ruido; se abre solo si hace falta vincular.
  const [list, setList] = useState(false);
  const shownList = list || !!linked;
  return (
    <Fold
      open={shownList}
      onToggle={() => setList((v) => !v)}
      locked={!!linked}
      icon={<RotateCcw />}
      label={linked ? <span className="text-success">Vinculado como continuación</span> : "¿Es continuación de un pedido anterior?"}
      hint={linked ? undefined : jobs.length === 1 ? "1 finalizado" : `${jobs.length} finalizados`}
    >
      {shownList && (
        <div className="flex flex-col gap-2">
          {jobs.map((j) => {
            const shown = open === j.id || !!linked;
            return (
              <div key={j.id} className={cn("rounded-lg border bg-surface transition-colors", linked && "border-success/40")}>
                <div className="flex items-center gap-3 px-3.5 py-2.5">
                  <button type="button" onClick={() => setOpen(shown && !linked ? null : j.id)} aria-expanded={shown} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                    <ChevronDown className={cn("size-4 shrink-0 text-muted transition-transform duration-200", shown ? "rotate-0" : "-rotate-90")} />
                    <span className="min-w-0">
                      <span className="flex items-baseline gap-2">
                        <span className="font-mono text-[13px] text-muted">{j.code}</span>
                        <span className="truncate text-[15px] font-medium">{j.title}</span>
                      </span>
                      <span className="mt-0.5 block truncate text-[13px] text-muted">
                        {[j.course, `ciclo ${j.cycle}`, j.finishedAt ? `finalizado ${dayMonth(j.finishedAt)}` : null, j.responsible ? `lo hizo ${j.responsible.split(" ")[0]}` : null].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                  </button>
                  <a href={`/trabajos/${j.code}`} target="_blank" rel="noreferrer" className="press inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-[13px] text-muted hover-fine:hover:text-fg">
                    Ver ficha <ExternalLink className="size-3.5" />
                  </a>
                  {linked ? (
                    <Button size="sm" onClick={onUnlink}>
                      Quitar
                    </Button>
                  ) : (
                    <Button size="sm" onClick={() => onLink(j.id)}>
                      Vincular
                    </Button>
                  )}
                </div>
                {shown && j.items.length > 0 && (
                  <ul className="enter flex flex-col gap-1 border-t border-line px-3.5 py-2.5">
                    {j.items.map((i, k) => (
                      <li key={k} className="flex items-center gap-3 text-[13.5px]">
                        <span className="w-14 font-mono text-[12px] text-muted">{i.code}</span>
                        <span className="min-w-0 flex-1 truncate">{i.name}</span>
                        <span className="text-muted tabular-nums">
                          {i.quantity}
                          {i.unit ? ` ${i.unit}` : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Fold>
  );
}

const FIELD_ORDER = ["clientId", "newClient", "cycle", "title", "items", "dueDate", "externoId"];

function Section({ id, n, title, aside, children, blurred = false }: { id: number; n: string; title: string; aside?: ReactNode; children: ReactNode; blurred?: boolean }) {
  return (
    <section id={`nj-sec-${id}`} data-step-blurred={blurred} className="payment-block new-job-section flex min-w-0 scroll-mt-4 flex-col gap-4 rounded-xl border bg-surface p-4">
      <h3 className="flex items-center gap-3 text-[18px] font-semibold">
        <span className="rounded-md bg-line px-2 py-0.5 font-mono text-[13px] text-fg-2">{n}</span>
        <span className="flex-1">{title}</span>
        {aside}
      </h3>
      {children}
    </section>
  );
}

function SideCard({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <div className="payment-block new-job-card rounded-xl border bg-surface px-4 py-3.5">
      <p className="mb-2.5 flex items-center gap-3 text-[15px] font-medium">
        <span className="text-fg-2 [&>svg]:size-5">{icon}</span>
        {title}
      </p>
      {children}
    </div>
  );
}

function Avisos({ ctx, matches }: { ctx: ClientContext | null; matches: CourseMatch[] }) {
  const prefs = ctx ? [ctx.client.software, ctx.client.softwareVersion, ctx.client.usualFormat].filter(Boolean).join(" · ") : "";
  const items: { tone: "warning" | "info"; title: string; body: ReactNode }[] = [
    ...(ctx?.debts.map((d) => ({
      tone: "warning" as const,
      title: `Debe ${formatMoney(d.pending)}`,
      body: `De ${d.code}. Es solo un aviso.`,
    })) ?? []),
    ...(matches.length
      ? [
          {
            tone: "info" as const,
            title: `${matches.length} ${matches.length === 1 ? "trabajo" : "trabajos"} del mismo curso${matches.every((m) => !m.sure) ? " · posible coincidencia" : ""}`,
            body: `${matches
              .slice(0, 4)
              .map((m) => `${m.code}${m.who ? ` (${m.who})` : ""}`)
              .join(", ")}. Que salgan distintos.`,
          },
        ]
      : []),
    ...(ctx?.alerts.map((a) => ({
      tone: "warning" as const,
      title: "Observación del cliente",
      body: a.body,
    })) ?? []),
  ];
  return (
    <>
      <SideCard icon={<Bell />} title="Avisos">
        {!ctx && matches.length === 0 ? (
          <p className="text-[13px] leading-relaxed text-faint">Al elegir al cliente aparecen aquí sus avisos (deuda, trabajos del mismo curso).</p>
        ) : items.length === 0 ? (
          <p className="text-[13px] text-faint">Sin avisos para este cliente.</p>
        ) : (
          <div className="flex flex-col divide-y divide-line">
            {items.map((a, i) => (
              <div key={i} className="enter flex gap-3 py-2 first:pt-0 last:pb-0">
                <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", a.tone === "warning" ? "bg-warning" : "bg-fg-2")} />
                <span className="min-w-0 text-[13px] text-muted">
                  <span className="mb-0.5 block text-[14px] font-medium text-fg">{a.title}</span>
                  {a.body}
                </span>
              </div>
            ))}
          </div>
        )}
      </SideCard>
      {ctx && (prefs || ctx.usualPerson) && (
        <SideCard icon={<SlidersHorizontal />} title="Preferencias del cliente">
          <p className="text-[13.5px] text-muted">{[prefs, ctx.usualPerson ? `suele trabajar con ${ctx.usualPerson}` : ""].filter(Boolean).join(" · ")}</p>
        </SideCard>
      )}
    </>
  );
}
