"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useOptimistic, useState, useTransition, type ReactNode } from "react";
import {
  ArrowRight,
  BookOpen,
  Info,
  RefreshCw,
  Box,
  Mail,
  MessageCircle,
  Compass,
  Ruler,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ClipboardList,
  Coins,
  GraduationCap,
  History,
  Layers,
  MessageSquare,
  NotebookPen,
  Pin,
  Tag,
  Paperclip,
  Pencil,
  Phone,
  Presentation,
  ChevronsUp,
  Diamond,
  Zap,
  UserMinus,
  UserRound,
  Users,
  Wallet,
  WalletCards,
  ChevronRight,
  CircleCheck,
  FileText,
  FolderOpen,
  MoreHorizontal,
  Plus,
  RotateCcw,
  Send,
  Trash2,
  Undo2,
  Wrench,
  X,
} from "lucide-react";
import * as D from "@radix-ui/react-dialog";
import { toast } from "sonner";
import { useCancelConfirm } from "@/lib/use-cancel-confirm";
import { flashField } from "@/lib/flash-field";
import { takeJob, addNote, setNotePinned, editNote, deleteNote, confirmQuote, correctionDone, finalizeJob, markFinished, markSent, unmarkSent, reopenJob, setJobField, toggleItem } from "@/actions/jobs";
import type { UrgencyConfig } from "@/db/schema";
import type { JobRow, PriceChange } from "@/lib/queries/jobs";
import { formatDeadline, formatPhone, initials, isLate, METHOD_LABEL, paidNet, PAY_STATE_LABEL, payState, round2, STATUS_LABEL, STATUS_STEPS } from "@/lib/domain";
import { dayKey, dayMonth, dayMonthNum, dueLabel, timeAgo, timeLima, todayLima, weekdayShort } from "@/lib/dates";
import { cn, formatMoney } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Pill } from "@/components/ui/badge";
import { Avatar, TakeButton } from "@/components/jobs/bits";
import { filterRows } from "@/components/jobs/job-list";
import { JobsPanel } from "@/components/jobs/jobs-panel";
import { useJobDialogs } from "@/components/jobs/job-dialogs";
import { ClientSummaryDialog, type SummaryData } from "@/components/jobs/client-summary";
import { CancelDialog, CorrectionDialog, EditDialog, ReleaseDialog, VoidPaymentDialog } from "@/components/jobs/job-file-dialogs";
import type { HistoryEntry, JobJSON, LinkedBlock, Me } from "@/components/jobs/types";

type Studio = { name: string; whatsapp: string | null; facebook: string | null; instagram: string | null; logoUrl?: string | null };
type Tab = "resumen" | "archivos" | "notas" | "historial";

export function JobFile({
  job,
  history,
  linked = [],
  priceChange,
  rows,
  externos,
  me,
  urgency,
  lastSeen,
  driveReady,
  studio,
}: {
  job: JobJSON;
  history: HistoryEntry[];
  /** Pedido anterior y siguientes, por bloques en Historial y Archivos. */
  linked?: LinkedBlock[];
  /** Cuentas antes del último cambio de precio. */
  priceChange?: PriceChange | null;
  rows: JobRow[];
  externos: { id: string; name: string }[];
  me: Me;
  urgency: UrgencyConfig;
  lastSeen: string | null;
  driveReady: boolean;
  studio: Studio;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("resumen");
  const [listOpen, setListOpen] = useState(false);
  const [dialog, setDialog] = useState<null | "release" | "correction" | "edit" | "items" | "cancel">(null);
  // Admin marcando un trabajo que no tomó (Mark, 28/11): primero avisa que cuenta para Administración, no como progreso propio.
  const [warn, setWarn] = useState<null | (() => void)>(null);
  const [warnPending, startWarn] = useTransition();
  const needsWarn = me.isAdmin && job.responsibleId !== me.id && !job.externoId && !["finalizado", "cancelado"].includes(job.status);
  const guard = (fn: () => void) => {
    if (!needsWarn || (typeof window !== "undefined" && sessionStorage.getItem(`admin-ok:${job.id}`))) return fn();
    setWarn(() => fn);
  };
  const [summary, setSummary] = useState<SummaryData | null>(null);

  // Navegación ‹ 3 de 12 › entre los trabajos en curso (J / K).
  const nav = useMemo(() => {
    const open = filterRows(rows, "curso", "");
    const list = open.some((r) => r.id === job.id) ? open : rows;
    const i = list.findIndex((r) => r.id === job.id);
    return { list, i, prev: i > 0 ? list[i - 1] : null, next: i >= 0 && i < list.length - 1 ? list[i + 1] : null, openCount: open.length };
  }, [rows, job.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [contenteditable]") || document.querySelector("[role=dialog]")) {
        if (e.key === "Escape" && listOpen) setListOpen(false);
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Escape" && listOpen) setListOpen(false);
      else if (e.key === "j" && nav.next) router.push(`/trabajos/${nav.next.code}`);
      else if (e.key === "k" && nav.prev) router.push(`/trabajos/${nav.prev.code}`);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [nav, router, listOpen]);

  const money = useMemo(() => {
    const extras = round2(job.extras.reduce((a, e) => a + e.amount, 0));
    const total = round2(job.price + extras);
    const paid = paidNet(job.payments);
    return { extras, total, paid, pending: round2(Math.max(0, total - paid)), state: payState(total, paid) };
  }, [job]);

  const unreadNotes = job.notes.filter((n) => n.author?.id !== me.id && (!lastSeen || n.createdAt > lastSeen)).length;
  const late = isLate(job.status, job.dueAt);
  const closed = job.status === "finalizado" || job.status === "cancelado";
  const factor = job.items.find((i) => i.pricingMode === "ciclo")?.factor ?? null;

  const summaryData = (): SummaryData => ({
    code: job.code,
    date: job.createdAt,
    clientName: job.client.name,
    clientPhone: job.client.whatsapp,
    course: job.course,
    cycle: job.cycle,
    dueAt: job.dueAt,
    urgency: job.urgency,
    deadlineLabel: formatDeadline(urgency[job.urgency].hours),
    lines: job.items.map((i) => ({ name: i.categoryCode === "OT" ? (i.detail ?? i.name) : i.name, quantity: i.quantity, unit: i.unit, amount: i.amount })),
    subtotal: round2(job.items.reduce((a, i) => a + i.amount, 0)),
    surcharge: round2(job.items.reduce((a, i) => a + i.amount, 0) * (job.urgencyPct / 100)),
    extra: job.complexityExtra,
    total: money.total,
    paid: money.paid,
    studio,
    isQuote: job.status === "cotizacion",
  });

  return (
    <div className="relative flex min-h-dvh flex-1 flex-col" data-job-id={job.id}>
      <article aria-label="Ficha del trabajo" className="flex min-w-0 flex-1 flex-col gap-5 px-4 pt-3 pb-28 md:px-9 md:pt-7 md:pb-10">
        {/* Barra de arriba: migas, ‹ 2 de 17 › y la lista (rediseño de Mark, 27/11) */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav aria-label="Ruta" className="flex items-center gap-2.5 text-[17px]">
            <Link href="/trabajos" className="text-muted hover-fine:hover:text-fg">
              Trabajos
            </Link>
            <ChevronRight className="size-4 text-faint" />
            <span className="font-mono text-[15px]">{job.code}</span>
          </nav>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1 rounded-lg border bg-surface p-1">
              <NavBtn label="Anterior (K)" href={nav.prev ? `/trabajos/${nav.prev.code}` : null}>
                <ChevronLeft className="size-[18px]" />
              </NavBtn>
              <span className="px-2 text-[15px] whitespace-nowrap text-fg-2 tabular-nums">{nav.i >= 0 ? `${nav.i + 1} de ${nav.list.length}` : "—"}</span>
              <NavBtn label="Siguiente (J)" href={nav.next ? `/trabajos/${nav.next.code}` : null}>
                <ChevronRight className="size-[18px]" />
              </NavBtn>
            </div>
            <button
              type="button"
              onClick={() => setListOpen(true)}
              aria-expanded={listOpen}
              title={nav.next ? `Siguiente: ${nav.next.code} · ${nav.next.title}` : undefined}
              className="press inline-flex h-11 items-center gap-3 rounded-lg border bg-surface px-4 text-[15px] font-medium hover-fine:hover:border-border-strong"
            >
              Trabajos <span className="hidden text-[13px] font-normal text-muted sm:inline">En curso · {nav.openCount}</span>
              <ChevronDown className="size-4 text-muted" />
            </button>
          </div>
        </div>

        <Header job={job} me={me} money={money} setDialog={setDialog} guard={guard} />
        <StateBanner job={job} money={money} me={me} />

        <StatusSteps job={job} history={history} />

        <div className="grid min-w-0 gap-6 xl:grid-cols-[minmax(0,1fr)_360px] 2xl:grid-cols-[minmax(0,1fr)_470px]">
          <div className="flex min-w-0 flex-col gap-5">
            <div role="tablist" aria-label="Partes de la ficha" className="flex gap-7 overflow-x-auto border-b [scrollbar-width:none]">
              {(
                [
                  ["resumen", "Resumen", null, ClipboardList],
                  ["archivos", "Archivos", job.files.length || null, Paperclip],
                  ["notas", "Notas", unreadNotes || null, NotebookPen],
                  ["historial", "Historial", null, History],
                ] as const
              )
                .filter(([k]) => k !== "historial" || me.isAdmin)
                .map(([k, label, n, Icon]) => (
                  <button
                    key={k}
                    role="tab"
                    type="button"
                    aria-selected={tab === k}
                    onClick={() => setTab(k)}
                    className={cn("relative flex h-12 shrink-0 items-center gap-2.5 px-1 text-[16px] font-medium transition-colors duration-150", tab === k ? "text-fg" : "text-muted hover-fine:hover:text-fg")}
                  >
                    <Icon className="size-5" strokeWidth={1.7} />
                    {label}
                    {n !== null && <span className={cn("inline-grid h-5 min-w-5 place-items-center rounded-full px-1 font-mono text-[11px]", k === "notas" ? "bg-warning text-bg" : "bg-line text-muted")}>{n}</span>}
                    {tab === k && <span className="tab-underline absolute inset-x-0 -bottom-px h-0.5 bg-fg" />}
                  </button>
                ))}
            </div>

            {/* Cotización sin el 50 %: lo de abajo se va apagando hacia abajo hasta que paguen el adelanto (Mark, 28/11). */}
            <div
              className={cn(
                "flex flex-col gap-5 transition-[opacity,mask-image] duration-500",
                job.status === "cotizacion" && money.paid + 0.004 < money.total / 2 && "[mask-image:linear-gradient(to_bottom,#000_0%,rgba(0,0,0,.55)_35%,rgba(0,0,0,.22)_100%)] hover-fine:hover:[mask-image:none]",
              )}
            >
              {tab === "resumen" && (
                <div key="resumen" className="enter flex flex-col gap-5">
                  <DataGrid job={job} me={me} late={late} closed={closed} factor={factor} />
                  <ItemsSection job={job} me={me} closed={closed} guard={guard} onSummary={() => setSummary(summaryData())} onEdit={() => setDialog("items")} />
                  {job.extras.length > 0 && <ExtrasSection job={job} />}
                  <RelatedSection job={job} />
                  {job.notes[0] && (
                    <section className="rounded-xl border bg-surface px-5 py-4">
                      <div className="flex items-baseline justify-between">
                        <p className="text-[13px] text-muted">
                          Última nota · {job.notes[0].author?.name ?? "—"} · {timeAgo(job.notes[0].createdAt)}
                        </p>
                        <button type="button" onClick={() => setTab("notas")} className="text-[13px] text-info">
                          Ver bitácora
                        </button>
                      </div>
                      <p className="mt-1.5 text-[15px]">{job.notes[0].body}</p>
                    </section>
                  )}
                </div>
              )}
              {tab === "archivos" && <FilesTab job={job} me={me} driveReady={driveReady} linked={linked} />}
              {tab === "notas" && <NotesTab job={job} lastSeen={lastSeen} meId={me.id} isAdmin={me.isAdmin} />}
              {tab === "historial" && me.isAdmin && <HistoryTab history={history} job={job} linked={linked} />}
            </div>
          </div>

          <aside className="flex min-w-0 flex-col gap-5">
            <ClientCard job={job} />
            <PaymentsSection job={job} me={me} money={money} />
            <MoneyCard job={job} money={money} change={priceChange ?? null} />
          </aside>
        </div>
      </article>

      {/* La lista sale de derecha a izquierda encima de la ficha (RF-12). */}
      {listOpen && (
        <div className="fixed inset-0 z-40" onClick={() => setListOpen(false)}>
          <div className="overlay absolute inset-0 bg-scrim backdrop-blur-[2px]" data-state="open" />
          <section aria-label="Lista de trabajos" onClick={(e) => e.stopPropagation()} className="sheet absolute inset-y-0 right-0 flex w-full max-w-[580px] flex-col border-l bg-side pt-5" data-state="open">
            <JobsPanel rows={rows} activeCode={job.code} canTake={me.canTake} meId={me.id} isAdmin={me.isAdmin} onClose={() => setListOpen(false)} />
          </section>
        </div>
      )}

      <D.Root open={!!warn} onOpenChange={(v) => !v && setWarn(null)}>
        {warn && (
          <D.Portal>
            <D.Overlay className="overlay fixed inset-0 z-50 bg-scrim backdrop-blur-[3px]" />
            <D.Content
              aria-describedby={undefined}
              className="modal fixed top-1/2 left-1/2 z-50 w-[calc(100vw-24px)] max-w-[560px] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-2xl border bg-side p-6 shadow-[0_30px_80px_rgba(0,0,0,0.5)] focus:outline-none [&_*]:leading-[normal]"
            >
              <div className="flex items-start gap-4">
                <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-warning/15 text-warning">
                  <Info className="size-6" strokeWidth={1.8} />
                </span>
                <div>
                  <D.Title className="text-[22px] font-semibold tracking-[-0.01em]">No tomaste este pedido</D.Title>
                  <p className="mt-2 text-[15px] text-fg-2">
                    Si avanzas sin tomarlo, lo que marques <b className="font-semibold text-fg">cuenta para «Administración»</b>, no como progreso tuyo en Producción ni en Estadísticas.
                    {job.responsible ? ` El trabajo sigue a nombre de ${job.responsible.name.split(" ")[0]}.` : ""}
                  </p>
                </div>
              </div>
              <div className="mt-6 flex flex-wrap justify-end gap-3">
                <button type="button" onClick={() => setWarn(null)} className="press h-11 rounded-lg px-4 text-[15px] text-fg-2 hover-fine:hover:text-fg">
                  Cancelar
                </button>
                {!job.responsibleId && (
                  <button
                    type="button"
                    disabled={warnPending}
                    onClick={() =>
                      startWarn(async () => {
                        const fn = warn;
                        const r = await takeJob(job.id);
                        if (!r.ok) return void toast.error(r.error);
                        setWarn(null);
                        router.refresh();
                        toast.success("Lo tomaste: ahora cuenta como tu trabajo. Vuelve a marcar.");
                        void fn;
                      })
                    }
                    className="press h-11 rounded-lg border bg-surface px-4 text-[15px] font-medium"
                  >
                    Tomar el pedido
                  </button>
                )}
                <button
                  type="button"
                  autoFocus
                  onClick={() => {
                    sessionStorage.setItem(`admin-ok:${job.id}`, "1");
                    const fn = warn;
                    setWarn(null);
                    fn();
                  }}
                  className="press h-11 rounded-lg bg-warning px-5 text-[15px] font-semibold text-bg"
                >
                  Seguir como admin
                </button>
              </div>
            </D.Content>
          </D.Portal>
        )}
      </D.Root>
      <NoPayDialog job={job} total={money.total} />
      <ReleaseDialog job={job} open={dialog === "release"} onOpenChange={(v) => setDialog(v ? "release" : null)} me={me} />
      <CorrectionDialog job={job} open={dialog === "correction"} onOpenChange={(v) => setDialog(v ? "correction" : null)} me={me} externos={externos} driveReady={driveReady} />
      <EditDialog job={job} open={dialog === "edit" || dialog === "items"} onOpenChange={(v) => setDialog(v ? dialog : null)} urgency={urgency} externos={externos} itemsFirst={dialog === "items"} />
      <CancelDialog job={job} open={dialog === "cancel"} onOpenChange={(v) => setDialog(v ? "cancel" : null)} driveReady={driveReady} />
      <ClientSummaryDialog data={summary} onClose={() => setSummary(null)} />
    </div>
  );
}

function NavBtn({ href, label, children }: { href: string | null; label: string; children: ReactNode }) {
  const cls = "press grid size-9 place-items-center rounded-md bg-bg";
  return href ? (
    <Link href={href} aria-label={label} title={label} className={cn(cls, "hover-fine:hover:border-border-strong")}>
      {children}
    </Link>
  ) : (
    <span aria-hidden className={cn(cls, "text-faint opacity-50")}>
      {children}
    </span>
  );
}

/* ---------- Cabecera y botones según el estado (RF-09) ---------- */

type Money = { extras: number; total: number; paid: number; pending: number; state: ReturnType<typeof payState> };

function useAct() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, okMsg?: string) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) toast.error(r.error);
      else if (okMsg) toast.success(okMsg);
      router.refresh();
    });
  return { pending, run };
}

