"use client";
import { Segmented } from "@/components/ui/segmented";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ArrowLeft, CalendarDays, Check, Clock3, Coins, Layers, MessageCircle, MessageSquare, NotebookText, Pencil, Plus, Search, Trash2, UserRound, X } from "lucide-react";
import { toast } from "sonner";
import { useCancelConfirm } from "@/lib/use-cancel-confirm";
import { deleteClient, deleteObservation } from "@/actions/clients";
import type { JobRow } from "@/lib/queries/jobs";
import { formatPhone, initials, normalizeText, STATUS_LABEL, statusTone } from "@/lib/domain";
import { dayMonth, dueLabel, timeAgo } from "@/lib/dates";
import { cn, formatMoney } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dot } from "@/components/ui/badge";
import { useJobDialogs } from "@/components/jobs/job-dialogs";
import { ClientFormDialog, ObservationDialog, PreferencesDialog, type ObsEdit } from "@/components/clients/client-dialogs";
import { HoldButton } from "@/components/ui/hold-button";
import { DialogContent, DialogRoot } from "@/components/ui/dialog";

export type ClientDetailData = {
  id: string;
  name: string;
  whatsapp: string;
  university: string | null;
  career: string | null;
  cycle: number | null;
  source: string | null;
  createdAt: string;
  software: string | null;
  usualFormat: string | null;
  requestedFiles: string | null;
  otherPrefs: string | null;
  observations: { id: string; body: string; kind: string | null; alert: boolean; createdAt: string; author: string | null; /** Puede editarla o borrarla (admin, o quien la escribió). */ mine: boolean }[];
};


