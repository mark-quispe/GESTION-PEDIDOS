"use client";

import "../jobs/payment-skin.css";
import "./clients-skin.css";

import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import * as D from "@radix-ui/react-dialog";
import { Bell, Check, CreditCard, FileText, Handshake, Layers, MessageSquareText, MoreHorizontal, Pencil, Settings2, Truck, X } from "lucide-react";
import { toast } from "sonner";
import { flashField } from "@/lib/flash-field";
import { addObservation, editObservation, saveClient, savePreferences } from "@/actions/clients";
import { cn } from "@/lib/utils";
import { DialogContent, DialogRoot } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { Stepper } from "@/components/ui/stepper";

type ClientData = { id: string; name: string; whatsapp: string; university: string | null; career: string | null; cycle: number | null; source: string | null };

const SOURCES = ["Recomendación", "Instagram", "Facebook", "TikTok", "WhatsApp", "Otro"];

/** RF-05: registrar o editar al cliente. Si el WhatsApp ya existe, se abre ese cliente (RF-36). */
export function ClientFormDialog({ open, onOpenChange, client }: { open: boolean; onOpenChange: (v: boolean) => void; client?: ClientData }) {
  return <DialogRoot open={open} onOpenChange={onOpenChange}>{open && <ClientForm client={client} close={() => onOpenChange(false)} />}</DialogRoot>;
}