function Header({ job, me, money, setDialog, guard }: { job: JobJSON; me: Me; money: Money; setDialog: (d: "release" | "correction" | "edit" | "cancel") => void; guard: (fn: () => void) => void }) {
  const { openNewJob } = useJobDialogs();
  const { pending, run } = useAct();
  const s = job.status;
  const mine = job.responsibleId === me.id;
  const unassigned = !job.responsibleId && !job.externoId;
  const allDone = job.items.every((i) => i.doneAt);
  const canMark = mine || job.externoId || me.isAdmin;
  const hasRefund = job.payments.some((p) => p.kind === "devolucion" && !p.voidedAt);
  // No se confirma sin el 50 % pagado (pedido de Mark, 27/11).
  const halfMissing = round2(money.total / 2 - money.paid);
  // El admin puede sacar a quien lo tomó o al externo (pedido de Mark, 27/11).
  const removable = me.isAdmin && !mine && !unassigned;
  // Al apretar Finalizar o Confirmar sin el pago necesario sale una ventana que lo explica (Mark, 28/11).
  const [blocked, setBlocked] = useState<null | "finalizar" | "confirmar">(null);
  const { openPayment } = useJobDialogs();

  const continueJob = () =>
    openNewJob({
      client: { id: job.client.id, name: job.client.name, whatsapp: job.client.whatsapp, university: job.client.university, career: job.client.career, cycle: job.client.cycle, jobs: 0, debt: 0 },
      continues: { id: job.id, code: job.code, title: job.title, finishedAt: job.finishedAt, cycle: job.cycle, course: job.course, professor: job.professor, section: job.section, retake: s === "cancelado" },
    });

  const trash = (
    <Button variant="danger" size="icon" aria-label="Anular pedido" title="Anular pedido" onClick={() => setDialog("cancel")} className="size-10">
      <Trash2 />
    </Button>
  );
  const edit = (
    <Button onClick={() => setDialog("edit")}>
      <Pencil /> Editar
    </Button>
  );

  let actions: ReactNode;
  if (s === "cancelado") {
    actions = hasRefund ? (
      <>
        <span className="text-xs text-faint">Ya se devolvió el dinero: no se reabre</span>
        <Button variant="primary" onClick={continueJob}>
          <Plus /> Nuevo pedido desde este
        </Button>
      </>
    ) : (
      <Button onClick={() => run(() => reopenJob(job.id), "Reabierto.")} disabled={pending}>
        <RotateCcw /> Reabrir
      </Button>
    );
  } else if (s === "finalizado") {
    actions = (
      <>
        {me.isAdmin ? (
          edit
        ) : (
          <Button disabled>
            Editar <span className="font-normal text-faint">· solo admin</span>
          </Button>
        )}
        <Button variant="primary" onClick={continueJob}>
          <Plus /> Continuar en nuevo trabajo
        </Button>
      </>
    );
  } else if (s === "cotizacion") {
    actions = (
      <>
        {trash}
        {edit}
        <Button
          variant="primary"
          onClick={() => (halfMissing > 0.004 ? setBlocked("confirmar") : run(() => confirmQuote(job.id), "Confirmado: ya está en Trabajos por tomar."))}
          disabled={pending}
          className={cn(halfMissing > 0.004 && "opacity-50")}
        >
          <Check /> Confirmar
        </Button>
      </>
    );
  } else if (s === "terminado") {
    actions = (
      <>
        {trash}
        {edit}
        <Button onClick={() => setDialog("correction")}>
          <Wrench className="!size-3.5" /> Corrección <span className="font-mono text-[11px] font-normal text-muted">{job.correctionRounds}/2</span>
        </Button>
        <Button
          variant="primary"
          onClick={(e) => sendAsLetter(e.currentTarget, () => run(() => markSent(job.id), "Marcado como enviado. El mensaje se lo mandas tú por WhatsApp."))}
          disabled={pending}
          title="Solo marca que ya se lo enviaste. La app no le manda nada al cliente."
          className="send-pulse"
        >
          <Send /> Enviado al cliente
        </Button>
      </>
    );
  } else if (s === "en_revision") {
    actions = (
      <>
        {trash}
        {edit}
        <Button onClick={() => setDialog("correction")}>Pidió correcciones</Button>
        <Button
          variant="primary"
          onClick={() => (money.pending > 0.004 ? setBlocked("finalizar") : run(() => finalizeJob(job.id), "Finalizado."))}
          disabled={pending}
          className={cn(money.pending > 0.004 && "opacity-50")}
        >
          <CircleCheck /> Finalizar
        </Button>
      </>
    );
  } else if (s === "correcciones") {
    actions = (
      <>
        {trash}
        {edit}
        {mine && (
          <Button variant="ghost" className="border" onClick={() => setDialog("release")}>
            <Undo2 /> Soltar
          </Button>
        )}
        {removable && (
          <Button variant="ghost" className="border" onClick={() => setDialog("release")} title="Sacarlo del trabajo: vuelve a Por tomar">
            <UserMinus /> Sacar a {(job.externo?.name ?? job.responsible?.name ?? "").split(" ")[0]}
          </Button>
        )}
        {unassigned && me.canTake ? (
          <TakeButton jobId={job.id} primary />
        ) : (
          canMark && (
            <Button variant="primary" onClick={() => run(() => correctionDone(job.id), "Corrección hecha: pasa a Terminado.")} disabled={pending}>
              Corrección hecha
            </Button>
          )
        )}
      </>
    );
  } else {
    // confirmado / en_proceso
    actions = (
      <>
        {trash}
        {edit}
        {/* Corrección también sin tomar, mientras está Confirmado (Mark, 28/11). */}
        {(s === "en_proceso" || s === "confirmado") && (
          <Button onClick={() => setDialog("correction")}>
            <Wrench className="!size-3.5" /> Corrección <span className="font-mono text-[11px] font-normal text-muted">{job.correctionRounds}/2</span>
          </Button>
        )}
        {mine && (
          <Button variant="ghost" className="border" onClick={() => setDialog("release")}>
            <Undo2 /> Soltar
          </Button>
        )}
        {removable && (
          <Button variant="ghost" className="border" onClick={() => setDialog("release")} title="Sacarlo del trabajo: vuelve a Por tomar">
            <UserMinus /> Sacar a {(job.externo?.name ?? job.responsible?.name ?? "").split(" ")[0]}
          </Button>
        )}
        {unassigned && !me.isAdmin ? (
          <>
            <Button disabled title="Primero alguien tiene que tomarlo">
              <Check /> Marcar terminado
            </Button>
            {me.canTake && <TakeButton jobId={job.id} primary />}
          </>
        ) : (
          canMark && (
            <Button
              variant="primary"
              disabled={pending}
              className={cn(!allDone && "opacity-50")}
              onClick={() =>
                paidNet(job.payments) <= 0.004
                  ? window.dispatchEvent(new Event("job:nopay"))
                  : allDone
                    ? guard(() => run(() => markFinished(job.id), "Terminado · por enviar."))
                    : flashField("jobItems", "Marca todos los ítems primero")
              }
            >
              <Check /> Marcar terminado
            </Button>
          )
        )}
      </>
    );
  }

  const urg =
    job.urgency === "urgente" ? (
      <Pill tone="danger" className="h-5 px-[7px] text-[11px]">
        Urgente
      </Pill>
    ) : job.urgency === "alta" ? (
      <Pill tone="warning" className="h-5 px-[7px] text-[11px]">
        Alta
      </Pill>
    ) : null;
  const stateTag =
    s === "finalizado" ? (
      <Pill tone="success" className="h-5 bg-success-soft px-[7px] text-[11px]">
        Finalizado
      </Pill>
    ) : s === "cancelado" ? (
      <Pill tone="danger" className="h-5 bg-danger-soft px-[7px] text-[11px]">
        Cancelado
      </Pill>
    ) : null;

  return (
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div className="flex min-w-0 items-start gap-5">
        <span className="hidden size-[62px] shrink-0 place-items-center rounded-xl border bg-surface text-fg-2 sm:grid" aria-hidden>
          <CategoryGlyph code={job.items[0]?.categoryCode} />
        </span>
        <div className="min-w-0">
          <h1 className="text-[24px] leading-tight font-semibold tracking-[-0.02em] md:text-[32px]">{job.title}</h1>
          <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[16px] text-muted">
            <span className="font-mono text-[15px]">{job.code}</span>
            <span className="text-faint">·</span>
            <Link href={`/clientes/${job.client.id}`} className="hover-fine:hover:text-fg hover-fine:hover:underline">
              {job.client.name}
            </Link>
            {[job.university ?? job.client.university, job.client.career].filter(Boolean).length > 0 && (
              <>
                <span className="text-faint">·</span>
                <span>{[job.university ?? job.client.university, job.client.career].filter(Boolean).join(" · ")}</span>
              </>
            )}
            {stateTag ?? urg}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2.5 [&_button]:h-11 [&_button]:px-4 [&_button]:text-[15px]">{actions}</div>
      {money.state === "de_mas" && <span className="sr-only">Pagado de más</span>}
      <D.Root open={!!blocked} onOpenChange={(v) => !v && setBlocked(null)}>
        {blocked && (
          <D.Portal>
            <D.Overlay className="overlay fixed inset-0 z-50 bg-scrim backdrop-blur-[3px]" />
            <D.Content
              aria-describedby={undefined}
              className="modal fixed top-1/2 left-1/2 z-50 w-[calc(100vw-24px)] max-w-[520px] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-2xl border bg-side p-6 shadow-[0_30px_80px_rgba(0,0,0,0.5)] focus:outline-none [&_*]:leading-[normal]"
            >
              <div className="flex items-start gap-4">
                <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-warning/15 text-warning">
                  <Wallet className="size-6" strokeWidth={1.8} />
                </span>
                <div>
                  <D.Title className="text-[22px] font-semibold tracking-[-0.01em]">{blocked === "finalizar" ? "Todavía no se puede finalizar" : "Todavía no se puede confirmar"}</D.Title>
                  <p className="mt-2 text-[15px] text-fg-2">
                    {blocked === "finalizar" ? (
                      <>
                        El pedido no está pagado por completo: falta cobrar <b className="font-semibold text-warning">{formatMoney(money.pending)}</b>. Puede ser porque se editó el precio o porque falta un pago. Registra
                        el cobro y luego finaliza.
                      </>
                    ) : (
                      <>
                        Para confirmar, el cliente tiene que haber pagado al menos el 50 %. Falta <b className="font-semibold text-warning">{formatMoney(halfMissing)}</b> para llegar a la mitad de{" "}
                        {formatMoney(money.total)}.
                      </>
                    )}
                  </p>
                </div>
              </div>
              <div className="mt-5 grid grid-cols-3 gap-2 rounded-xl border bg-bg/40 p-4 text-[14px]">
                <span>
                  <span className="block text-muted">Precio total</span>
                  <b className="mt-1 block text-[16px] font-semibold tabular-nums">{formatMoney(money.total)}</b>
                </span>
                <span>
                  <span className="block text-muted">Cobrado</span>
                  <b className="mt-1 block text-[16px] font-semibold text-success tabular-nums">{formatMoney(money.paid)}</b>
                </span>
                <span>
                  <span className="block text-muted">{blocked === "finalizar" ? "Falta cobrar" : "Falta para el 50 %"}</span>
                  <b className="mt-1 block text-[16px] font-semibold text-warning tabular-nums">{formatMoney(blocked === "finalizar" ? money.pending : halfMissing)}</b>
                </span>
              </div>
              <div className="mt-6 flex justify-end gap-3">
                <button type="button" onClick={() => setBlocked(null)} className="press h-11 rounded-lg border bg-surface px-5 text-[15px] font-medium">
                  Entendido
                </button>
                <button type="button" autoFocus onClick={() => (setBlocked(null), openPayment(job.id))} className="press inline-flex h-11 items-center gap-2 rounded-lg bg-warning px-5 text-[15px] font-semibold text-bg">
                  <Plus className="size-5" /> Registrar pago
                </button>
              </div>
            </D.Content>
          </D.Portal>
        )}
      </D.Root>
    </header>
  );
}