export function ClientDetail({ c, jobs, isAdmin, usualPerson }: { c: ClientDetailData; jobs: JobRow[]; isAdmin: boolean; usualPerson: string | null }) {
  const router = useRouter();
  const { openNewJob } = useJobDialogs();
  const [dialog, setDialog] = useState<null | "edit" | "prefs" | "obs" | "delete">(null);
  const [reason, setReason] = useState("");
  const [, start] = useTransition();
  const [obsEdit, setObsEdit] = useState<ObsEdit | null>(null);
  const [obsDel, setObsDel] = useState<string | null>(null);
  const [historyFilter, setHistoryFilter] = useState("todos");
  const [historyQuery, setHistoryQuery] = useState("");
  const historyId = useId();
  const reduceMotion = useReducedMotion();
  useCancelConfirm(obsDel, () => setObsDel(null));
  const removeObs = (id: string) =>
    start(async () => {
      setObsDel(null);
      const r = await deleteObservation(id);
      if (!r.ok) return void toast.error(r.error);
      toast.success("Observación borrada.");
      router.refresh();
    });
  const open = jobs.filter((j) => !["finalizado", "cancelado", "cotizacion"].includes(j.status));
  const pendingJobs = jobs.filter((j) => j.status !== "cancelado" && j.status !== "cotizacion" && j.pending > 0);
  const pending = pendingJobs.reduce((a, j) => a + j.pending, 0);
  const paid = jobs.reduce((a, j) => a + j.paid, 0);
  const last = [...jobs].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const since = new Intl.DateTimeFormat("es-PE", { month: "short", year: "numeric", timeZone: "America/Lima" }).format(new Date(c.createdAt)).replace(".", "").toLowerCase();
  const subtitle = [c.university, c.career, c.cycle ? `${c.cycle}.º ciclo` : null].filter(Boolean).join(" · ");
  const debt = pendingJobs.reduce((a, j) => a + j.pending, 0);
  const historyFilters = [
    { key: "todos", label: "Todos", count: jobs.length },
    { key: "curso", label: "En curso", count: open.length },
    { key: "pendiente", label: "Por cobrar", count: pendingJobs.length },
    { key: "cotizacion", label: "Cotizaciones", count: jobs.filter((j) => j.status === "cotizacion").length },
  ];
  const historyJobs = [...jobs].filter((job) => {
    const term = normalizeText(historyQuery);
    if (term && !normalizeText(`${job.code} ${job.title} ${job.course ?? ""}`).includes(term)) return false;
    if (historyFilter === "curso") return open.some((item) => item.id === job.id);
    if (historyFilter === "pendiente") return pendingJobs.some((item) => item.id === job.id);
    if (historyFilter === "cotizacion") return job.status === "cotizacion";
    return true;
  }).sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const newJob = () =>
    openNewJob({ client: { id: c.id, name: c.name, whatsapp: c.whatsapp, university: c.university, career: c.career, cycle: c.cycle, jobs: jobs.length, debt } });

  return (
    <article key={c.id} className="clients-detail enter flex min-w-0 flex-1 flex-col gap-5 pb-24 md:pb-5">
      <Link href="/clientes" className="inline-flex items-center gap-2 text-[15px] text-muted hover-fine:hover:text-fg">
        <ArrowLeft className="size-4" /> Clientes
      </Link>
      <header className="client-card client-profile flex flex-wrap items-start justify-between gap-5 border bg-surface p-5 sm:p-6">
        <div className="flex items-center gap-5">
          <span className="client-avatar grid size-[64px] shrink-0 place-items-center rounded-2xl text-[22px] font-semibold">{initials(c.name)}</span>
          <div className="min-w-0">
            <h2 className="text-[30px] leading-tight font-semibold tracking-[-0.025em]">{c.name}</h2>
            <p className="mt-1 text-[16px] text-muted">{subtitle ? subtitle.replaceAll(" · ", " • ") : "Sin universidad"}</p>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px]">
              <a href={`https://wa.me/51${c.whatsapp}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 font-mono font-medium text-fg hover-fine:hover:underline">
                <MessageCircle className="size-[18px]" /> {formatPhone(c.whatsapp)}
              </a>
              <span className="text-faint">•</span>
              <span className="text-muted">desde {since}</span>
              {c.source && (
                <>
                  <span className="text-faint">•</span>
                  <span className="text-muted">{c.source.toLowerCase()}</span>
                </>
              )}
            </p>
          </div>
        </div>
        <div className="flex gap-2.5">
          {isAdmin && (
            <Button variant="danger" size="icon" className="size-11" aria-label="Eliminar cliente" title="Eliminar cliente" onClick={() => setDialog("delete")}>
              <Trash2 />
            </Button>
          )}
          <Button className="h-11 px-4 text-[15px]" onClick={() => setDialog("edit")}>
            <Pencil /> Editar
          </Button>
          <Button variant="primary" className="h-11 px-4 text-[15px]" onClick={newJob}>
            <Plus /> Nuevo trabajo
          </Button>
        </div>
      </header>

      <div className="client-kpis grid grid-cols-2 gap-3.5 xl:grid-cols-4">
        <Stat icon={<Layers />} tile="bg-info/15 text-info" label="Trabajos" value={jobs.length} sub={`${open.length} en curso`} />
        {isAdmin ? (
          <Stat icon={<Coins />} tile="bg-success-soft text-success" label="Total pagado" value={formatMoney(paid)} tone="text-success" sub={`desde ${since}`} />
        ) : (
          <Stat icon={<Check />} tile="bg-success-soft text-success" label="Trabajos entregados" value={jobs.filter((job) => job.status === "finalizado").length} tone="text-success" sub={`desde ${since}`} />
        )}
        <Stat icon={<Clock3 />} tile="bg-warning/15 text-warning" label="Pendiente" value={formatMoney(pending)} tone={pending > 0 ? "text-warning" : undefined} sub={pendingJobs.length ? `de ${pendingJobs.map((j) => j.code).join(", ")}` : "al día"} />
        <Stat icon={<CalendarDays />} tile="bg-line text-fg-2" label="Último pedido" value={last ? dayMonth(last.createdAt) : "—"} sub={last ? timeAgo(last.createdAt) : ""} />
      </div>

      <div className="client-info-grid grid items-start gap-4 lg:grid-cols-2">
        <section className="client-card client-info-card flex flex-col overflow-hidden border bg-surface">
          <div className="flex items-center justify-between border-b border-line px-5 py-3">
            <h3 className="flex items-center gap-3 text-[17px] font-semibold">
              <UserRound className="size-5 text-fg-2" strokeWidth={1.7} /> Preferencias
            </h3>
            <SmallBtn onClick={() => setDialog("prefs")}>
              <Pencil className="size-3.5" /> Editar
            </SmallBtn>
          </div>
          <div className="scroll-thin flex min-h-0 flex-col gap-3 overflow-y-auto px-5 py-3.5">
            <Pref k="Software" v={c.software} />
            <Pref k="Formato" v={c.usualFormat} />
            {c.requestedFiles && <Pref k="Archivos" v={c.requestedFiles} />}
            {c.otherPrefs && <Pref k="Otras" v={c.otherPrefs} />}
            {isAdmin && <Pref k="Responsable habitual" v={usualPerson} />}
            <p className="text-[12.5px] text-faint">Se llenan solas en cada trabajo nuevo de {c.name.split(" ")[0]}.</p>
          </div>
        </section>
        <section className="client-card client-info-card flex flex-col overflow-hidden border bg-surface">
          <div className="flex items-center justify-between border-b border-line px-5 py-3">
            <h3 className="flex items-center gap-3 text-[17px] font-semibold">
              <MessageSquare className="size-5 text-fg-2" strokeWidth={1.7} /> Observaciones
              <span className="rounded-md bg-line px-2 py-0.5 text-[13px] font-medium text-fg-2 tabular-nums">{c.observations.length}</span>
            </h3>
            <SmallBtn onClick={() => setDialog("obs")}>
              <Plus className="size-3.5" /> Agregar
            </SmallBtn>
          </div>
          {/* RF-45: caja de alto fijo con scroll. */}
          <div className="relative min-h-0 flex-1 px-4 pt-3">
            <ul className="scroll-thin flex h-full flex-col gap-2 overflow-y-auto pr-1.5 pb-4">
              {c.observations.length === 0 && <li className="py-3 text-center text-[13px] text-faint">Sin observaciones.</li>}
              {c.observations.map((o) => (
                <li key={o.id} className="client-observation grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-xl border border-line bg-bg/50 px-3.5 py-2.5">
                  <NotebookText className="size-[18px] text-muted" strokeWidth={1.7} />
                  <span className="text-[14px] leading-snug">
                    {o.body}
                    {o.alert && <span className="ml-2 rounded-md bg-warning/15 px-1.5 py-0.5 text-[12px] text-warning">avisa</span>}
                  </span>
                  <span className="text-right font-mono text-[11.5px] whitespace-nowrap text-faint">
                    {isAdmin && o.author && (
                      <>
                        {o.author}
                        <br />
                      </>
                    )}
                    {dayMonth(o.createdAt)}
                    {o.mine && (
                      <span className="mt-1 flex justify-end gap-1">
                        <button type="button" aria-label="Editar observación" title="Editar" onClick={() => (setObsEdit({ id: o.id, body: o.body, kind: o.kind, alert: o.alert }), setDialog("obs"))} className="press grid size-7 place-items-center rounded-md text-muted hover-fine:hover:bg-line hover-fine:hover:text-fg">
                          <Pencil className="size-3.5" />
                        </button>
                        {obsDel === o.id ? (
                          <button type="button" data-confirm onClick={() => removeObs(o.id)} className="press h-7 rounded-md bg-danger/15 px-2 font-sans text-[12px] font-medium text-danger">
                            ¿Borrar?
                          </button>
                        ) : (
                          <button type="button" aria-label="Borrar observación" title="Borrar" onClick={() => setObsDel(o.id)} className="press grid size-7 place-items-center rounded-md text-muted hover-fine:hover:bg-danger/10 hover-fine:hover:text-danger">
                            <Trash2 className="size-3.5" />
                          </button>
                        )}
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
            <span aria-hidden className="pointer-events-none absolute right-2.5 bottom-0 left-0 h-[22px] bg-gradient-to-b from-transparent to-surface" />
          </div>
        </section>
      </div>

      <section className="client-card client-history overflow-hidden border bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3.5">
          <h3 className="flex items-center gap-3 text-[17px] font-semibold">
            <Layers className="size-5 text-fg-2" strokeWidth={1.7} /> Trabajos y pagos
          </h3>
          <span className="text-[13.5px] text-muted">
            {jobs.length} trabajos · {pendingJobs.length} con pendiente
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
          <Segmented label="Filtrar trabajos del cliente" value={historyFilter} onChange={setHistoryFilter}
            options={historyFilters.map((filter) => ({
              value: filter.key,
              id: `${historyId}-${filter.key}`,
              controls: `${historyId}-content`,
              label: <>{filter.label}<span className={filter.key === "pendiente" && filter.count ? "text-warning tabular-nums" : "tabular-nums"}>{filter.count}</span></>,
            }))} />
          <label className="client-search flex h-10 min-w-[200px] flex-1 items-center gap-2 rounded-xl border bg-bg/60 px-3 text-muted sm:max-w-72">
            <Search className="size-4 shrink-0" /><input value={historyQuery} onChange={(event) => setHistoryQuery(event.target.value)} placeholder="Código, trabajo o curso" aria-label="Buscar trabajos de este cliente" className="min-w-0 flex-1 bg-transparent text-sm text-fg outline-none" />
            {historyQuery && <button type="button" aria-label="Limpiar búsqueda de trabajos" onClick={() => setHistoryQuery("")}><X className="size-3.5" /></button>}
          </label>
        </div>
        <motion.div key={`${c.id}-${historyFilter}`} id={`${historyId}-content`} role="region" aria-labelledby={`${historyId}-${historyFilter}`} initial={reduceMotion ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reduceMotion ? 0 : 0.3 }} className="client-table-scroll overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-sm">
            <thead>
              <tr className="text-left font-mono text-[12px] text-muted">
                <th className="px-5 py-3 font-normal">Código</th>
                <th className="px-4 py-3 font-normal">Trabajo</th>
                <th className="px-4 py-3 font-normal">Entrega</th>
                <th className="px-4 py-3 font-normal">Estado</th>
                <th className="px-4 py-3 text-right font-normal">Precio</th>
                <th className="px-5 py-3 text-right font-normal">Pendiente</th>
              </tr>
            </thead>
            <tbody>
              {historyJobs.length === 0 && (
                <tr className="border-t border-line">
                  <td colSpan={6} className="px-4 py-5 text-center text-[13px] text-faint">
                    {jobs.length === 0 ? "Todavía no tiene trabajos." : "No hay trabajos que coincidan con estos filtros."}
                  </td>
                </tr>
              )}
              {historyJobs
                .map((j) => {
                  const tone = statusTone(j.status, j.late, !j.responsibleId && !j.externoId);
                  return (
                    <tr key={j.id} className="client-job-row cursor-pointer border-t border-line" onClick={() => router.push(`/trabajos/${j.code}`)}>
                      <td className="px-5 py-3 font-mono text-[13px] whitespace-nowrap text-muted">
                        <Link href={`/trabajos/${j.code}`}>{j.code}</Link>
                      </td>
                      <td className="min-w-44 max-w-72 px-4 py-3 text-[14.5px] font-medium"><Link href={`/trabajos/${j.code}`} className="block line-clamp-2">{j.title}</Link></td>
                      <td className={cn("px-4 py-3 font-mono text-[13px]", dueLabel(j.dueAt) === "Hoy" && !["finalizado", "cancelado"].includes(j.status) ? "text-warning" : "text-muted")}>{dueLabel(j.dueAt)}</td>
                      <td className="px-4 py-3">
                        <span className="inline-flex h-7 items-center gap-2 rounded-full border bg-bg/40 px-2.5 text-[13px] whitespace-nowrap">
                          <Dot tone={tone} className="size-2" />
                          {STATUS_LABEL[j.status]}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-[14px]">{formatMoney(j.total)}</td>
                      <td className={cn("px-5 py-3 text-right font-mono text-[14px]", j.status === "cancelado" || j.status === "cotizacion" ? "text-faint" : j.pending > 0 ? "text-warning" : "text-success")}>
                        {j.status === "cancelado" || j.status === "cotizacion" ? "—" : j.pending > 0 ? formatMoney(j.pending) : "Pagado"}
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </motion.div>
      </section>

      <ClientFormDialog open={dialog === "edit"} onOpenChange={(v) => setDialog(v ? "edit" : null)} client={c} />
      <PreferencesDialog
        open={dialog === "prefs"}
        onOpenChange={(v) => setDialog(v ? "prefs" : null)}
        isAdmin={isAdmin}
        prefs={{ id: c.id, name: c.name, subtitle: `${c.name}${subtitle ? ` · ${subtitle}` : ""}`, software: c.software, usualFormat: c.usualFormat, requestedFiles: c.requestedFiles, otherPrefs: c.otherPrefs, usualPerson }}
      />
      <ObservationDialog
        open={dialog === "obs"}
        onOpenChange={(v) => {
          setDialog(v ? "obs" : null);
          if (!v) setObsEdit(null);
        }}
        clientId={c.id}
        editing={obsEdit}
        title={`${c.name} · ${c.observations.length} observaciones`}
      />
      <DialogRoot open={dialog === "delete"} onOpenChange={(v) => setDialog(v ? "delete" : null)}>
        {dialog === "delete" && (
          <DialogContent
            className="payment-skin client-modal"
            title={`Eliminar a ${c.name}`}
            description="No se borra de verdad: se oculta y el admin lo puede restaurar desde Eliminados. Sus trabajos siguen igual."
            footer={
              <>
                <Button size="md" onClick={() => setDialog(null)}>
                  Volver
                </Button>
                <HoldButton
                  onConfirm={() =>
                    start(async () => {
                      const r = await deleteClient(c.id, reason);
                      if (!r.ok) return void toast.error(r.error);
                      toast.success("Cliente eliminado. Está en Eliminados.");
                      router.push("/clientes");
                      router.refresh();
                    })
                  }
                >
                  Mantén 2 s para eliminar
                </HoldButton>
              </>
            }
          >
            <p className="text-sm text-muted">Tiene {jobs.length} trabajos registrados.</p>
            <label className="mt-3 block">
              <span className="mb-1.5 block text-[13px] text-muted">Motivo <span className="font-mono text-[11px] text-faint">· opcional</span></span>
              <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ej.: duplicado de otro cliente" className="h-10 w-full rounded-md border bg-bg px-3 text-sm outline-none placeholder:text-faint focus:border-muted" />
            </label>
          </DialogContent>
        )}
      </DialogRoot>
    </article>
  );
}

function Stat({ icon, tile, label, value, sub, tone }: { icon: React.ReactNode; tile: string; label: string; value: React.ReactNode; sub?: string; tone?: string }) {
  return (
    <div className="client-kpi flex min-w-0 items-center gap-3 rounded-2xl border bg-surface px-4 py-4">
      <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl [&>svg]:size-5", tile)}>{icon}</span>
      <span className="min-w-0">
        <span className={cn("block truncate text-[24px] font-semibold tabular-nums", tone)}>{value}</span>
        <span className="block text-[14.5px] text-fg-2">{label}</span>
        {sub && <span className="block truncate font-mono text-[12.5px] text-muted">{sub}</span>}
      </span>
    </div>
  );
}

function SmallBtn({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="press inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[13px] text-fg-2 hover-fine:hover:text-fg">
      {children}
    </button>
  );
}

function Pref({ k, v }: { k: string; v: string | null }) {
  return (
    <div className="client-pref flex justify-between gap-3 text-[14.5px]">
      <span className="text-muted">{k}</span>
      <span className={cn("text-right", !v && "text-faint")}>{v || "Sin indicar"}</span>
    </div>
  );
}
