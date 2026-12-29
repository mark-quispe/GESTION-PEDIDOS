"use client";

import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowRight, Copy, ExternalLink, FileSpreadsheet, LockKeyhole } from "lucide-react";
import { useEntryStagger } from "@/lib/use-entry-stagger";
import { useHoverPriority } from "@/lib/use-hover-priority";
import type { DriveState } from "@/lib/drive";
import { DesignCard } from "./design-page";
import { DataConnections, type SheetStatus } from "./data-connections";
import { useContingency } from "@/components/layout/contingency-provider";
import { ContingencyStatus } from "./contingency-status";
import { BackupCalendar, type BackupData } from "./data-backup-calendar";
import { ImportDialog } from "./data-transfer";
import { openPicker } from "./google-picker";
import { createSharedSheetNow, remakeSharedSheet } from "@/actions/data";
import { DialogClose, DialogContent, DialogRoot } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { NO_SCRIPT_STEPS } from "./data-sheet-template";
import "./data-skin.css";
import "./data-workspace.css";

type Panel = "planilla" | "contingencia";
type Props = BackupData & { drive: DriveState; contingencyId: string | null; templateId: string | null; sheetStatus: SheetStatus };

export function DataBoard({ drive, contingencyId, templateId, sheetStatus, ...backup }: Props) {
  const root = useRef<HTMLDivElement>(null);
  useEntryStagger(root, ".design-card:not(.data-connections), .data-backup-row", ".design-card, .data-backup-list");
  useHoverPriority(root, ".data-button, .dt-tool, .dt-day");
  const router = useRouter();
  const { refresh: refreshCounts, counts } = useContingency();
  const lost = counts && counts !== "error" ? [
    counts.valid ? `${counts.valid} ${counts.valid === 1 ? "cambio sin importar" : "cambios sin importar"}` : "",
    counts.errors ? `${counts.errors} ${counts.errors === 1 ? "fila por corregir" : "filas por corregir"}` : "",
  ].filter(Boolean).join(" y ") : "";
  const [refreshing, refresh] = useTransition();
  const [panel, setPanel] = useState<Panel | null>(null);
  const [restore, setRestore] = useState<{ id: string; name: string } | null>(null);
  const { demo, backups, lastBackupOk } = backup;
  const connected = drive === "conectado";
  const latest = backups?.[0];
  const sharedUrl = contingencyId && !demo ? `https://docs.google.com/spreadsheets/d/${contingencyId}/edit` : null;
  const warning = backup.activity.find(event => !event.failed)?.referenceWarning;
  const [creating, setCreating] = useState(false);
  const canCreate = connected && !demo && !sharedUrl && !!templateId && sheetStatus !== "missing";
  const canRemake = connected && !demo && !!sharedUrl && !!templateId;
  const [remakeOpen, setRemakeOpen] = useState(false);

  // Copia la «Planilla base · Trampil» (con el script). La primera vez, la app necesita que
  // el admin la elija en el selector de Google: con drive.file es lo que le da acceso.
  async function createShared(remake = false) {
    const run = remake ? remakeSharedSheet : createSharedSheetNow;
    setCreating(true);
    try {
      let res = await run();
      if (res.ok && res.data?.needsTemplate) {
        const doc = await openPicker("spreadsheet", "Elige «Planilla base · Trampil» para copiarla", templateId!);
        if (!doc) return;
        if (doc.id !== templateId) {
          toast.error("Elige la «Planilla base · Trampil».");
          return;
        }
        res = await run();
      }
      if (!res.ok) toast.error(res.error);
      else if (res.data?.needsTemplate) toast.error("La app todavía no puede leer la plantilla. Revisa que esté compartida.");
      else {
        if (res.data?.warning) toast.warning(res.data.warning);
        else toast.success(remake ? "Hoja compartida rehecha con el script al día. La anterior quedó en la papelera de Drive." : "Hoja compartida creada con el menú Trampil.");
        setRemakeOpen(false);
        refreshCounts();
        router.refresh();
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo crear la hoja compartida.");
    } finally {
      setCreating(false);
    }
  }

  async function copyLink() {
    if (!sharedUrl) return;
    try {
      await navigator.clipboard.writeText(sharedUrl);
      toast.success("Enlace copiado. Se mantienen los permisos de Drive.");
    } catch {
      toast.error("Abre la hoja y copia el enlace desde el navegador.");
    }
  }

  function closePanel() {
    const trigger = root.current?.querySelector<HTMLButtonElement>('[data-tool="' + panel + '"]');
    if (panel === "contingencia" || panel === "planilla") refreshCounts();
    setPanel(null);
    setRestore(null);
    requestAnimationFrame(() => trigger?.focus({ preventScroll: true }));
  }

  return (
    <div ref={root} className="data-board flex min-w-0 flex-col gap-5 [&_*]:leading-[normal]">
      <DataConnections
        drive={drive}
        backupCount={backups?.length ?? null}
        lastBackupDay={latest?.day ?? null}
        lastBackupOk={backup.activity.length ? !backup.activity[0].failed : lastBackupOk}
        sheetStatus={sheetStatus}
        refreshing={refreshing}
        onRefresh={() => { refreshCounts(); refresh(() => router.refresh()); }}
      />
      {demo && <p className="dt-demo"><LockKeyhole size={15} /> Vista de demostración. Las operaciones con archivos requieren una cuenta de administrador.</p>}
      <div className="data-recover-row">
      <DesignCard className="dt-emergency">
        <div className="dt-intro">
          <span className="dt-icon"><FileSpreadsheet /></span>
          <div>
            <h2 id="contingencia" className="scroll-mt-24">Contingencia en Google Sheets</h2>
            {sharedUrl && (connected
              ? <ContingencyStatus />
              : <p role="status">Conecta Drive para consultar los cambios pendientes.</p>)}
            <p>{sheetStatus === "missing" ? "Restaura la hoja original en Contingencia o revisa los permisos de Drive."
              : sharedUrl ? "Agreguen filas al final de la hoja compartida sin borrar ni reordenar las anteriores. Los respaldos conservan los cambios."
              : canCreate ? "Crea la hoja compartida para todo el equipo en la carpeta Contingencia. Ya trae el menú Trampil."
              : "El primer respaldo crea una hoja compartida para todo el equipo en la carpeta Contingencia."}</p>
            {warning && sheetStatus !== "missing" && <p role="status" className="dt-warning">
              {warning}{warning.includes("menú Trampil") && <> <a href={NO_SCRIPT_STEPS} target="_blank" rel="noreferrer">Ver los pasos</a></>}
            </p>}
          </div>
        </div>
        <div className="dt-actions">
          {sharedUrl && (
            <>
              <a className="data-button" href={sharedUrl} target="_blank" rel="noreferrer">
                Abrir hoja compartida <ExternalLink size={15} />
              </a>
              <button type="button" className="data-button" aria-label="Copiar enlace" title="Copiar enlace" onClick={copyLink}>
                <Copy size={16} />
              </button>
            </>
          )}
          {canCreate && (
            <button className="data-button" type="button" disabled={creating} onClick={() => createShared()}>
              {creating ? "Creando…" : "Crear hoja compartida"}
            </button>
          )}
          {canRemake && (
            <button className="data-button" type="button" disabled={creating} onClick={() => setRemakeOpen(true)}>
              Rehacer hoja
            </button>
          )}
          <button className="data-button fog-button" type="button" data-tool="contingencia" aria-haspopup="dialog" onClick={() => setPanel("contingencia")}>
            {sharedUrl ? "Importar cambios" : "Importar copia anterior"} <ArrowRight size={16} />
          </button>
        </div>
      </DesignCard>
      <DialogRoot open={remakeOpen} onOpenChange={(open) => !creating && setRemakeOpen(open)}>
        {remakeOpen && (
          <DialogContent
            title="Rehacer hoja compartida"
            description="Crea una hoja nueva desde la plantilla, con el script al día."
            footer={
              <>
                <DialogClose asChild>
                  <Button variant="secondary" disabled={creating}>Cancelar</Button>
                </DialogClose>
                <Button variant="primary" disabled={creating} onClick={() => createShared(true)}>
                  {creating ? "Rehaciendo…" : "Rehacer hoja"}
                </Button>
              </>
            }
          >
            <ol className="space-y-2.5 text-sm leading-relaxed">
              {[
                "Crea la hoja nueva con el menú Trampil y los botones al día, en la carpeta Contingencia.",
                "Si quieres conservar algo de la hoja actual, impórtalo antes.",
                "La hoja anterior va a la papelera de Drive: se puede recuperar durante 30 días.",
              ].map((step, i) => (
                <li key={i} className="flex gap-2.5">
                  <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border font-mono text-[11px] text-muted">{i + 1}</span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
            <p role="alert" className="mt-3 flex items-start gap-2 rounded-xl border border-warning/40 px-3 py-2 text-[13px] text-warning">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>Todo lo que no se haya importado queda descartado.{lost && ` Ahora mismo se perderán ${lost}.`}</span>
            </p>
            <p className="mt-3 text-[13px] text-muted">El enlace cambia: avisa al equipo y usa «Abrir hoja compartida» desde aquí.</p>
          </DialogContent>
        )}
      </DialogRoot>
        <button className="design-card dt-tool" type="button" aria-haspopup="dialog" data-tool="planilla" onClick={() => setPanel("planilla")}>
          <span className="dt-icon"><FileSpreadsheet /></span>
          <span><strong>Importar datos</strong><span>Restaura un respaldo o carga clientes, trabajos y pagos desde otra hoja de Google Sheets o un Excel.</span></span>
          <ArrowRight size={19} />
        </button>
      </div>
      <BackupCalendar {...backup} connected={connected} onRestore={(file) => { setRestore({ id: file.id, name: file.name }); setPanel("planilla"); }} />
      {panel && <ImportDialog mode={panel} shared={panel === "contingencia" && !!sharedUrl} connected={connected} demo={demo} close={closePanel}
        restore={panel === "planilla" ? restore ?? undefined : undefined} />}
    </div>
  );
}