/** Casilla grande de prioridad (Mark, 27/11): el color dice qué tan urgente es. */
function PriorityTile({ u, pct }: { u: JobJSON["urgency"]; pct: number }) {
  const look = {
    urgente: { box: "border-danger-line bg-danger/10", tile: "bg-danger/15 text-danger", text: "text-fg", icon: <Zap className="size-6" strokeWidth={1.8} />, label: "Urgente" },
    alta: { box: "border-warning-line bg-warning/10", tile: "bg-warning/15 text-warning", text: "text-fg", icon: <ChevronsUp className="size-6" strokeWidth={1.8} />, label: "Alta" },
    normal: { box: "border-border bg-bg/40", tile: "bg-line text-fg-2", text: "text-fg", icon: <Diamond className="size-5" strokeWidth={1.8} />, label: "Normal" },
  }[u];
  return (
    <div className={cn("flex items-center gap-3.5 rounded-xl border px-4 py-3", look.box)}>
      <span className={cn("grid size-11 shrink-0 place-items-center rounded-lg [&>svg]:size-5", look.tile)}>{look.icon}</span>
      <div className="min-w-0">
        <p className="text-[15px] text-fg-2">
          Prioridad <b className={cn("text-[17px] font-semibold", look.text)}>{look.label}</b>
        </p>
        <p className="mt-0.5 text-[14px] text-muted">{pct > 0 ? "Recargo +" + pct + "%" : "Sin recargo"}</p>
      </div>
    </div>
  );
}

/** «por nivel» → «2 niveles», «por elevación» → «2 elevaciones». */
function unitLabel(unit: string | null | undefined, n: number) {
  const u = (unit ?? "").replace(/^por\s+/, "");
  if (n === 1 || !u) return u;
  if (/ción$/.test(u)) return u.replace(/ción$/, "ciones");
  if (/[aeiouáéó]$/.test(u)) return u + "s";
  if (/z$/.test(u)) return u.replace(/z$/, "ces");
  return u + "es";
}

/** Ícono del tipo de trabajo según la categoría del ítem principal. */
function CategoryGlyph({ code }: { code?: string }) {
  const c = code ?? "";
  if (["PL", "PC", "DE"].includes(c)) return <Compass className="size-7" strokeWidth={1.6} />;
  if (["LA", "LG", "PA"].includes(c)) return <Presentation className="size-7" strokeWidth={1.6} />;
  if (["MD", "BIM", "MQ"].includes(c)) return <Box className="size-7" strokeWidth={1.6} />;
  if (["DOC", "GEN"].includes(c)) return <FileText className="size-7" strokeWidth={1.6} />;
  return <Ruler className="size-7" strokeWidth={1.6} />;
}

/* ---------- Franjas por estado ---------- */

function StateBanner({ job, money, me }: { job: JobJSON; money: Money; me: Me }) {
  const { openPayment, openRefund } = useJobDialogs();
  const s = job.status;
  const corr = job.corrections.filter((c) => !c.doneAt).at(-1);
  if (s === "cancelado") {
    const refunded = round2(job.payments.filter((p) => p.kind === "devolucion" && !p.voidedAt).reduce((a, p) => a + p.amount, 0));
    return (
      <div className="enter flex flex-wrap items-center gap-4 rounded-lg border border-danger-line bg-danger-soft px-4 py-3">
        <X className="size-4 text-danger" />
        <div className="min-w-0 flex-1 text-[13px]">
          <p className="text-danger">
            Cancelado el {job.cancelledAt ? dayMonthNum(job.cancelledAt) : "—"} por {job.cancelledBy?.name ?? "—"} · {job.cancelReason}
          </p>
          {job.cancelNote && <p className="text-muted">«{job.cancelNote}»</p>}
        </div>
        <p className="text-right text-xs text-muted">
          {refunded > 0 ? "Se le devolvió" : "Se quedó con"}
          <span className="block font-mono text-base text-fg">{formatMoney(refunded > 0 ? refunded : money.paid)}</span>
        </p>
      </div>
    );
  }
  if (s === "finalizado")
    return (
      <div className="enter flex flex-wrap items-center gap-3 rounded-lg border border-success-line bg-success-soft px-4 py-3 text-[13px]">
        <CircleCheck className="size-4 text-success" />
        <p className="min-w-0 flex-1 text-success">
          Finalizado el {job.finishedAt ? dayMonthNum(job.finishedAt) : "—"} por {job.finishedBy?.name ?? "—"} · el cliente aprobó la versión final.
        </p>
        {money.pending > 0 && (
          <>
            <span className="text-warning">Queda pendiente {formatMoney(money.pending)}</span>
            <Button size="sm" onClick={() => openPayment(job.id)}>
              Registrar pago
            </Button>
          </>
        )}
      </div>
    );
  if (s === "correcciones" && corr)
    return (
      <div className="enter rounded-lg border border-warning-line bg-warning-soft px-4 py-3 text-[13px]">
        <p className="text-warning">
          Corrección {Math.min(job.correctionRounds, 2)} de 2{corr.charge === "error_estudio" && " · error del estudio"}
        </p>
        <p className="mt-0.5">{corr.request}</p>
        <p className="mt-1 font-mono text-[11px] text-muted">
          {corr.previousDueAt && corr.newDueAt && dayKey(corr.previousDueAt) !== dayKey(corr.newDueAt) ? `entrega movida ${dayMonthNum(corr.previousDueAt)} → ${dayMonthNum(corr.newDueAt)} · ` : ""}
          {corr.receivedBy?.name ?? "—"}, {timeAgo(corr.createdAt)}
        </p>
      </div>
    );
  if (s === "cotizacion") {
    const half = round2(money.total / 2);
    const missing = round2(half - money.paid);
    return (
      <div className="enter flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-surface px-4 py-2.5 text-[13px]">
        <span>
          Cotización.{" "}
          {missing > 0.004 ? (
            <>
              Para <b className="font-medium">Confirmar</b> el cliente tiene que pagar al menos el 50 % ({formatMoney(half)}). <span className="text-warning">Falta {formatMoney(missing)}.</span>
            </>
          ) : (
            <span className="text-success">Ya pagó el 50 %: se puede confirmar.</span>
          )}
        </span>
        {missing > 0.004 && (
          <Button size="sm" onClick={() => openPayment(job.id)}>
            Registrar adelanto
          </Button>
        )}
      </div>
    );
  }
  if (s === "terminado")
    return (
      <p className="enter rounded-lg border bg-surface px-4 py-2.5 text-[13px]">
        Listo para enviar. <b className="font-medium">Tú</b> le mandas el avance o la versión final por WhatsApp y luego marcas <b className="font-medium">Enviado al cliente</b>. Ese botón solo deja la marca: la app no
        le envía nada al cliente.
      </p>
    );
  if (s === "en_revision")
    return (
      <p className="enter flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-surface px-4 py-2.5 text-[13px]">
        <span>
          Esperando al cliente. Si pide cambios, <b className="font-medium">Pidió correcciones</b> lo devuelve a Correcciones. Si lo aprueba, <b className="font-medium">Finalizar</b>.
        </span>
        {money.pending > 0.004 ? (
          <span className="flex items-center gap-2 text-warning">
            Para finalizar falta cobrar {formatMoney(money.pending)}
            <Button size="sm" onClick={() => openPayment(job.id)}>
              Registrar pago
            </Button>
          </span>
        ) : (
          job.sentAt && <span className="font-mono text-[11px] text-muted">enviado {timeAgo(job.sentAt)}</span>
        )}
      </p>
    );
  if (money.state === "de_mas") {
    const over = round2(money.paid - money.total);
    return (
      <div className="enter flex flex-wrap items-center gap-3 rounded-lg border border-warning-line bg-warning-soft px-4 py-2.5 text-[13px]">
        <p className="min-w-0 flex-1">
          <span className="text-warning">Precio cambiado.</span> Se pagó <b className="font-medium">{formatMoney(over)} de más</b>: regístralo como devolución.
        </p>
        {(!["finalizado", "cancelado"].includes(job.status) || me.isAdmin) && (
          <Button size="sm" variant="danger" onClick={() => openRefund({ jobId: job.id, amount: over, reason: "pago_de_mas" })}>
            Devolver {formatMoney(over)}
          </Button>
        )}
      </div>
    );
  }
  return null;
}

/* ---------- Pasos del estado: nodos con check (RF-61) ---------- */

function StatusSteps({ job, history }: { job: JobJSON; history: HistoryEntry[] }) {
  const s = job.status === "cancelado" ? (job.cancelledFromStatus ?? "confirmado") : job.status;
  const cur = s === "correcciones" ? STATUS_STEPS.indexOf("en_proceso") : STATUS_STEPS.indexOf(s);
  const findHist = (needle: string) => history.find((h) => h.summary?.includes(needle))?.createdAt;
  const dates: Record<string, string | null | undefined> = {
    cotizacion: job.createdAt,
    confirmado: findHist("confirmó la cotización") ?? job.createdAt,
    en_proceso: job.takenAt,
    terminado: findHist("lo marcó terminado") ?? findHist("terminó la corrección"),
    en_revision: job.sentAt,
    finalizado: job.finishedAt,
  };
  const nextStep = STATUS_STEPS[cur + 1];
  return (
    <>
      {/* Celular: una barrita por paso (Celular · ficha). */}
      <div className={cn("md:hidden", job.status === "cancelado" && "opacity-60")}>
        <div className="flex gap-1">
          {STATUS_STEPS.map((step, i) => (
            <span key={step} className={cn("h-1 flex-1 rounded-sm", i < cur || job.status === "finalizado" ? (job.status === "finalizado" ? "bg-success" : "bg-fg") : i === cur ? "bg-info" : "bg-border")} />
          ))}
        </div>
        <p className="mt-1.5 flex justify-between text-xs text-muted">
          <span>
            <span className="text-fg">{job.status === "correcciones" ? `Correcciones ${Math.min(job.correctionRounds, 2)} de 2` : STATUS_LABEL[job.status]}</span>
            {job.status === "confirmado" && <span className="text-warning"> · por tomar</span>} · desde {dayMonth(job.statusChangedAt)}
          </span>
          {nextStep && job.status !== "cancelado" && job.status !== "finalizado" && <span className="font-mono text-[11px]">Sigue: {STATUS_LABEL[nextStep].replace(" por el cliente", "")}</span>}
        </p>
      </div>
      <ol aria-label="Estado del trabajo" className={cn("hidden md:flex", job.status === "cancelado" || job.status === "finalizado" ? "opacity-70" : "")}>
        {STATUS_STEPS.map((step, i) => {
          const done = i < cur || (job.status === "finalizado" && i === cur);
          const current = i === cur && job.status !== "finalizado";
          const last = i === STATUS_STEPS.length - 1;
          const first = i === 0;
          const label = step === "en_proceso" && job.status === "correcciones" ? `Correcciones ${Math.min(job.correctionRounds, 2)} de 2` : STATUS_LABEL[step].replace(" por el cliente", "");
          const fin = job.status === "finalizado" && step === "finalizado";
          const date = current ? `desde ${dayMonth(job.statusChangedAt)}` : done && dates[step] ? dayMonth(dates[step]!) : step === "en_revision" ? "por el cliente" : "";
          // Confirmado y En proceso se confundían (Mark, 28/11): debajo se aclara si está por tomar o quién lo tiene.
          const holder = (job.externo?.name ?? job.responsible?.name ?? "").split(" ")[0];
          const note: ReactNode =
            current && step === "confirmado" ? (
              <>
                <span className="text-warning">por tomar</span> · {date}
              </>
            ) : current && step === "terminado" ? (
            <>
              <span className="text-warning">listo para enviar</span> · {date}
            </>
          ) : current && step === "en_proceso" && holder ? (
              <>
                <span className="text-fg-2">por {holder}</span> · {date}
              </>
            ) : (
              date
            );
          return (
            <li key={step} className="relative flex flex-1 flex-col items-center gap-2 text-center">
              {!first && <span className={cn("absolute top-[13px] right-1/2 left-0 h-0.5", i <= cur ? (fin || job.status === "finalizado" ? "bg-success" : i === cur ? "bg-info" : "bg-fg") : "bg-border")} />}
              {!last && <span className={cn("absolute top-[13px] right-0 left-1/2 h-0.5", i < cur ? (job.status === "finalizado" ? "bg-success" : i + 1 === cur ? "bg-info" : "bg-fg") : "bg-border")} />}
              <span className="relative z-[1] grid size-7 place-items-center rounded-full bg-bg">
                {done ? (
                  <span className={cn("step-pop grid size-7 place-items-center rounded-full", fin ? "bg-success" : "bg-fg")} style={{ "--i": i } as React.CSSProperties}>
                    <Check className="size-4 text-bg" strokeWidth={3} />
                  </span>
                ) : current ? (
                  <span className="grid size-7 place-items-center rounded-full border-[3px] border-info">
                    <span className="size-2.5 rounded-full bg-info" />
                  </span>
                ) : (
                  <span className="size-7 rounded-full border-2 border-border-strong" />
                )}
              </span>
              <span className={cn("text-[16px] leading-tight", current ? "font-medium text-fg" : done ? (fin ? "text-success" : "text-fg") : "text-muted")}>{label}</span>
              <span className="-mt-1 h-4 text-[14px] whitespace-nowrap text-muted">{note}</span>
            </li>
          );
        })}
      </ol>
    </>
  );
}

