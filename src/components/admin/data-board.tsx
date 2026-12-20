"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, ArrowUpFromLine, ExternalLink, FileSpreadsheet, LockKeyhole } from "lucide-react";
import { useEntryStagger } from "@/lib/use-entry-stagger";
import { useHoverPriority } from "@/lib/use-hover-priority";
import type { DriveState } from "@/lib/drive";
import { DesignCard } from "./design-page";
import { DataConnections, type SheetStatus } from "./data-connections";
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
  const [refreshing, refresh] = useTransition();
  const [panel, setPanel] = useState<Panel | null>(null);
  const { today, demo, backups, lastBackupOk } = backup;
  const connected = drive === "conectado";
  const latest = backups?.[0];

  function closePanel() {
    const trigger = root.current?.querySelector<HTMLButtonElement>('[data-tool="' + panel + '"]');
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
        onRefresh={() => refresh(() => router.refresh())}
      />
      {demo && <p className="dt-demo"><LockKeyhole size={15} /> Vista de demostración. Las operaciones con archivos requieren una cuenta de administrador.</p>}
      <div className="data-tools-grid">
        <button className="design-card dt-tool" type="button" aria-haspopup="dialog" data-tool="exportar" onClick={() => setPanel("exportar")}>
          <span className="dt-icon"><FileSpreadsheet /></span>
          <span><strong>Exportar a Google Sheets</strong><span>Crea una hoja en Drive o descarga una copia en Excel.</span></span>
          <ArrowRight size={19} />
        </button>
        <button className="design-card dt-tool" type="button" aria-haspopup="dialog" data-tool="planilla" onClick={() => setPanel("planilla")}>
          <span className="dt-icon"><FileSpreadsheet /></span>
          <span><strong>Importar desde Google Sheets</strong><span>Revisa los datos de una hoja de Drive o de un archivo Excel.</span></span>
          <ArrowRight size={19} />
        </button>
      </div>
      <BackupCalendar {...backup} connected={connected} />
      <DesignCard className="dt-emergency">
        <div className="dt-intro">
          <span className="dt-icon"><FileSpreadsheet /></span>
          <div>
            <h2>Contingencia</h2>
            <p>{contingencyId
              ? "Si el sistema falla, usen una misma copia en Google Sheets. Cuando vuelva, importa esa copia."
              : "El primer respaldo crea la planilla de emergencia en Google Sheets. Si el sistema falla, trabaja en una copia."}</p>
          </div>
        </div>
        <div className="dt-actions">
          {contingencyId && !demo && (
            <a className="data-button" href={`https://docs.google.com/spreadsheets/d/${contingencyId}`} target="_blank" rel="noreferrer">
              Abrir en Google Sheets <ExternalLink size={15} />
            </a>
          )}
          <button className="data-button" type="button" data-tool="contingencia" aria-haspopup="dialog" onClick={() => setPanel("contingencia")}>
            <ArrowUpFromLine size={16} /> Importar cambios
          </button>
        </div>
      </DesignCard>
      {panel === "exportar" && <ExportDialog today={today} initial={counts} connected={connected} demo={demo} close={closePanel} />}
      {panel && panel !== "exportar" && <ImportDialog mode={panel} connected={connected} demo={demo} close={closePanel} />}
    </div>
  );
}
