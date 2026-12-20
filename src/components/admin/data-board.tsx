"use client";

import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { ArrowRight, Copy, ExternalLink, FileSpreadsheet, LockKeyhole } from "lucide-react";
import { useEntryStagger } from "@/lib/use-entry-stagger";
import { useHoverPriority } from "@/lib/use-hover-priority";
import type { DriveState } from "@/lib/drive";
import { DesignCard } from "./design-page";
import { DataConnections, type SheetStatus } from "./data-connections";
import { useContingency } from "@/components/layout/contingency-provider";
import { ContingencyStatus } from "./contingency-status";
import { BackupCalendar, type BackupData } from "./data-backup-calendar";
import { ExportDialog, ImportDialog, type Counts } from "./data-transfer";
import "./data-skin.css";
import "./data-workspace.css";

type Panel = "exportar" | "planilla" | "contingencia";
type Props = BackupData & { counts: Counts; drive: DriveState; contingencyId: string | null; sheetStatus: SheetStatus };

export function DataBoard({ counts, drive, contingencyId, sheetStatus, ...backup }: Props) {
  const root = useRef<HTMLDivElement>(null);
  useEntryStagger(root, ".design-card:not(.data-connections), .data-backup-row", ".design-card, .data-backup-list");
  useHoverPriority(root, ".data-button, .dt-tool, .dt-day");
  const router = useRouter();
  const { refresh: refreshCounts } = useContingency();
  const [refreshing, refresh] = useTransition();
  const [panel, setPanel] = useState<Panel | null>(null);
  const { today, demo, backups, lastBackupOk } = backup;
  const connected = drive === "conectado";
  const latest = backups?.[0];
  const sharedUrl = contingencyId && !demo ? `https://docs.google.com/spreadsheets/d/${contingencyId}/edit` : null;
  const warning = backup.activity.find(event => !event.failed)?.referenceWarning;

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
      <DesignCard className="dt-emergency">
        <div className="dt-intro">
          <span className="dt-icon"><FileSpreadsheet /></span>
          <div>
            <h2 id="contingencia" className="scroll-mt-24">Contingencia en Google Sheets</h2>
            {sharedUrl && (connected
              ? <ContingencyStatus />
              : <p role="status">Conecta Drive para consultar los cambios pendientes.</p>)}
            <p>{sheetStatus === "missing" ? "Restaura la hoja original en Respaldos o revisa los permisos de Drive."
              : sharedUrl ? "Agreguen filas al final de la hoja compartida sin borrar ni reordenar las anteriores. Los respaldos conservan los cambios."
              : "El primer respaldo crea una hoja compartida para todo el equipo en la carpeta Respaldos."}</p>
            {warning && sheetStatus !== "missing" && <p role="status" className="dt-warning">{warning}</p>}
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
          <button className="data-button fog-button" type="button" data-tool="contingencia" aria-haspopup="dialog" onClick={() => setPanel("contingencia")}>
            {sharedUrl ? "Importar cambios" : "Importar copia anterior"} <ArrowRight size={16} />
          </button>
        </div>
      </DesignCard>
      <BackupCalendar {...backup} connected={connected} />
      <div className="data-tools-grid">
        <button className="design-card dt-tool" type="button" aria-haspopup="dialog" data-tool="exportar" onClick={() => setPanel("exportar")}>
          <span className="dt-icon"><FileSpreadsheet /></span>
          <span><strong>Exportar datos</strong><span>Filtra por fecha y categoría para exportar a Google Sheets o Excel.</span></span>
          <ArrowRight size={19} />
        </button>
        <button className="design-card dt-tool" type="button" aria-haspopup="dialog" data-tool="planilla" onClick={() => setPanel("planilla")}>
          <span className="dt-icon"><FileSpreadsheet /></span>
          <span><strong>Importar datos</strong><span>Carga clientes, trabajos y pagos desde otra hoja de Google Sheets o un archivo Excel.</span></span>
          <ArrowRight size={19} />
        </button>
      </div>
      {panel === "exportar" && <ExportDialog today={today} initial={counts} connected={connected} demo={demo} close={closePanel} />}
      {panel && panel !== "exportar" && <ImportDialog mode={panel} shared={panel === "contingencia" && !!sharedUrl} connected={connected} demo={demo} close={closePanel} />}
    </div>
  );
}