/* ---------- Resumen ---------- */

function InlineAdd({ jobId, field, value, disabled }: { jobId: string; field: "course" | "professor"; value: string | null; disabled: boolean }) {
  const { run } = useAct();
  const [edit, setEdit] = useState(false);
  const [v, setV] = useState(value ?? "");
  if (edit)
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setEdit(false);
          run(() => setJobField(jobId, field, v));
        }}
        className="flex gap-1"
      >
        <input autoFocus value={v} onChange={(e) => setV(e.target.value)} onBlur={() => setEdit(false)} className="h-7 min-w-0 flex-1 rounded border bg-bg px-2 text-sm outline-none" aria-label={field} />
      </form>
    );
  if (value) return <span>{value}</span>;
  return (
    <span className="text-faint">
      —{" "}
      {!disabled && (
        <button type="button" onClick={() => setEdit(true)} className="ml-6 text-[15px] text-info">
          + Agregar
        </button>
      )}
    </span>
  );
}

function DataCell({ icon, label, children, className }: { icon: ReactNode; label: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("flex min-w-0 items-start gap-3.5 py-2", className)}>
      <span className="mt-0.5 text-muted [&>svg]:size-5" aria-hidden>
        {icon}
      </span>
      <div className="min-w-0">
        <p className="text-[13px] text-muted">{label}</p>
        <div className="mt-0.5 truncate text-[16px] font-semibold">{children}</div>
      </div>
    </div>
  );
}

function DataGrid({ job, me, late, closed, factor }: { job: JobJSON; me: Me; late: boolean; closed: boolean; factor: number | null }) {
  const today = dayKey(job.dueAt) === todayLima();
  const moved = job.originalDueAt && dayKey(job.originalDueAt) !== dayKey(job.dueAt);
  const near = ["Hoy", "Mañana"].includes(dueLabel(job.dueAt));
  const [open, setOpen] = useState(false);
  const due = (near ? dueLabel(job.dueAt) + " · " + weekdayShort(job.dueAt).toLowerCase() : weekdayShort(job.dueAt)) + " " + dayMonthNum(job.dueAt);
  return (
    // Rediseño de Mark (28/11): título «Información del trabajo» y todo compacto, sin rayas divisorias.
    <section className="rounded-xl border bg-surface px-5 py-3.5">
      {/* Plegada al inicio (Mark, 28/11): cerrada muestra lo clave en una línea. */}
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="press flex w-full items-center gap-3 text-left">
        <h3 className="text-[18px] font-semibold">Información del trabajo</h3>
        {!open && (
          <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1 text-[14px] text-fg-2">
            <span className={cn("inline-flex items-center gap-1.5", late ? "text-danger" : today ? "text-warning" : "")}>
              <CalendarDays className="size-4 text-muted" /> {due}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <UserRound className="size-4 text-muted" />
              {job.externo ? job.externo.name : job.responsible ? job.responsible.name : job.status === "cotizacion" ? "Cuando se confirme" : <span className="text-warning">Por tomar</span>}
            </span>
            <span className={cn("rounded-full px-2 py-0.5 text-[13px] font-medium", job.urgency === "urgente" ? "bg-danger/15 text-danger" : job.urgency === "alta" ? "bg-warning/15 text-warning" : "bg-line text-fg-2")}>
              {job.urgency === "urgente" ? "Urgente" : job.urgency === "alta" ? "Alta" : "Normal"}
              {job.urgencyPct > 0 ? ` +${job.urgencyPct}%` : ""}
            </span>
          </span>
        )}
        <ChevronDown className={cn("ml-auto size-5 shrink-0 text-muted transition-transform duration-200", open && "rotate-180")} />
      </button>
      {open && (
        <div className="enter mt-2 grid grid-cols-1 gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
          <DataCell icon={<CalendarDays strokeWidth={1.6} />} label="Entrega">
            <span className={cn("inline-flex rounded-md", late ? "border border-danger-line bg-danger-soft px-2 text-danger" : today ? "border border-warning-line bg-warning-soft px-2 text-warning" : "")}>{due}</span>
            {moved && (
              <span className="ml-2 text-xs font-normal text-faint">
                antes <span className="line-through">{dayMonthNum(job.originalDueAt!)}</span>
              </span>
            )}
          </DataCell>
          <DataCell icon={<UserRound strokeWidth={1.6} />} label="Responsable">
            {job.externo ? (
              <span>
                {job.externo.name} <span className="text-xs font-normal text-faint">· externo</span>
              </span>
            ) : job.responsible ? (
              <span>{job.responsible.id === me.id ? "Tú · " + job.responsible.name : job.responsible.name}</span>
            ) : job.status === "cotizacion" ? (
              <span className="font-normal text-faint">Cuando se confirme</span>
            ) : (
              <span className="text-warning">Por tomar</span>
            )}
          </DataCell>
          <div className="py-2 sm:col-span-2 lg:col-span-1 lg:row-span-2">
            <PriorityTile u={job.urgency} pct={job.urgencyPct} />
          </div>
          <DataCell icon={<Layers strokeWidth={1.6} />} label="Ciclo de la carrera">
            {job.cycle} {factor && factor !== 1 && <span className="font-mono text-[16px]">× {factor.toFixed(2)}</span>}
          </DataCell>
          <DataCell icon={<MessageSquare strokeWidth={1.6} />} label="Correcciones">
            {job.correctionRounds} de 2
          </DataCell>
          <DataCell icon={<GraduationCap strokeWidth={1.6} />} label="Curso">
            <span className="text-[15px] font-normal">
              <InlineAdd jobId={job.id} field="course" value={job.course} disabled={closed && !me.isAdmin} />
            </span>
          </DataCell>
          <DataCell icon={<Presentation strokeWidth={1.6} />} label="Profesor">
            <span className="text-[15px] font-normal">
              <InlineAdd jobId={job.id} field="professor" value={job.professor} disabled={closed && !me.isAdmin} />
            </span>
          </DataCell>
          <DataCell icon={<BookOpen strokeWidth={1.6} />} label="Registrado">
            <span className="text-[15px] font-normal">
              {dayMonth(job.createdAt)} · {job.createdBy?.name ?? "—"}
            </span>
          </DataCell>
        </div>
      )}
    </section>
  );
}