function ClientForm({ client, close }: { client?: ClientData; close: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [v, setV] = useState({
    name: client?.name ?? "",
    whatsapp: client?.whatsapp ?? "",
    university: client?.university ?? "",
    career: client?.career ?? "",
    cycle: client?.cycle ?? null,
    source: client?.source ?? "",
  });
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const save = () =>
    start(async () => {
      const r = await saveClient({ ...v, id: client?.id, university: v.university || undefined, career: v.career || undefined, source: v.source || undefined });
      if (!r.ok) {
        setErrors(Object.fromEntries(Object.entries(r.fieldErrors ?? {}).map(([k, e]) => [k, e?.[0]])));
        return void toast.error(r.error);
      }
      if (r.data?.existing) toast.message("Ese WhatsApp ya estaba registrado: te llevo a ese cliente.");
      else toast.success(client ? "Datos guardados." : "Cliente registrado.");
      close();
      router.push(`/clientes/${r.data!.id}`);
      router.refresh();
    });
  return (
    <DialogContent
      className="payment-skin client-modal"
      title={client ? "Editar cliente" : "Nuevo cliente"}
      description="Se empieza por su celular: si ya existe, no se crea otro."
      footer={
        <>
          <Button size="md" onClick={close}>
            Cancelar
          </Button>
          <Button size="md" variant="primary" onClick={save} disabled={pending}>
            {client ? "Guardar" : "Registrar"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3.5">
        <Field label="Celular (WhatsApp)" error={errors.whatsapp}>
          <div className="flex h-10 items-center rounded-md border bg-surface focus-within:border-muted">
            <span className="pl-3 font-mono text-[13px] text-faint">+51</span>
            <input autoFocus inputMode="tel" aria-label="Celular" value={v.whatsapp} onChange={(e) => setV({ ...v, whatsapp: e.target.value })} placeholder="987 654 321" className="min-w-0 flex-1 bg-transparent px-2 font-mono text-sm outline-none" />
          </div>
        </Field>
        <Field label="Nombre" error={errors.name}>
          <Input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} placeholder="Nombre y apellido" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Universidad" optional>
            <Input value={v.university} onChange={(e) => setV({ ...v, university: e.target.value })} placeholder="UNI" />
          </Field>
          <Field label="Carrera" optional>
            <Input value={v.career} onChange={(e) => setV({ ...v, career: e.target.value })} placeholder="Arquitectura" />
          </Field>
        </div>
        <div className="grid grid-cols-[120px_1fr] gap-3">
          <Field label="Ciclo" optional>
            <Stepper label="Ciclo" value={v.cycle ?? 0} min={0} max={10} onChange={(n) => setV({ ...v, cycle: n || null })} />
          </Field>
          <Field label="Cómo llegó" optional>
            <select value={v.source} onChange={(e) => setV({ ...v, source: e.target.value })} aria-label="Cómo llegó" className="h-10 rounded-md border bg-surface px-3 text-sm">
              <option value="">—</option>
              {SOURCES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </Field>
        </div>
      </div>
    </DialogContent>
  );
}

/* ---------- Preferencias (RF-38) ---------- */

type Prefs = { id: string; name: string; subtitle: string; software: string | null; usualFormat: string | null; requestedFiles: string | null; otherPrefs: string | null; usualPerson: string | null };

const SOFTWARE_HINTS = ["AutoCAD", "Revit", "SketchUp", "ArchiCAD", "Lumion", "3ds Max", "Photoshop"];
const FILES = ["PDF", "DWG", "RVT", "SKP", "Imagen"];

export function PreferencesDialog({ open, onOpenChange, prefs, isAdmin }: { open: boolean; onOpenChange: (v: boolean) => void; prefs: Prefs; isAdmin: boolean }) {
  return <DialogRoot open={open} onOpenChange={onOpenChange}>{open && <PrefsForm prefs={prefs} close={() => onOpenChange(false)} isAdmin={isAdmin} />}</DialogRoot>;
}

function PrefsForm({ prefs, close, isAdmin }: { prefs: Prefs; close: () => void; isAdmin: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [soft, setSoft] = useState<string[]>(prefs.software ? prefs.software.split(" · ").filter(Boolean) : []);
  const [adding, setAdding] = useState("");
  const [files, setFiles] = useState<string[]>(prefs.requestedFiles ? prefs.requestedFiles.split(", ").filter(Boolean) : []);
  const [fileOptions, setFileOptions] = useState(() => [...new Set([...FILES, ...files])]);
  const [addingFile, setAddingFile] = useState("");
  const resolveFiles = () => {
    const name = addingFile.trim().replace(/,+/g, " ").replace(/\s+/g, " ");
    if (!name) return files;
    const existing = fileOptions.find((option) => option.toLocaleLowerCase() === name.toLocaleLowerCase());
    return [...new Set([...files, existing ?? name])];
  };
  const addFile = () => {
    const next = resolveFiles();
    if (next.join(", ").length > 120) return void toast.error("Los tipos de archivo admiten hasta 120 caracteres en total.");
    setFileOptions((options) => [...new Set([...options, ...next])]);
    setFiles(next);
    setAddingFile("");
  };
  const [other, setOther] = useState(prefs.otherPrefs ?? "");
  const addSoft = (s: string) => {
    const t = s.trim();
    if (t && !soft.includes(t)) setSoft([...soft, t]);
    setAdding("");
  };
  const save = () =>
    start(async () => {
      const requestedFiles = resolveFiles().join(", ");
      if (requestedFiles.length > 120) return void toast.error("Los tipos de archivo admiten hasta 120 caracteres en total.");
      const software = [...soft];
      const draftSoftware = adding.trim();
      if (draftSoftware && !software.some((item) => item.toLocaleLowerCase() === draftSoftware.toLocaleLowerCase())) software.push(draftSoftware);
      const r = await savePreferences({ clientId: prefs.id, software: software.join(" · ") || undefined, usualFormat: prefs.usualFormat || undefined, requestedFiles: requestedFiles || undefined, otherPrefs: other || undefined });
      if (!r.ok) return void toast.error(r.error);
      toast.success("Preferencias guardadas.");
      close();
      router.refresh();
    });
  return (
    <DialogContent
      className="payment-skin client-modal client-prefs-modal"
      title={<span className="flex items-center gap-3"><span className="prefs-heading-icon"><Settings2 className="size-5" /></span>Editar preferencias</span>}
      eyebrow="CLIENTES / PREFERENCIAS"
      description={prefs.subtitle}
      footer={
        <>
          <Button size="md" onClick={close}>
            Cancelar
          </Button>
          <Button size="md" variant="primary" onClick={save} disabled={pending}>
            {pending ? "Guardando…" : "Guardar preferencias"}
          </Button>
        </>
      }
    >
      <div className="prefs-sections">
        <section className="prefs-section">
        <h3 className="prefs-section-title"><span>01</span>Herramientas</h3>
        <Field label="Software que usa">
          <div className="flex flex-wrap gap-1.5">
            {soft.map((s) => (
              <span key={s} className="prefs-software-chip inline-flex min-h-9 items-center gap-1.5 rounded-lg border bg-surface pr-1.5 pl-2.5 text-[13px]">
                {s}
                <button type="button" aria-label={`Quitar ${s}`} onClick={() => setSoft(soft.filter((x) => x !== s))} className="text-faint hover-fine:hover:text-fg">
                  <X className="size-3.5" />
                </button>
              </span>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input
              value={adding}
              onChange={(e) => setAdding(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addSoft(adding);
                }
              }}
              placeholder="Otro software: Blender, Rhino…"
              aria-label="Agregar software"
              maxLength={60}
              className="h-9 min-w-0 flex-1 rounded-lg border border-dashed bg-surface px-3 text-[13px] outline-none"
            />
            <Button type="button" onClick={() => addSoft(adding)} disabled={!adding.trim() || pending}>+ Agregar</Button>
          </div>
          <div className="prefs-suggestions">
            <span className="w-full text-[11px] text-faint">Agregar sugerencia</span>
            {SOFTWARE_HINTS.filter((h) => !soft.some((s) => s.startsWith(h))).map((h) => (
              <button key={h} type="button" onClick={() => addSoft(h)} className="prefs-suggestion">
                + {h}
              </button>
            ))}
          </div>
        </Field>
        </section>
        <section className="prefs-section">
        <h3 className="prefs-section-title"><span>02</span>Entrega</h3>
        <div className="flex flex-col gap-4">
        <Field label="Archivos que pide · varios">
          <div className="flex flex-wrap gap-1.5">
            {fileOptions.map((f) => {
              const on = files.includes(f);
              return (
                <button
                  key={f}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setFiles(on ? files.filter((x) => x !== f) : [...files, f])}
                  className={cn("press inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-[13px] transition-colors duration-150", on ? "border-fg bg-hover" : "text-muted")}
                >
                  <Check className={cn("size-3.5", !on && "opacity-0")} />
                  {f}
                </button>
              );
            })}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input
              value={addingFile}
              onChange={(event) => setAddingFile(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") { event.preventDefault(); addFile(); }
              }}
              aria-label="Nuevo tipo de archivo"
              placeholder="Otro tipo: DXF, STL…"
              maxLength={60}
              className="h-9 min-w-0 flex-1 rounded-lg border border-dashed bg-surface px-3 text-[13px] outline-none"
            />
            <Button type="button" onClick={addFile} disabled={!addingFile.trim() || pending}>+ Agregar</Button>
          </div>
          <p className="text-xs text-muted">Escribe cualquier tipo y pulsa Agregar o Enter. Se guarda solo para este cliente.</p>
        </Field>
        </div>
        </section>
        <section className="prefs-section">
        <h3 className="prefs-section-title"><span>03</span>Detalles adicionales</h3>
        <Field label="Otras preferencias" optional>
          <Textarea value={other} onChange={(e) => setOther(e.target.value)} placeholder="Le gustan las láminas con fondo blanco y letra Arial." className="min-h-16" />
        </Field>
        {isAdmin && <table className="prefs-context-table"><tbody><tr><th scope="row">Responsable habitual<span>Calculado automáticamente · Solo admin</span></th><td>{prefs.usualPerson ?? "Sin asignar"}</td></tr></tbody></table>}
        </section>
        <p className="prefs-footnote">Se aplican a cada trabajo nuevo de {prefs.name.split(" ")[0]}. Puedes ajustarlas para cada pedido.</p>
      </div>
    </DialogContent>
  );
}

/* ---------- Observación (RF-45) ---------- */

type Kind = "pagos" | "trato" | "entregas" | "archivos" | "otro";

export type ObsEdit = { id: string; body: string; kind: string | null; alert: boolean };

/** Agregar u (si llega `editing`) editar una observación, en la misma ventana flotante (Mark, 28/11). */
export function ObservationDialog({ open, onOpenChange, clientId, title, editing }: { open: boolean; onOpenChange: (v: boolean) => void; clientId: string; title: string; editing?: ObsEdit | null }) {
  return <DialogRoot open={open} onOpenChange={onOpenChange}>{open && <ObsForm clientId={clientId} title={title} editing={editing ?? null} close={() => onOpenChange(false)} />}</DialogRoot>;
}

/** RF-45, rediseño de Mark del 28/11: tipo con íconos en ámbar y el aviso como interruptor grande. */
function ObsForm({ clientId, title, editing, close }: { clientId: string; title: string; editing: ObsEdit | null; close: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [body, setBody] = useState(editing?.body ?? "");
  const [kind, setKind] = useState<Kind | null>((editing?.kind as Kind | null) ?? null);
  const [alert, setAlert] = useState(editing?.alert ?? false);
  const save = () => {
    if (body.trim().length < 3) return flashField("obsBody", "Escribe la observación");
    start(async () => {
      const r = editing ? await editObservation(editing.id, { body, kind, alertOnNewJob: alert }) : await addObservation({ clientId, body, kind, alertOnNewJob: alert });
      if (!r.ok) return void toast.error(r.error);
      toast.success(editing ? "Observación editada." : "Observación agregada.");
      close();
      router.refresh();
    });
  };
  const KINDS: { value: Kind; label: string; icon: ReactNode }[] = [
    { value: "pagos", label: "Pagos", icon: <CreditCard /> },
    { value: "trato", label: "Trato", icon: <Handshake /> },
    { value: "entregas", label: "Entregas", icon: <Truck /> },
    { value: "archivos", label: "Archivos", icon: <FileText /> },
    { value: "otro", label: "Otro", icon: <MoreHorizontal /> },
  ];
  return (
    <D.Portal>
      <D.Overlay className="overlay fixed inset-0 z-50 bg-scrim backdrop-blur-[3px]" />
      <D.Content
        className="payment-skin client-modal modal fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-24px)] w-[calc(100vw-24px)] max-w-[760px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border bg-side shadow-[0_30px_80px_rgba(0,0,0,0.5)] focus:outline-none [&_*]:leading-[normal]"
      >
        <header className="flex items-center justify-between gap-4 border-b border-line px-6 py-5">
          <div className="flex items-center gap-4">
            <span className="grid size-[52px] shrink-0 place-items-center rounded-xl border border-info-line bg-info-soft text-info">
              <MessageSquareText className="size-6" strokeWidth={1.7} />
            </span>
            <div>
              <D.Title className="text-[24px] font-semibold tracking-[-0.02em]">{editing ? "Editar observación" : "Agregar observación"}</D.Title>
              <D.Description className="mt-1 text-[15px] text-muted">{title}</D.Description>
            </div>
          </div>
          <D.Close aria-label="Cerrar" className="press grid size-10 place-items-center rounded-lg text-muted hover-fine:hover:text-fg">
            <X className="size-5" />
          </D.Close>
        </header>

        <div className="scroll-thin flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-6 py-5 [&>*]:shrink-0">
          <label className="block">
            <span className="mb-2.5 flex items-center gap-3 text-[16px] font-medium">
              <Pencil className="size-5 text-warning" strokeWidth={1.7} /> Observación
            </span>
            <textarea
              data-field="obsBody"
              autoFocus
              value={body}
              onChange={(e) => setBody(e.target.value)}
              maxLength={300}
              rows={3}
              placeholder="Paga en dos partes y siempre cumple con lo pendiente."
              className="w-full resize-y rounded-lg border bg-bg/60 px-4 py-3 text-[15px] outline-none placeholder:text-faint focus:border-muted"
            />
          </label>

          <div className="flex flex-wrap items-center gap-3">
            <span className="flex w-24 shrink-0 items-center gap-3 text-[16px] font-medium">
              <Layers className="size-5 text-warning" strokeWidth={1.7} /> Tipo
            </span>
            <div role="radiogroup" aria-label="Tipo" className="grid flex-1 grid-cols-2 gap-2 sm:grid-cols-5">
              {KINDS.map((k) => {
                const on = kind === k.value;
                return (
                  <button
                    key={k.value}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setKind(on ? null : k.value)}
                    className={cn(
                      "press inline-flex h-12 items-center justify-center gap-2 rounded-lg border text-[15px] transition-colors [&>svg]:size-[18px]",
                      on ? "border-info-line bg-info-soft font-medium text-info [&>svg]:text-info" : "bg-bg/40 text-fg-2 hover-fine:hover:border-border-strong",
                    )}
                  >
                    {k.icon}
                    {k.label}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={alert}
            onClick={() => setAlert((v) => !v)}
            className={cn("press flex items-center gap-4 rounded-xl border px-4 py-3.5 text-left transition-colors", alert ? "border-warning-line bg-warning/[0.08]" : "bg-bg/30 hover-fine:hover:border-border-strong")}
          >
            <Bell className={cn("size-6 shrink-0", alert ? "text-warning" : "text-muted")} strokeWidth={1.7} />
            <span className="min-w-0 flex-1">
              <span className="block text-[16px] font-medium">Avisar al crear un trabajo nuevo de este cliente</span>
              <span className="mt-1 block text-[14px] text-muted">Se guarda con tu nombre y la fecha. Quién la escribió solo lo ve el administrador.</span>
            </span>
            <span className={cn("relative h-7 w-12 shrink-0 rounded-full transition-colors duration-200", alert ? "bg-warning" : "bg-line")}>
              <span className={cn("absolute top-1 left-1 size-5 rounded-full bg-fg shadow transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)]", alert && "translate-x-5")} />
            </span>
          </button>
        </div>

        <footer className="flex justify-end gap-3 border-t border-line px-6 py-4">
          <button type="button" onClick={close} className="press h-12 rounded-lg border bg-surface px-6 text-[16px] font-medium">
            Cancelar
          </button>
          <button type="button" onClick={save} disabled={pending} className="press inline-flex h-12 items-center gap-2.5 rounded-lg bg-info px-6 text-[16px] font-semibold text-white disabled:opacity-50">
            <Check className="size-5" strokeWidth={2.4} /> {pending ? "Guardando…" : editing ? "Guardar cambios" : "Agregar"}
          </button>
        </footer>
      </D.Content>
    </D.Portal>
  );
}
