import { requireUser } from "@/lib/auth-guard";
import { countExport, listBackups } from "@/lib/data-io";
import { driveState } from "@/lib/drive";
import { getSettings } from "@/lib/settings";
import { monthStart, todayLima } from "@/lib/dates";
import { DesignPage } from "@/components/admin/design-page";
import { DataTabs } from "@/components/admin/data-tabs";
import { DataDriveDialog } from "@/components/admin/data-drive-dialog";
import { DataSettings } from "@/components/admin/data-settings";
import { DATA_SECTIONS } from "@/lib/data-sections";
import "@/components/admin/data-skin.css";
import { DataBoard, type Backup } from "@/components/admin/data-board";

export const metadata = { title: "Datos" };

/** RF-27, RF-28, RF-32 a RF-34: exportar, importar y respaldos (solo admin). */
export default async function DataPage({ searchParams }: PageProps<"/datos">) {
  const me = await requireUser("admin");
  const sp = await searchParams;
  const tab = DATA_SECTIONS.find((section) => section.value === sp.tab)?.value ?? (typeof sp.drive === "string" ? "drive" : "resumen");
  const flash = typeof sp.drive === "string" ? sp.drive : null;
  const showSummary = tab === "resumen" || tab === "drive";
  const today = todayLima();
  const s = await getSettings();
  const drive = driveState(s);
  const [counts, backups] = await Promise.all([
    showSummary ? countExport({ from: monthStart(today), to: today }) : Promise.resolve({ clientes: 0, trabajos: 0, pagos: 0 }),
    showSummary && drive === "conectado" ? listBackups().catch(() => null) : Promise.resolve(null),
  ]);
  return (
    <DesignPage title="Datos" description="Información, conexiones y ajustes del estudio en un solo lugar.">
      <div className="data-workspace">
      <DataTabs value={tab === "drive" ? "resumen" : tab} />
      <div id="data-section-panel" role="region" aria-label={DATA_SECTIONS.find((section) => section.value === (tab === "drive" ? "resumen" : tab))?.label}>
      {showSummary ? (
      <DataBoard
        today={today}
        counts={counts}
        drive={drive}
        backups={backups as Backup[] | null}
        contingencyId={s.driveContingencyFileId}
        lastBackupOk={s.lastBackupOk}
      />
      ) : <DataSettings tab={tab} flash={flash} meEmail={me.email} />}
      {tab === "drive" && <DataDriveDialog><DataSettings tab="drive" flash={flash} meEmail={me.email} /></DataDriveDialog>}
      </div>
      </div>
    </DesignPage>
  );
}