function ItemsSection({ job, me, closed, onSummary, onEdit, guard }: { job: JobJSON; me: Me; closed: boolean; onSummary: () => void; onEdit: () => void; guard: (fn: () => void) => void }) {
  const router = useRouter();
  const [, start] = useTransition();
  const [optimistic, setOptimistic] = useOptimistic(
    job.items.map((i) => ({ id: i.id, done: !!i.doneAt })),
    (state, patch: { id: string; done: boolean }) => state.map((s) => (s.id === patch.id ? { ...s, done: patch.done } : s)),
  );
  const doneCount = optimistic.filter((i) => i.done).length;
  // Sin ningún pago (p. ej. se anuló el adelanto) no se marca avance (Mark, 28/11).
  const noPay = job.status !== "cotizacion" && !closed && paidNet(job.payments) <= 0.004;
  const canCheck = !closed && !noPay && (job.responsibleId === me.id || !!job.externoId || me.isAdmin) && job.status !== "cotizacion";
  const hours = round2(job.items.reduce((a, i) => a + i.hours, 0));

  const toggle = (id: string, done: boolean) =>
    guard(() =>
      start(async () => {
        setOptimistic({ id, done });
        const r = await toggleItem(id, done);
        if (!r.ok) toast.error(r.error);
        router.refresh();
      }),
    );

  return (
    <section data-field="jobItems" className="overflow-hidden rounded-xl border bg-surface">
      {noPay && (
        <p className="flex items-center gap-3 border-b border-warning-line bg-warning/[0.08] px-5 py-2.5 text-[14px] text-warning">
          <Info className="size-4 shrink-0" /> Este trabajo se quedó sin pagos. Registra el adelanto para seguir marcando avance.
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3">
        <h3 className="flex items-center gap-3.5 text-[19px] font-semibold">
          <FileText className="size-6 text-muted" strokeWidth={1.6} />
          Lo que se cobra
        </h3>
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-2 text-[14px] text-muted">
            <span className="inline-flex gap-1">
              {optimistic.map((i) => (
                <span key={i.id} className={cn("size-2.5 rounded-[3px] transition-colors duration-200", i.done ? "bg-fg" : "border border-border-strong")} />
              ))}
            </span>
            {doneCount} de {optimistic.length}
          </span>
          <Button size="md" variant="ghost" className="border" onClick={onSummary} title="Resumen para el cliente">
            <FileText /> <span className="hidden 2xl:inline">Resumen para el cliente</span>
            <span className="2xl:hidden">Resumen</span>
          </Button>
          {(!closed || me.isAdmin) && (
            <Button size="md" onClick={onEdit}>
              <Pencil /> Editar ítems
            </Button>
          )}
        </div>
      </div>
      <div>
        {job.items.map((it, idx) => {
          const done = optimistic.find((o) => o.id === it.id)?.done ?? false;
          const who = it.doneByExterno?.name ?? it.doneBy?.name;
          return (
            <div
              key={it.id}
              className={cn(
                "grid min-h-16 grid-cols-[22px_auto_minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-2.5 md:grid-cols-[22px_64px_minmax(0,1fr)_110px_92px_96px] md:gap-x-4 md:px-5 2xl:grid-cols-[22px_64px_minmax(0,1fr)_110px_110px_92px_96px]",
                idx > 0 && "border-t border-line",
              )}
            >
              <button
                type="button"
                role="checkbox"
                aria-checked={done}
                aria-label={`${done ? "Desmarcar" : "Marcar hecho"} ${it.code}`}
                disabled={!canCheck && !noPay}
                onClick={() => (noPay ? window.dispatchEvent(new Event("job:nopay")) : toggle(it.id, !done))}
                className={cn(
                  "check grid size-[18px] place-items-center rounded-[5px] border transition-[background-color,border-color] duration-150 disabled:cursor-default",
                  done ? "border-fg bg-fg" : "border-border-strong hover-fine:enabled:hover:border-muted",
                )}
              >
                {done && <Check className="check-mark size-3 text-bg" strokeWidth={3} />}
              </button>
              <span className={cn("inline-flex h-8 items-center justify-center rounded-md border bg-bg px-2 font-mono text-[13px] whitespace-nowrap", done ? "text-faint" : "text-muted")}>{it.code}</span>
              <span className={cn("min-w-0 truncate text-[16px] transition-colors duration-200", done && "text-faint line-through decoration-faint")}>{it.categoryCode === "OT" ? (it.detail ?? it.name) : it.name}</span>
              <span className="text-right font-mono text-[13px] md:hidden">{formatMoney(it.amount)}</span>
              <span className="hidden truncate text-[15px] text-muted 2xl:block">
                {it.quantity} {unitLabel(it.unit, it.quantity)}
              </span>
              <span className="hidden md:block">
                {done && who ? (
                  <span className="inline-flex items-center gap-2.5 text-[15px] whitespace-nowrap text-muted">
                    <span className="grid size-8 place-items-center rounded-full border border-border-strong bg-bg text-[11px] font-semibold text-fg">{initials(who)}</span>
                    {it.doneAt && dayMonth(it.doneAt)}
                  </span>
                ) : !done && !["cotizacion", "cancelado", "finalizado"].includes(job.status) ? (
                  <span className="inline-flex h-7 items-center rounded-md bg-warning-soft px-2.5 text-[14px] font-medium text-warning">falta</span>
                ) : null}
              </span>
              <span className="hidden text-[15px] text-muted md:block">{it.hours} h aprox.</span>
              <span className={cn("hidden text-right text-[17px] font-semibold tabular-nums md:block", done && "text-faint")}>{formatMoney(it.amount)}</span>
            </div>
          );
        })}
        <div className="flex flex-wrap items-center justify-end gap-x-5 gap-y-1 border-t border-line px-5 py-3 text-[14px] text-muted">
          <span>
            <span className="font-mono text-fg">{hours} h</span> de trabajo aprox.
          </span>
          <span>
            {job.urgency === "normal" ? "Normal" : job.urgency === "alta" ? "Alta" : "Urgente"} <span className={cn("font-mono", job.urgencyPct ? "text-danger" : "text-fg")}>+{job.urgencyPct} %</span>
          </span>
          <span>
            Adicional <span className="font-mono text-fg">{formatMoney(job.complexityExtra)}</span>
          </span>
          {job.discount > 0 && (
            <span>
              Descuento <span className="font-mono text-fg">− {formatMoney(job.discount)}</span>
            </span>
          )}
        </div>
      </div>
    </section>
  );
}

function ExtrasSection({ job }: { job: JobJSON }) {
  return (
    <section>
      <h3 className="mb-2.5 flex items-baseline gap-3 text-[15px] font-medium">
        Extras aparte del precio pactado <span className="text-xs font-normal text-faint">El precio original no se toca</span>
      </h3>
      <div className="overflow-hidden rounded-lg border bg-surface">
        {job.extras.map((e, i) => {
          const corr = job.corrections.find((c) => c.id === e.correctionId);
          const pay = job.payments.find((p) => p.correctionId === e.correctionId && !p.voidedAt);
          return (
            <div key={e.id} className={cn("flex flex-wrap items-center gap-3 px-4 py-2.5 text-[13px]", i > 0 && "border-t border-line")}>
              {corr && <span className="text-warning">Corrección {corr.number}</span>}
              <span className="min-w-0 flex-1 truncate">{e.reason.replace(/^Corrección \d+ · /, "")}</span>
              <span className="text-xs text-muted">
                {e.createdBy?.name ?? "—"} · {dayMonthNum(e.createdAt)} {timeLima(e.createdAt)}
              </span>
              <span className={cn("text-xs", pay ? "text-success" : "text-warning")}>{pay ? `Pagado · ${METHOD_LABEL[pay.method]}` : "Pendiente"}</span>
              <span className="w-24 text-right font-mono">{formatMoney(e.amount)}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function PaymentsSection({ job, me, money }: { job: JobJSON; me: Me; money: Money }) {
  const { openPayment, openRefund } = useJobDialogs();
  const [voiding, setVoiding] = useState<{ id: string; amount: number; label: string } | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const closed = job.status === "finalizado" || job.status === "cancelado";
  const cancelled = job.status === "cancelado";
  const tone = {
    sin_pagar: "border-danger-line bg-danger-soft text-danger",
    adelanto: "border-warning-line bg-warning-soft text-warning",
    pagado: "border-success-line bg-success-soft text-success",
    de_mas: "border-warning-line bg-warning-soft text-warning",
  }[money.state];
  return (
    <section className="overflow-hidden rounded-xl border bg-surface">
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
        <h3 className="flex items-center gap-3.5 text-[19px] font-semibold">
          <WalletCards className="size-6 text-muted" strokeWidth={1.6} />
          Pagos
        </h3>
        <span className={cn("inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[14px]", tone)}>
          {money.state === "pagado" && <Check className="size-4" strokeWidth={2.4} />}
          {PAY_STATE_LABEL[money.state]}
        </span>
      </div>
      <div className="px-5">
        {job.payments.length === 0 && <p className="py-5 text-center text-[14px] text-faint">{job.status === "cotizacion" ? "Sin pagos todavía: para confirmar debe pagar el 50 %." : "Aún no hay pagos."}</p>}
        {job.payments.map((p) => (
          <PaymentRow
            key={p.id}
            p={p}
            me={me}
            menuOpen={menu === p.id}
            setMenu={(v) => setMenu(v ? p.id : null)}
            onVoid={() => setVoiding({ id: p.id, amount: p.amount, label: p.kind === "devolucion" ? "Devolución" : "Pago" })}
          />
        ))}
      </div>
      {(!cancelled || ((!closed || me.isAdmin) && money.paid > 0)) && (
        <div className="flex justify-end gap-2 border-t border-line px-5 py-3">
          {(!closed || me.isAdmin) && money.paid > 0 && (
            <Button size="sm" variant="danger" onClick={() => openRefund({ jobId: job.id })}>
              Devolución
            </Button>
          )}
          {!cancelled && (
            <Button size="sm" onClick={() => openPayment(job.id)}>
              <Plus /> Registrar pago
            </Button>
          )}
        </div>
      )}
      <VoidPaymentDialog payment={voiding} onClose={() => setVoiding(null)} />
    </section>
  );
}

function PaymentRow({ p, me, menuOpen, setMenu, onVoid }: { p: JobJSON["payments"][number]; me: Me; menuOpen: boolean; setMenu: (v: boolean) => void; onVoid: () => void }) {
  const voided = !!p.voidedAt;
  const refund = p.kind === "devolucion";
  return (
    <div className="border-b border-line py-3 last:border-b-0">
      <div className={cn("group relative grid grid-cols-[10px_92px_minmax(0,1fr)_auto] items-center gap-3 text-[15px]", voided && "text-faint line-through")}>
        <span className={cn("size-2 rounded-full", voided ? "bg-faint" : refund ? "bg-danger" : "bg-success")} />
        <span className="font-mono text-[14px] text-muted">
          {dayMonthNum(p.paidAt)}/{p.paidAt.slice(0, 4)}
        </span>
        <span className="min-w-0 truncate" title={"Registró " + (p.createdBy?.name ?? "—")}>
          {METHOD_LABEL[p.method]}
          {p.operationNumber && " · " + p.operationNumber}
          {p.label && p.label !== "Pago" && <span className={cn("ml-2 text-xs", refund ? "text-danger" : p.label.startsWith("extra") ? "text-warning" : "text-faint")}>{p.label.toLowerCase()}</span>}
          <span className="block text-xs text-faint no-underline">{p.createdBy?.name ?? "—"}</span>
        </span>
        <span className="flex items-center gap-1">
          <span className={cn("font-semibold tabular-nums", refund && !voided && "text-danger")}>
            {refund ? "− " : ""}
            {formatMoney(p.amount)}
          </span>
          {me.isAdmin && !voided && (
            <span className="relative">
              <button type="button" aria-label="Más acciones del pago" onClick={() => setMenu(!menuOpen)} className="press grid size-7 place-items-center rounded text-muted hover-fine:hover:bg-hover">
                <MoreHorizontal className="size-4" />
              </button>
              {menuOpen && (
                <div className="pop-in absolute top-8 right-0 z-10 w-44 overflow-hidden rounded-md border bg-surface py-1 text-[13px] shadow-[0_12px_32px_rgba(0,0,0,0.35)]" style={{ transformOrigin: "top right" }}>
                  <button
                    type="button"
                    onClick={() => {
                      setMenu(false);
                      onVoid();
                    }}
                    className="row w-full px-3 py-2 text-left text-danger"
                  >
                    Anular {refund ? "devolución" : "pago"}
                  </button>
                </div>
              )}
            </span>
          )}
        </span>
      </div>
      {voided && (
        <p className="mt-2 ml-[22px] rounded bg-danger-soft px-2 py-1 text-xs text-danger">
          Anulado por {p.voidedBy?.name ?? "—"} · {p.voidedAt && dayMonthNum(p.voidedAt)} · «{p.voidReason}»
        </p>
      )}
      {refund && p.reason && !voided && <p className="mt-1 ml-[22px] text-xs text-muted">{p.reason}</p>}
    </div>
  );
}

/** Cliente (rediseño 27/11): con WhatsApp y llamada a un toque. */
/**
 * «Enviado al cliente» (Mark, 28/11): el trabajo se mete en una carta que vuela hasta la tarjeta Cliente.
 * Dura menos de 1 s, no bloquea (el guardado empieza al despegar) y se salta con «reducir movimiento».
 */
function sendAsLetter(from: HTMLElement, done: () => void) {
  const target = document.querySelector<HTMLElement>("[data-client-card]");
  if (!target || window.matchMedia("(prefers-reduced-motion: reduce)").matches || !("animate" in HTMLElement.prototype)) return done();
  const a = from.getBoundingClientRect();
  const b = target.getBoundingClientRect();
  const x0 = a.left + a.width / 2 - 32;
  const y0 = a.top + a.height / 2 - 24;
  const dx = b.left + 60 - (x0 + 32);
  const dy = b.top + b.height / 2 - (y0 + 24);
  const wrap = document.createElement("div");
  wrap.setAttribute("aria-hidden", "true");
  wrap.style.cssText = `position:fixed;left:${x0}px;top:${y0}px;width:64px;height:48px;z-index:60;pointer-events:none;color:var(--fg);will-change:transform,opacity`;
  // Todo el sobre se dibuja a 64×48 y se agranda ×1.75 (Mark, 28/11: animaciones más grandes).
  wrap.innerHTML = `<div style="position:absolute;inset:0;transform:scale(1.75)">
    <div data-page style="position:absolute;left:14px;top:-22px;width:36px;height:44px;border-radius:4px;background:var(--fg);box-shadow:0 4px 14px rgba(0,0,0,.35);padding:7px 6px;display:flex;flex-direction:column;gap:4px">
      <i style="height:3px;border-radius:2px;background:var(--bg);opacity:.5"></i><i style="height:3px;width:70%;border-radius:2px;background:var(--bg);opacity:.35"></i><i style="height:3px;width:85%;border-radius:2px;background:var(--bg);opacity:.35"></i>
    </div>
    <svg data-env viewBox="0 0 64 48" width="64" height="48" style="position:absolute;inset:0;filter:drop-shadow(0 10px 24px rgba(0,0,0,.5))">
      <rect x="2" y="6" width="60" height="40" rx="6" fill="var(--warning)" stroke="rgba(0,0,0,.55)" stroke-width="2"/>
      <path d="M4 10 L32 30 L60 10" fill="none" stroke="rgba(0,0,0,.6)" stroke-width="2.4" stroke-linejoin="round"/>
    </svg></div>`;
  document.body.appendChild(wrap);
  const page = wrap.querySelector<HTMLElement>("[data-page]")!;
  const env = wrap.querySelector<SVGElement>("[data-env]")!;
  const out = "cubic-bezier(0.23, 1, 0.32, 1)";
  env.animate(
    [
      { opacity: 0, transform: "scale(0.7)" },
      { opacity: 1, transform: "scale(1)" },
    ],
    { duration: 180, easing: out, fill: "forwards" },
  );
  page
    .animate(
      [
        { transform: "translateY(-6px)", opacity: 1 },
        { transform: "translateY(26px) scaleY(0.8)", opacity: 1, offset: 0.85 },
        { transform: "translateY(28px) scaleY(0.8)", opacity: 0 },
      ],
      { duration: 300, delay: 60, easing: "cubic-bezier(0.55, 0, 0.6, 1)", fill: "forwards" },
    )
    .finished.then(() => {
      done();
      // Vuelo en arco hasta la tarjeta Cliente.
      const frames: Keyframe[] = [];
      for (let i = 0; i <= 12; i++) {
        const t = i / 12;
        const lift = -Math.min(140, Math.abs(dx) * 0.35 + 50) * 4 * t * (1 - t);
        frames.push({
          transform: `translate(${dx * t}px, ${dy * t + lift}px) rotate(${-8 + 8 * t}deg) scale(${1 - 0.5 * t})`,
          opacity: t > 0.9 ? 1 - (t - 0.9) * 10 : 1,
        });
      }
      wrap.animate(frames, { duration: 560, easing: "cubic-bezier(0.45, 0, 0.25, 1)", fill: "forwards" }).finished.then(() => {
        wrap.remove();
        target.animate([{ boxShadow: "0 0 0 0 color-mix(in srgb, var(--warning) 45%, transparent)" }, { boxShadow: "0 0 0 10px transparent" }], { duration: 650, easing: out });
        target.animate([{ transform: "scale(1)" }, { transform: "scale(1.012)" }, { transform: "scale(1)" }], { duration: 320, easing: out });
      });
    });
}

/**
 * Deshacer el envío (Mark, 28/11): la carta sale de la tarjeta, crece un poco y se rompe en dos.
 * Menos de 1 s; el cambio se guarda cuando se rompe. Con «reducir movimiento» se guarda directo.
 */
function tearLetter(from: HTMLElement, done: () => void) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !("animate" in HTMLElement.prototype)) return done();
  const card = from.closest<HTMLElement>("[data-client-card]") ?? from;
  const r = card.getBoundingClientRect();
  const x = r.left + r.width / 2 - 32;
  const y = r.bottom - 90;
  const env = `<svg viewBox="0 0 64 48" width="64" height="48" style="display:block;filter:drop-shadow(0 10px 24px rgba(0,0,0,.5))"><rect x="2" y="6" width="60" height="40" rx="6" fill="var(--warning)" stroke="rgba(0,0,0,.55)" stroke-width="2"/><path d="M4 10 L32 30 L60 10" fill="none" stroke="rgba(0,0,0,.6)" stroke-width="2.4" stroke-linejoin="round"/></svg>`;
  // Borde dentado del corte, igual en las dos mitades.
  const cut = "50% 0, 44% 18%, 55% 36%, 45% 54%, 56% 72%, 47% 88%, 52% 100%";
  const wrap = document.createElement("div");
  wrap.setAttribute("aria-hidden", "true");
  wrap.style.cssText = `position:fixed;left:${x}px;top:${y}px;width:64px;height:48px;z-index:60;pointer-events:none;color:var(--fg);will-change:transform,opacity`;
  wrap.innerHTML = `<div style="position:absolute;inset:0;transform:scale(1.75)"><div data-l style="position:absolute;inset:0;clip-path:polygon(0 0, ${cut}, 0 100%)">${env}</div><div data-r style="position:absolute;inset:0;clip-path:polygon(100% 0, ${cut}, 100% 100%)">${env}</div></div>`;
  document.body.appendChild(wrap);
  const l = wrap.querySelector<HTMLElement>("[data-l]")!;
  const rt = wrap.querySelector<HTMLElement>("[data-r]")!;
  const out = "cubic-bezier(0.23, 1, 0.32, 1)";
  wrap
    .animate(
      [
        { transform: "translateY(10px) scale(0.6)", opacity: 0 },
        { transform: "translateY(-34px) scale(1.15)", opacity: 1, offset: 0.7 },
        { transform: "translateY(-38px) scale(1.25)", opacity: 1 },
      ],
      { duration: 340, easing: out, fill: "forwards" },
    )
    .finished.then(() => {
      done();
      const fall = { duration: 460, easing: "cubic-bezier(0.55, 0, 0.6, 1)", fill: "forwards" as const };
      l.animate(
        [
          { transform: "translate(0,0) rotate(0)", opacity: 1 },
          { transform: "translate(-22px, 46px) rotate(-24deg)", opacity: 0 },
        ],
        fall,
      );
      rt.animate(
        [
          { transform: "translate(0,0) rotate(0)", opacity: 1 },
          { transform: "translate(22px, 46px) rotate(24deg)", opacity: 0 },
        ],
        fall,
      ).finished.then(() => wrap.remove());
    });
}

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** Ventana informativa (Mark, 28/11): el trabajo se quedó sin pagos y no se puede seguir avanzando. */
function NoPayDialog({ job, total }: { job: JobJSON; total: number }) {
  const [open, setOpen] = useState(false);
  const { openPayment } = useJobDialogs();
  useEffect(() => {
    const on = () => setOpen(true);
    window.addEventListener("job:nopay", on);
    return () => window.removeEventListener("job:nopay", on);
  }, []);
  const voided = job.payments.filter((p) => p.voidedAt).length;
  return (
    <D.Root open={open} onOpenChange={setOpen}>
      {open && (
        <D.Portal>
          <D.Overlay className="overlay fixed inset-0 z-50 bg-scrim backdrop-blur-[3px]" />
          <D.Content
            aria-describedby={undefined}
            className="modal fixed top-1/2 left-1/2 z-50 w-[calc(100vw-24px)] max-w-[520px] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-2xl border bg-side p-6 shadow-[0_30px_80px_rgba(0,0,0,0.5)] focus:outline-none [&_*]:leading-[normal]"
          >
            <div className="flex items-start gap-4">
              <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-warning/15 text-warning">
                <Wallet className="size-6" strokeWidth={1.8} />
              </span>
              <div>
                <D.Title className="text-[22px] font-semibold tracking-[-0.01em]">El trabajo no tiene pagos</D.Title>
                <p className="mt-2 text-[15px] text-fg-2">
                  {voided ? "Se anuló el pago y" : "Todavía no hay pagos y"} no se puede seguir marcando avance ni pasarlo a Terminado. Registra el adelanto (al menos el 50 %:{" "}
                  <b className="font-semibold text-warning">{formatMoney(Math.round((total / 2) * 100) / 100)}</b>) para continuar.
                </p>
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-3">
              <button type="button" onClick={() => setOpen(false)} className="press h-11 rounded-lg border bg-surface px-5 text-[15px] font-medium">
                Entendido
              </button>
              <button type="button" autoFocus onClick={() => (setOpen(false), openPayment(job.id))} className="press inline-flex h-11 items-center gap-2 rounded-lg bg-warning px-5 text-[15px] font-semibold text-bg">
                <Plus className="size-5" /> Registrar pago
              </button>
            </div>
          </D.Content>
        </D.Portal>
      )}
    </D.Root>
  );
}

/** Cerrar el aviso deshace el envío: vuelve a Terminado para enviarlo otra vez (Mark, 28/11). */
function UndoSent({ jobId }: { jobId: string }) {
  const { pending, run } = useAct();
  return (
    <button
      type="button"
      aria-label="Deshacer el envío"
      title="Deshacer: vuelve a Terminado para enviarlo otra vez"
      disabled={pending}
      onClick={(e) => tearLetter(e.currentTarget, () => run(() => unmarkSent(jobId), "Envío deshecho: volvió a Terminado."))}
      className="press grid size-9 shrink-0 place-items-center self-start rounded-lg border border-warning-line bg-bg/40 text-warning hover-fine:hover:bg-warning/15 disabled:opacity-50"
    >
      <X className="size-4" />
    </button>
  );
}

function ClientCard({ job }: { job: JobJSON }) {
  return (
    <section data-client-card className="overflow-hidden rounded-xl border bg-surface">
      <h3 className="flex items-center gap-3.5 border-b border-line px-5 py-3.5 text-[19px] font-semibold">
        <Users className="size-6 text-muted" strokeWidth={1.6} />
        Cliente
      </h3>
      <div className="flex items-center gap-3.5 px-5 py-4">
        <span className="grid size-12 shrink-0 place-items-center rounded-full bg-line text-[16px] font-semibold">{initials(job.client.name)}</span>
        <Link href={"/clientes/" + job.client.id} className="min-w-0 flex-1 hover-fine:hover:underline">
          <span className="block truncate text-[17px] font-medium">{job.client.name}</span>
          <span className="block font-mono text-[13px] text-muted">{formatPhone(job.client.whatsapp)}</span>
        </Link>
        <a
          href={"https://wa.me/51" + job.client.whatsapp}
          target="_blank"
          rel="noreferrer"
          aria-label="Escribir por WhatsApp"
          title="Escribir por WhatsApp"
          className="press grid size-12 place-items-center rounded-lg border bg-bg text-success hover-fine:hover:border-success-line"
        >
          <MessageCircle className="size-6" strokeWidth={1.7} />
        </a>
        <a href={"tel:+51" + job.client.whatsapp} aria-label="Llamar" title="Llamar" className="press grid size-12 place-items-center rounded-lg border bg-bg hover-fine:hover:border-border-strong">
          <Phone className="size-5" strokeWidth={1.7} />
        </a>
      </div>
      {job.status === "en_revision" && (
        // Más notorio (Mark, 28/11): borde ámbar a la izquierda, ícono de sobre que palpita y la ✕ como botón visible.
        <div className="enter flex items-start gap-3.5 border-t border-l-4 border-t-warning-line border-l-warning bg-warning/10 px-4 py-3.5">
          <span className="relative mt-0.5 grid size-9 shrink-0 place-items-center rounded-full bg-warning/20 text-warning">
            <span className="absolute inset-0 animate-ping rounded-full bg-warning/25 motion-reduce:hidden" />
            <Mail className="relative size-[18px]" strokeWidth={1.9} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[15.5px] font-semibold text-warning">Esperando respuesta del cliente</span>
            {job.sentAt && (
              <span className="mt-1 block text-[13.5px] leading-snug text-fg-2">
                {cap(timeAgo(job.sentAt))} marcaste que se lo enviaste. <b className="font-semibold text-fg">Si aún no lo hiciste, ciérralo con ✕.</b>
              </span>
            )}
          </span>
          <UndoSent jobId={job.id} />
        </div>
      )}
    </section>
  );
}

/** Cómo se arma el precio total: ítems, factor por ciclo, recargo, adicional, descuento y extras (Mark, 27/11). */
function PriceBreakdown({ job, money }: { job: JobJSON; money: Money }) {
  const base = round2(job.items.reduce((a, i) => a + i.basePrice * i.quantity, 0));
  const items = round2(job.items.reduce((a, i) => a + i.amount, 0));
  const cycleUp = round2(items - base);
  const factor = job.items.find((i) => i.pricingMode === "ciclo")?.factor ?? 1;
  const surcharge = round2(items * (job.urgencyPct / 100));
  const urg = job.urgency === "normal" ? "Normal" : job.urgency === "alta" ? "Alta" : "Urgente";
  const line = (k: ReactNode, v: number, cls?: string, sign = "") => (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-[14px]">
      <span className="text-muted">{k}</span>
      <span className={cn("tabular-nums", cls)}>
        {sign}
        {formatMoney(Math.abs(v))}
      </span>
    </div>
  );
  return (
    <div className="enter mb-3 rounded-lg border bg-bg/40 px-4 py-2">
      {line(`Ítems del tarifario (${job.items.length})`, base)}
      {cycleUp > 0.004 &&
        line(
          <>
            Incremento por ciclo {job.cycle} <span className="text-faint">×{factor.toFixed(2)}</span>
          </>,
          cycleUp,
          undefined,
          "+ ",
        )}
      {job.urgencyPct > 0 &&
        line(
          <>
            Prioridad {urg} <span className="text-faint">+{job.urgencyPct} %</span>
          </>,
          surcharge,
          "text-warning",
          "+ ",
        )}
      {job.complexityExtra > 0 && line("Adicional por complejidad", job.complexityExtra, undefined, "+ ")}
      {job.discount > 0 && line("Descuento", job.discount, "text-success", "− ")}
      {money.extras > 0 && (
        <>
          <div className="my-1 border-t border-line" />
          {line("Precio pactado", job.price)}
          {line("Extras (correcciones cobradas)", money.extras, "text-warning", "+ ")}
        </>
      )}
      <div className="mt-1 flex items-baseline justify-between border-t border-line pt-2 text-[15px] font-semibold">
        <span>Precio total</span>
        <span className="tabular-nums">{formatMoney(money.total)}</span>
      </div>
    </div>
  );
}

/** Resumen económico (rediseño 27/11): si el precio cambió, cada fila muestra «antes → ahora». */
function MoneyCard({ job, money, change }: { job: JobJSON; money: Money; change: PriceChange | null }) {
  const [open, setOpen] = useState(false);
  const cancelled = job.status === "cancelado";
  const ch = change && (Math.abs(change.price - money.total) > 0.004 || Math.abs(change.paid - money.paid) > 0.004) ? change : null;
  const row = (k: ReactNode, now: number, before: number | null, cls?: string, info?: string) => (
    <div className="flex items-center justify-between gap-3 border-b border-line py-3 last:border-b-0">
      <span className="flex items-center gap-1.5 text-[16px] text-fg-2">
        {k}
        {info && <Info className="size-4 text-faint" aria-label={info} />}
      </span>
      <span className="flex items-center gap-2.5 tabular-nums">
        {before !== null && Math.abs(before - now) > 0.004 && (
          <>
            <span className="text-[15px] text-faint line-through">{formatMoney(before)}</span>
            <ArrowRight className="size-4 text-muted" />
          </>
        )}
        <span className={cn("text-[18px] font-semibold", cls)}>{formatMoney(now)}</span>
      </span>
    </div>
  );
  return (
    <section className="overflow-hidden rounded-xl border bg-surface">
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
        <h3 className="flex items-center gap-3.5 text-[19px] font-semibold">
          <Coins className="size-6 text-muted" strokeWidth={1.6} />
          Resumen económico
        </h3>
        {ch && (
          <span className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-warning-line bg-warning-soft px-2.5 text-[13px] text-warning">
            <RefreshCw className="size-3.5" /> Cambio de precio
          </span>
        )}
      </div>
      <div className="px-5 py-1">
        {money.extras > 0 && (
          <div className="flex items-baseline justify-between border-b border-line py-3 text-[15px] text-muted">
            <span>Precio pactado + extras</span>
            <span className="tabular-nums">
              {formatMoney(job.price)} + <span className="text-warning">{formatMoney(money.extras)}</span>
            </span>
          </div>
        )}
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="block w-full text-left [&>div]:border-b-0">
          {row(
            <>
              Precio total <ChevronDown className={cn("size-4 text-muted transition-transform duration-200", open && "rotate-180")} />
            </>,
            money.total,
            ch?.price ?? null,
          )}
        </button>
        {open && <PriceBreakdown job={job} money={money} />}
        <div className="border-b border-line" />
        {/* Pagado y pendiente juntos en una barra de avance (Mark, 27/11). */}
        {(() => {
          const pct = money.total > 0 ? Math.min(100, Math.round((money.paid / money.total) * 100)) : money.paid > 0 ? 100 : 0;
          const over = round2(money.paid - money.total);
          const full = money.state === "pagado" || money.state === "de_mas";
          return (
            <div className="py-3.5">
              <div className="flex items-baseline justify-between gap-3 text-[15px]">
                <span className="text-fg-2">
                  Cobrado <span className="font-semibold text-fg tabular-nums">{formatMoney(money.paid)}</span> <span className="text-muted">de {formatMoney(money.total)}</span>
                </span>
                <span className={cn("text-[14px] tabular-nums", full ? "text-success" : "text-muted")}>{pct} %</span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Cobrado">
                <div className={cn("grow-x h-full rounded-full", money.state === "de_mas" ? "bg-warning" : "bg-success")} style={{ width: `${pct}%` }} />
              </div>
              <div className="mt-3 flex items-center justify-between gap-3">
                {cancelled ? (
                  <span className="text-[15px] text-faint">
                    Pendiente <span className="line-through">{formatMoney(Math.max(0, money.total - money.paid))}</span> · no se cobra
                  </span>
                ) : money.state === "de_mas" ? (
                  <span className="text-[15px] text-warning">
                    Pagado de más <b className="text-[18px] font-semibold tabular-nums">{formatMoney(over)}</b>
                  </span>
                ) : full ? (
                  <span className="inline-flex items-center gap-1.5 text-[15px] font-medium text-success">
                    <Check className="size-4" strokeWidth={2.6} /> Pagado completo
                  </span>
                ) : (
                  <span className="flex items-center gap-2.5 text-[15px] text-fg-2">
                    Falta cobrar
                    {ch && Math.abs(ch.pending - money.pending) > 0.004 && (
                      <>
                        <span className="text-[14px] text-faint line-through tabular-nums">{formatMoney(ch.pending)}</span>
                        <ArrowRight className="size-4 text-muted" />
                      </>
                    )}
                    <b className="text-[18px] font-semibold text-warning tabular-nums">{formatMoney(money.pending)}</b>
                  </span>
                )}
                {ch && Math.abs(ch.paid - money.paid) > 0.004 && (
                  <span className="text-[13px] text-faint">
                    antes cobrado <span className="line-through">{formatMoney(ch.paid)}</span>
                  </span>
                )}
              </div>
            </div>
          );
        })()}
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-line px-5 py-3 text-[13px] text-muted">
        <Info className="size-4 shrink-0" />
        {ch ? (
          <>
            <span className="rounded-md bg-line px-2 py-0.5 text-fg-2">Precio actualizado</span>
            <span className="min-w-0">
              · {ch.summary.replace(/^editó el trabajo: /, "").replace(/ · «.*»$/, "")}
              {ch.paid - money.paid > 0.004 && <> · se aplicó una devolución de {formatMoney(round2(ch.paid - money.paid))}</>}
            </span>
          </>
        ) : (
          <span>
            {job.urgency === "normal" ? "Normal" : job.urgency === "alta" ? "Alta" : "Urgente"} <span className={job.urgencyPct ? "text-danger" : ""}>+{job.urgencyPct} %</span>
            {job.complexityExtra > 0 && <> · adicional {formatMoney(job.complexityExtra)}</>}
            {job.discount > 0 && <> · descuento − {formatMoney(job.discount)}</>}
          </span>
        )}
      </div>
    </section>
  );
}

function RelatedSection({ job }: { job: JobJSON }) {
  const links: { label: string; code: string; title: string }[] = [];
  if (job.continues) links.push({ label: job.status === "cancelado" ? "Retoma" : "Continúa", code: job.continues.code, title: job.continues.title });
  for (const c of job.continuedBy) links.push({ label: "Siguió en", code: c.code, title: c.title });
  if (job.parent) links.push({ label: "Relacionado con", code: job.parent.code, title: job.parent.title });
  for (const c of job.children) links.push({ label: "Relacionado", code: c.code, title: c.title });
  if (!links.length) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {links.map((l) => (
        <Link key={l.code + l.label} href={`/trabajos/${l.code}`} className="press inline-flex h-8 items-center gap-2 rounded-md border bg-surface px-3 text-[13px] hover-fine:hover:border-border-strong">
          <span className="text-muted">{l.label}</span>
          <span className="font-mono">{l.code}</span>
          <span className="max-w-60 truncate text-muted">{l.title}</span>
        </Link>
      ))}
    </div>
  );
}

/* ---------- Archivos (RF-24, RF-25, RF-31) ---------- */

function FilesTab({ job, me, driveReady, linked }: { job: JobJSON; me: Me; driveReady: boolean; linked: LinkedBlock[] }) {
  const folders = [
    { key: "recibido", n: "01", name: "Recibido", hint: "lo que mandó el cliente" },
    { key: "avances", n: "02", name: "Avances", hint: "" },
    { key: "entrega_final", n: "03", name: "Entrega final", hint: "" },
  ] as const;
  return (
    <div className="enter flex flex-col gap-4">
      {!driveReady ? (
        <div className="flex items-start gap-3 rounded-lg border border-warning-line bg-warning-soft px-4 py-3 text-[13px]">
          <FolderOpen className="mt-0.5 size-4 text-warning" />
          <p className="min-w-0 flex-1">
            <b className="font-medium">Drive todavía no está conectado.</b>
            <span className="block text-muted">
              Cuando {me.isAdmin ? "lo conectes" : "el admin lo conecte"} en Configuración, este trabajo tendrá su carpeta {job.code} con Recibido, Avances y Entrega final.
            </span>
          </p>
          {me.isAdmin && (
            <Button size="sm" asChild>
              <Link href="/configuracion">Conectar Drive</Link>
            </Button>
          )}
        </div>
      ) : (
        <div className="flex items-center justify-between rounded-lg border bg-surface px-4 py-3">
          <div>
            <p className="font-mono text-[11px] text-muted">Carpeta en Drive</p>
            <p className="text-sm">
              {job.code} - {job.client.name} - {job.title.slice(0, 32)}
            </p>
          </div>
          {job.driveFolderId && (
            <Button size="sm" asChild>
              <a href={`https://drive.google.com/drive/folders/${job.driveFolderId}`} target="_blank" rel="noreferrer">
                <FolderOpen /> Abrir en Drive
              </a>
            </Button>
          )}
        </div>
      )}
      {folders.map((f) => {
        const files = job.files.filter((x) => x.folder === f.key);
        return (
          <section key={f.key} className={cn(!driveReady && "opacity-60")}>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="flex items-baseline gap-2 text-sm font-medium">
                <span className="font-mono text-[11px] font-normal text-faint">{f.n}</span>
                {f.name}
                <span className="font-mono text-[11px] font-normal text-muted">{files.length}</span>
                {f.hint && <span className="text-xs font-normal text-faint">{f.hint}</span>}
              </h3>
            </div>
            {files.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border-strong px-4 py-4 text-center text-xs text-faint">
                {driveReady ? `Arrastra aquí ${f.key === "entrega_final" ? "la entrega final" : "los archivos"} o usa Subir aquí` : "Sin carpeta"}
              </p>
            ) : (
              <div className="overflow-hidden rounded-lg border bg-surface">
                {files.map((x, i) => (
                  <a key={x.id} href={x.webViewLink ?? "#"} target="_blank" rel="noreferrer" className={cn("row flex items-center gap-3 px-4 py-2.5 text-[13px]", i > 0 && "border-t border-line")}>
                    <span className="w-10 font-mono text-[10px] text-muted">{x.name.split(".").pop()?.toUpperCase()}</span>
                    <span className="min-w-0 flex-1 truncate">{x.name}</span>
                    <span className="text-xs text-faint">
                      {x.uploadedBy?.name ?? "—"} · {dayMonth(x.createdAt)}
                    </span>
                  </a>
                ))}
              </div>
            )}
          </section>
        );
      })}
      <p className="text-xs text-faint">Arrastra archivos sobre cualquier sección para subirlos a esa carpeta. Borrar archivos solo lo puede hacer el administrador.</p>
      {linked.map((l) => (
        <LinkedFold key={l.id} l={l} count={l.files.length} unit={l.files.length === 1 ? "archivo" : "archivos"}>
          {l.files.length === 0 ? (
            <p className="px-4 py-4 text-center text-[13px] text-faint">Sin archivos todavía.</p>
          ) : (
            l.files.map((x, i) => (
              <a key={x.id} href={x.webViewLink ?? "#"} target="_blank" rel="noreferrer" className={cn("row flex items-center gap-3 px-4 py-2.5 text-[13px]", i > 0 && "border-t border-line")}>
                <span className="w-10 font-mono text-[10px] text-muted">{x.name.split(".").pop()?.toUpperCase()}</span>
                <span className="min-w-0 flex-1 truncate">{x.name}</span>
                <span className="text-xs text-faint">
                  {FOLDER_LABEL[x.folder] ?? x.folder} · {x.uploadedBy ?? "—"} · {dayMonth(x.createdAt)}
                </span>
              </a>
            ))
          )}
        </LinkedFold>
      ))}
    </div>
  );
}

/* ---------- Notas (RF-44, RF-67) ---------- */

type NoteKind = "apunte" | "aviso" | "entrega";
const NOTE_KIND: Record<NoteKind, { label: string; cls: string }> = {
  apunte: { label: "apunte", cls: "bg-line text-fg-2" },
  aviso: { label: "aviso", cls: "bg-warning/15 text-warning" },
  entrega: { label: "entrega", cls: "bg-success/15 text-success" },
};

/** Notas (RF-44, RF-67), rediseño de Mark del 28/11: lista con filtros y fijadas, y «Escribir nota» al lado. */
function NotesTab({ job, lastSeen, meId, isAdmin }: { job: JobJSON; lastSeen: string | null; meId: string; isAdmin: boolean }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [kind, setKind] = useState<NoteKind>("apunte");
  const [kindOpen, setKindOpen] = useState(false);
  const [f, setF] = useState<"todas" | "mias" | "fijadas">("todas");
  const [menu, setMenu] = useState<string | null>(null);
  const [pending, start] = useTransition();
  // Editar y borrar: el admin cualquiera; los demás, solo las suyas (Mark, 28/11).
  const [editing, setEditing] = useState<{ id: string; body: string } | null>(null);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  useCancelConfirm(confirmDel, () => setConfirmDel(null));
  const canChange = (n: JobJSON["notes"][number]) => isAdmin || n.author?.id === meId;
  const saveEdit = () => {
    if (!editing) return;
    start(async () => {
      const r = await editNote(editing.id, editing.body);
      if (!r.ok) return void toast.error(r.error);
      setEditing(null);
      toast.success("Nota editada.");
      router.refresh();
    });
  };
  const remove = (id: string) =>
    start(async () => {
      setMenu(null);
      setConfirmDel(null);
      const r = await deleteNote(id);
      if (!r.ok) return void toast.error(r.error);
      toast.success("Nota borrada. Queda en el Historial.");
      router.refresh();
    });
  const save = () => {
    if (body.trim().length < 2) return flashField("noteBody", "Escribe la nota");
    start(async () => {
      const r = await addNote({ jobId: job.id, body, kind });
      if (!r.ok) return void toast.error(r.error);
      setBody("");
      setKind("apunte");
      toast.success("Nota guardada.");
      router.refresh();
    });
  };
  const pin = (id: string, v: boolean) =>
    start(async () => {
      setMenu(null);
      const r = await setNotePinned(id, v);
      if (!r.ok) return void toast.error(r.error);
      router.refresh();
    });
  const all = [...job.notes].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAt.localeCompare(a.createdAt));
  const list = all.filter((n) => (f === "mias" ? n.author?.id === meId : f === "fijadas" ? n.pinned : true));
  const filters = [
    { k: "todas", label: "Todas" },
    { k: "mias", label: "Mías" },
    { k: "fijadas", label: "Fijadas" },
  ] as const;

  return (
    <div className="enter grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="flex items-center gap-3 text-[20px] font-semibold">
            <span className="grid size-9 place-items-center rounded-lg border bg-surface">
              <NotebookPen className="size-[18px] text-fg-2" strokeWidth={1.7} />
            </span>
            Notas internas
            <span className="rounded-md bg-line px-2 py-0.5 text-[14px] font-medium text-fg-2 tabular-nums">{job.notes.length}</span>
          </h3>
          <div role="tablist" aria-label="Filtrar notas" className="flex gap-1.5">
            {filters.map((x) => (
              <button
                key={x.k}
                type="button"
                role="tab"
                aria-selected={f === x.k}
                onClick={() => setF(x.k)}
                className={cn(
                  "press inline-flex h-9 items-center gap-1.5 rounded-lg border px-3.5 text-[14px] transition-colors",
                  f === x.k ? "border-transparent bg-fg text-bg" : "bg-surface text-fg-2 hover-fine:hover:border-border-strong",
                )}
              >
                {x.k === "fijadas" && <Pin className="size-3.5" />}
                {x.label}
              </button>
            ))}
          </div>
        </div>

        {list.length === 0 && (
          <p className="rounded-xl border border-dashed px-4 py-8 text-center text-[14px] text-faint">
            {f === "todas" ? "Todavía no hay notas." : f === "mias" ? "No has escrito notas en este trabajo." : "No hay notas fijadas."}
          </p>
        )}
        {list.map((n) => {
          const isNew = n.author?.id !== meId && (!lastSeen || n.createdAt > lastSeen);
          const k = NOTE_KIND[(n.kind as NoteKind) ?? "apunte"] ?? NOTE_KIND.apunte;
          return (
            <article key={n.id} className={cn("relative rounded-xl border px-4 py-3.5 transition-colors", n.pinned ? "border-warning-line bg-warning/[0.07]" : isNew ? "border-warning-line bg-surface" : "bg-surface")}>
              {n.pinned && (
                <span className="mb-2 inline-flex items-center gap-1.5 rounded-md bg-warning/15 px-2 py-0.5 text-[12.5px] text-warning">
                  <Pin className="size-3.5" /> Fijada
                </span>
              )}
              <div className="flex gap-3">
                <Avatar name={n.author?.name} className="mt-0.5 size-9 text-[11px]" />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-[14px]">
                    <b className="font-semibold">{n.author?.name ?? "—"}</b>
                    <span className="font-mono text-[12px] text-faint tabular-nums">
                      {dayMonthNum(n.createdAt)} {timeLima(n.createdAt)}
                    </span>
                    <span className="text-faint">•</span>
                    {n.isHandoff ? (
                      <span className="rounded-md bg-warning/15 px-2 py-0.5 text-[12.5px] text-warning">soltó el trabajo</span>
                    ) : (
                      <span className={cn("rounded-md px-2 py-0.5 text-[12.5px]", k.cls)}>{k.label}</span>
                    )}
                    {isNew && <span className="rounded-full bg-warning px-1.5 text-[11px] font-medium text-bg">nueva</span>}
                  </p>
                  {editing?.id === n.id ? (
                    <div className="mt-2 flex flex-col gap-2">
                      <textarea
                        autoFocus
                        value={editing.body}
                        onChange={(e) => setEditing({ id: n.id, body: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") {
                            e.stopPropagation();
                            setEditing(null);
                          } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) saveEdit();
                        }}
                        rows={3}
                        className="w-full resize-y rounded-lg border bg-bg/60 px-3 py-2 text-[14.5px] outline-none focus:border-muted"
                      />
                      <div className="flex justify-end gap-2">
                        <button type="button" onClick={() => setEditing(null)} className="press h-9 rounded-lg border px-3 text-[14px]">
                          Cancelar
                        </button>
                        <button
                          type="button"
                          onClick={saveEdit}
                          disabled={pending || editing.body.trim().length < 2}
                          className="press h-9 rounded-lg bg-warning px-3.5 text-[14px] font-semibold text-bg disabled:opacity-50"
                        >
                          Guardar
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="mt-1.5 text-[14.5px] whitespace-pre-wrap text-fg-2">{n.body}</p>
                  )}
                </div>
                <div className="relative flex shrink-0 items-start gap-1">
                  {n.pinned && (
                    <button
                      type="button"
                      aria-label="Dejar de fijar"
                      title="Dejar de fijar"
                      onClick={() => pin(n.id, false)}
                      className="press grid size-8 place-items-center rounded-md text-warning hover-fine:hover:bg-line"
                    >
                      <Pin className="size-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label="Más opciones"
                    aria-expanded={menu === n.id}
                    onClick={() => (setMenu(menu === n.id ? null : n.id), setConfirmDel(null))}
                    className="press grid size-8 place-items-center rounded-md text-muted hover-fine:hover:bg-line hover-fine:hover:text-fg"
                  >
                    <MoreHorizontal className="size-4" />
                  </button>
                  {menu === n.id && (
                    <div role="menu" className="pop-in absolute top-9 right-0 z-20 w-44 origin-top-right rounded-lg border bg-surface p-1 shadow-[0_16px_40px_rgba(0,0,0,0.5)]">
                      <button type="button" role="menuitem" onClick={() => pin(n.id, !n.pinned)} className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-[14px] hover-fine:hover:bg-line">
                        <Pin className="size-4 text-muted" /> {n.pinned ? "Dejar de fijar" : "Fijar arriba"}
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => (navigator.clipboard?.writeText(n.body), toast.success("Nota copiada."), setMenu(null))}
                        className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-[14px] hover-fine:hover:bg-line"
                      >
                        <FileText className="size-4 text-muted" /> Copiar texto
                      </button>
                      {canChange(n) && (
                        <>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => (setEditing({ id: n.id, body: n.body }), setMenu(null))}
                            className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-[14px] hover-fine:hover:bg-line"
                          >
                            <Pencil className="size-4 text-muted" /> Editar
                          </button>
                          {confirmDel === n.id ? (
                            <button
                              type="button"
                              role="menuitem"
                              data-confirm
                              onClick={() => remove(n.id)}
                              className="flex w-full items-center gap-2 rounded-md bg-danger/15 px-2.5 py-2 text-left text-[14px] font-medium text-danger"
                            >
                              <Trash2 className="size-4" /> ¿Seguro? Borrar
                            </button>
                          ) : (
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => setConfirmDel(n.id)}
                              className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-[14px] text-danger hover-fine:hover:bg-danger/10"
                            >
                              <Trash2 className="size-4" /> Borrar
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>

      <aside className="flex flex-col gap-3 lg:sticky lg:top-4 lg:self-start">
        <div className="rounded-xl border bg-surface p-4">
          <p className="mb-3 flex items-center gap-2.5 text-[16px] font-semibold">
            <Pencil className="size-[18px] text-fg-2" strokeWidth={1.7} /> Escribir nota
          </p>
          <textarea
            data-field="noteBody"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            onKeyDown={(e) => (e.key === "Enter" && (e.ctrlKey || e.metaKey) ? save() : null)}
            rows={5}
            placeholder="Escribe una nota interna sobre el trabajo…"
            className="w-full resize-y rounded-lg border bg-bg/60 px-3.5 py-2.5 text-[14.5px] outline-none placeholder:text-faint focus:border-muted"
          />
          {kind !== "apunte" && (
            <span className={cn("mt-2.5 inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[13px]", NOTE_KIND[kind].cls)}>
              {NOTE_KIND[kind].label}
              <button type="button" aria-label="Quitar tipo" onClick={() => setKind("apunte")} className="opacity-70 hover-fine:hover:opacity-100">
                <X className="size-3.5" />
              </button>
            </span>
          )}
          <div className="mt-3 flex items-center gap-2">
            <button type="button" disabled title="Adjuntar archivos se habilita cuando Drive esté conectado" className="grid size-10 place-items-center rounded-lg border text-muted disabled:opacity-50">
              <Paperclip className="size-[18px]" />
            </button>
            <div className="relative">
              <button
                type="button"
                aria-label="Tipo de nota"
                aria-expanded={kindOpen}
                onClick={() => setKindOpen((v) => !v)}
                className={cn("press grid size-10 place-items-center rounded-lg border text-muted hover-fine:hover:text-fg", kindOpen && "border-muted text-fg")}
              >
                <Tag className="size-[18px]" />
              </button>
              {kindOpen && (
                <div role="menu" className="pop-in absolute bottom-12 left-0 z-20 w-40 origin-bottom-left rounded-lg border bg-surface p-1 shadow-[0_16px_40px_rgba(0,0,0,0.5)]">
                  {(Object.keys(NOTE_KIND) as NoteKind[]).map((k) => (
                    <button
                      key={k}
                      type="button"
                      role="menuitem"
                      onClick={() => (setKind(k), setKindOpen(false))}
                      className="flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-[14px] hover-fine:hover:bg-line"
                    >
                      <span className={cn("rounded-md px-2 py-0.5 text-[12.5px]", NOTE_KIND[k].cls)}>{NOTE_KIND[k].label}</span>
                      {kind === k && <Check className="size-4 text-warning" />}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <button type="button" onClick={save} disabled={pending} className="press ml-auto inline-flex h-10 items-center rounded-lg bg-warning px-4 text-[14.5px] font-semibold text-bg disabled:opacity-50">
              {pending ? "Guardando…" : "Guardar nota"}
            </button>
          </div>
        </div>
        <p className="flex items-start gap-3 rounded-xl border bg-surface px-4 py-3.5 text-[14px] text-fg-2">
          <Info className="mt-0.5 size-5 shrink-0 text-warning" strokeWidth={1.7} />
          <span>
            Lo que pide el cliente va por <b className="font-semibold text-fg">Corrección</b>, no aquí.
          </span>
        </p>
      </aside>
    </div>
  );
}

/* ---------- Historial (RF-21) ---------- */

const FOLDER_LABEL: Record<string, string> = { recibido: "Recibido", avances: "Avances", entrega_final: "Entrega final" };

type HistCat = "registro" | "estado" | "pago" | "correccion" | "archivo" | "nota" | "edicion";
type HistFilter = "todo" | "estado" | "pago" | "correccion" | "archivo";

/** De qué tipo es cada evento del Historial, para su ícono, etiqueta y filtro (rediseño 28/11). */
function histCat(h: HistoryEntry): HistCat {
  const a = h.action;
  if (a === "crear" || a === "continuar") return "registro";
  if (["pago", "devolucion", "anular_pago", "precio"].includes(a) || h.entity === "pago") return "pago";
  if (a === "correccion" || a === "corregir") return "correccion";
  if (a === "carpeta" || h.entity === "archivo") return "archivo";
  if (a === "nota") return "nota";
  if (a === "editar" || a === "urgencia") return "edicion";
  return "estado";
}

const HIST_LOOK: Record<HistCat, { label: string; icon: ReactNode; tile: string; tag: string }> = {
  registro: { label: "Registro", icon: <FileText />, tile: "bg-line text-fg-2", tag: "border-border-strong bg-line text-fg-2" },
  estado: { label: "Estado", icon: <Check />, tile: "bg-info/20 text-info", tag: "border-info-line bg-info/15 text-info" },
  pago: { label: "Pago", icon: <Wallet />, tile: "bg-success/20 text-success", tag: "border-success-line bg-success/15 text-success" },
  correccion: { label: "Corrección", icon: <RefreshCw />, tile: "bg-danger/20 text-danger", tag: "border-danger-line bg-danger/15 text-danger" },
  archivo: { label: "Archivo", icon: <Paperclip />, tile: "bg-[#8b5cf6]/20 text-[#b49cff]", tag: "border-[#8b5cf6]/45 bg-[#8b5cf6]/15 text-[#b49cff]" },
  nota: { label: "Nota interna", icon: <MessageSquare />, tile: "bg-warning/20 text-warning", tag: "border-warning-line bg-warning/15 text-warning" },
  edicion: { label: "Edición", icon: <Pencil />, tile: "bg-line text-fg-2", tag: "border-border-strong bg-line text-fg-2" },
};

const HIST_FILTERS: { k: HistFilter; label: string }[] = [
  { k: "todo", label: "Todo" },
  { k: "estado", label: "Estado" },
  { k: "pago", label: "Pagos" },
  { k: "correccion", label: "Correcciones" },
  { k: "archivo", label: "Archivos" },
];

const passes = (h: HistoryEntry, f: HistFilter) => f === "todo" || histCat(h) === f;

/** «registró el adelanto · Yape» → frase principal y detalle debajo. */
function splitSummary(s: string) {
  const i = s.search(/: | · /);
  if (i < 0) return { main: s, detail: null };
  return { main: s.slice(0, i), detail: s.slice(i + (s[i] === ":" ? 2 : 3)) };
}

/** Una línea de detalle para cada evento, como en la referencia: si el registro no la trae, se arma con lo que se sabe. */
function autoDetail(h: HistoryEntry, ctx: { code: string; title: string; notes?: JobJSON["notes"] }) {
  const s = h.summary ?? "";
  const who = h.userName ?? "el sistema";
  if (h.action === "nota") {
    const t = new Date(h.createdAt).getTime();
    const n = ctx.notes?.find((x) => Math.abs(new Date(x.createdAt).getTime() - t) < 5000);
    return n ? `“${n.body.length > 120 ? `${n.body.slice(0, 120)}…` : n.body}”` : null;
  }
  if (h.action === "crear") return `Se creó el pedido ${ctx.code} con el título “${ctx.title}”.`;
  if (s.startsWith("registró el adelanto") || h.action === "pago") return `Pago registrado por ${who}.`;
  if (s.startsWith("confirmó")) return "El trabajo quedó listo para producción.";
  if (s.startsWith("tomó")) return "Pasó a En proceso.";
  if (s.startsWith("lo marcó terminado") || s.startsWith("terminó la corrección")) return "Listo para enviar al cliente.";
  if (s.startsWith("lo envió")) return "Esperando respuesta del cliente.";
  if (s.startsWith("lo finalizó")) return "El cliente quedó conforme con la entrega.";
  if (s.startsWith("soltó")) return "Volvió a Por tomar.";
  if (h.action === "editar") return "Se actualizaron los datos del trabajo.";
  return null;
}

function Timeline({ history, filtered, ctx }: { history: HistoryEntry[]; filtered?: boolean; ctx: { code: string; title: string; notes?: JobJSON["notes"] } }) {
  if (history.length === 0) return <p className="rounded-lg border border-dashed px-4 py-6 text-center text-[13px] text-faint">{filtered ? "Nada para mostrar con este filtro." : "Sin cambios registrados."}</p>;
  // Del más antiguo al más nuevo, como se lee una historia.
  const list = [...history].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return (
    <ol className="relative flex flex-col gap-2 pl-7">
      <span aria-hidden className="absolute top-4 bottom-4 left-[9px] w-px bg-border-strong" />
      {list.map((h) => {
        const cat = histCat(h);
        const look = HIST_LOOK[cat];
        const split = splitSummary(h.summary ?? h.action);
        const main = split.main;
        const detail = h.action === "crear" ? `${autoDetail(h, ctx)}${split.detail ? ` Total ${split.detail}.` : ""}` : (split.detail ?? autoDetail(h, ctx));
        return (
          <li key={h.id} className="relative">
            <span aria-hidden className="absolute top-1/2 -left-[23px] size-2.5 -translate-y-1/2 rounded-full border-2 border-fg-2 bg-bg" />
            <div className="flex items-start gap-3.5 rounded-xl border bg-surface px-3.5 py-3">
              <span className={cn("grid size-9 shrink-0 place-items-center rounded-full [&>svg]:size-[18px]", look.tile)}>{look.icon}</span>
              <span className="w-[92px] shrink-0 pt-0.5 font-mono text-[12.5px] text-muted tabular-nums">
                {dayMonthNum(h.createdAt)} {timeLima(h.createdAt)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14.5px] font-medium">
                  {h.userName ? `${h.userName} ` : ""}
                  {main}.
                </span>
                {detail && <span className="mt-0.5 block text-[13px] break-words text-muted">{detail}</span>}
              </span>
              <span className={cn("shrink-0 rounded-full border px-2.5 py-0.5 text-[12.5px] font-medium", look.tag)}>{look.label}</span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** Bloque plegable de un pedido vinculado: «Pedido anterior · PL26-022» o «Siguió en · PL26-030» (Mark, 28/11). */
function LinkedFold({ l, count, unit, children }: { l: LinkedBlock; count: number; unit: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="overflow-hidden rounded-xl border bg-surface">
      <div className="flex items-center gap-3 px-4 py-3">
        <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
          <ChevronDown className={cn("size-4 shrink-0 text-muted transition-transform duration-200", !open && "-rotate-90")} />
          <span className="min-w-0">
            <span className="block text-[12.5px] text-muted">{l.relation === "anterior" ? "Pedido anterior" : "Siguió en"}</span>
            <span className="flex items-baseline gap-2">
              <span className="font-mono text-[13px] text-fg-2">{l.code}</span>
              <span className="truncate text-[14.5px] font-medium">{l.title}</span>
            </span>
          </span>
        </button>
        <span className="text-[13px] text-muted tabular-nums">
          {count} {unit}
        </span>
        <Link href={`/trabajos/${l.code}`} className="press rounded-md px-2 py-1 text-[13px] text-muted hover-fine:hover:text-fg">
          Ver ficha →
        </Link>
      </div>
      {open && <div className="enter border-t border-line bg-bg/30 p-3">{children}</div>}
    </section>
  );
}

/** Historial (RF-21), rediseño de Mark del 28/11: filtros, resumen arriba y línea de tiempo; los pedidos vinculados van en bloques. */
function HistoryTab({ history, job, linked }: { history: HistoryEntry[]; job: JobJSON; linked: LinkedBlock[] }) {
  const [f, setF] = useState<HistFilter>("todo");
  const all = [...history, ...linked.flatMap((l) => l.history)];
  const newest = [...history].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const created = history.find((h) => h.action === "crear");
  const [now] = useState(() => Date.now());
  const recent = history.filter((h) => now - new Date(h.createdAt).getTime() < 86_400_000);
  const recentCats = [...new Set(recent.map((h) => HIST_LOOK[histCat(h)].label))];
  const own = history.filter((h) => passes(h, f));
  return (
    <div className="enter flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="flex items-center gap-3 text-[22px] font-semibold tracking-[-0.01em]">
          Historial del trabajo
          <span className="rounded-md bg-line px-2 py-0.5 text-[14px] font-medium text-fg-2 tabular-nums">{all.length}</span>
        </h3>
        <div role="tablist" aria-label="Filtrar historial" className="flex flex-wrap gap-1.5">
          {HIST_FILTERS.map((x) => (
            <button
              key={x.k}
              type="button"
              role="tab"
              aria-selected={f === x.k}
              onClick={() => setF(x.k)}
              className={cn("press h-9 rounded-lg border px-3.5 text-[14px] transition-colors", f === x.k ? "border-transparent bg-fg text-bg" : "bg-surface text-fg-2 hover-fine:hover:border-border-strong")}
            >
              {x.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-px overflow-hidden rounded-xl border bg-line sm:grid-cols-3">
        <div className="flex items-start gap-3 bg-surface px-4 py-3.5">
          <CalendarDays className="mt-0.5 size-5 shrink-0 text-muted" strokeWidth={1.6} />
          <span className="min-w-0">
            <span className="block text-[13px] text-muted">Último cambio</span>
            <span className="mt-0.5 block text-[16px] font-semibold tabular-nums">{newest ? `${dayMonthNum(newest.createdAt)} ${timeLima(newest.createdAt)}` : "—"}</span>
            {newest && <span className="mt-0.5 block truncate text-[13px] text-muted">{HIST_LOOK[histCat(newest)].label}</span>}
          </span>
        </div>
        <div className="flex items-start gap-3 bg-surface px-4 py-3.5">
          <UserRound className="mt-0.5 size-5 shrink-0 text-muted" strokeWidth={1.6} />
          <span className="min-w-0">
            <span className="block text-[13px] text-muted">Registrado por</span>
            <span className="mt-0.5 block truncate text-[16px] font-semibold">{created?.userName ?? job.createdBy?.name ?? "—"}</span>
            <span className="mt-0.5 block text-[13px] text-muted">{dayMonth(job.createdAt)}</span>
          </span>
        </div>
        <div className="flex items-start gap-3 bg-surface px-4 py-3.5">
          <History className="mt-0.5 size-5 shrink-0 text-muted" strokeWidth={1.6} />
          <span className="min-w-0">
            <span className="block text-[13px] text-muted">Actividad reciente</span>
            <span className="mt-0.5 block text-[16px] font-semibold">
              {recent.length} {recent.length === 1 ? "evento" : "eventos"} en las últimas 24 h
            </span>
            {recentCats.length > 0 && <span className="mt-0.5 block truncate text-[13px] text-muted">{recentCats.join(" · ")}</span>}
          </span>
        </div>
      </div>

      {linked.length > 0 && (
        <p className="-mb-1 px-1 text-[13px] text-muted">
          Este pedido · <span className="font-mono text-fg-2">{job.code}</span>
        </p>
      )}
      <Timeline history={own} filtered={f !== "todo"} ctx={{ code: job.code, title: job.title, notes: job.notes }} />
      {linked.map((l) => {
        const list = l.history.filter((h) => passes(h, f));
        return (
          <LinkedFold key={l.id} l={l} count={list.length} unit={list.length === 1 ? "evento" : "eventos"}>
            <Timeline history={list} filtered={f !== "todo"} ctx={{ code: l.code, title: l.title }} />
          </LinkedFold>
        );
      })}
    </div>
  );
}
