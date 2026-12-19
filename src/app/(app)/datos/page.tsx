import Link from "next/link";
import { headers } from "next/headers";
import { Settings2 } from "lucide-react";
import { requireUser } from "@/lib/auth-guard";
import { backupActivity, countExport, listBackups } from "@/lib/data-io";
import { DriveDisconnectedError, driveState, getFile } from "@/lib/drive";
import { getSettings } from "@/lib/settings";
import { monthStart, todayLima } from "@/lib/dates";
import { DesignPage } from "@/components/admin/design-page";
import { DataSettingsDialog } from "@/components/admin/data-settings-dialog";
import { DataDriveDialog } from "@/components/admin/data-drive-dialog";
import { DataSettings } from "@/components/admin/data-settings";
import { DATA_SECTIONS } from "@/lib/data-sections";
import "@/components/admin/data-skin.css";
import { DataBoard } from "@/components/admin/data-board";

export const metadata = { title: "Datos" };

/** RF-27, RF-28, RF-32 a RF-34: exportar, importar y respaldos (solo admin). */
export default async function DataPage({ searchParams }: PageProps<"/datos">) {
  const me = await requireUser("admin");
  const sp = await searchParams;
  const tab = DATA_SECTIONS.find((section) => section.value === sp.tab)?.value ?? (typeof sp.drive === "string" ? "drive" : "resumen");
  const flash = typeof sp.drive === "string" ? sp.drive : null;
  const today = todayLima();
  const s = await getSettings();
  const configuredDrive = driveState(s);
  const connected = configuredDrive === "conectado";
  const [counts, files, activity, sheet] = await Promise.all([
    countExport({ from: monthStart(today), to: today }),
    connected ? listBackups().catch((e: unknown) => e instanceof DriveDisconnectedError ? "disconnected" as const : null) : null,
    backupActivity(),
    connected && s.driveContingencyFileId
      ? getFile(s.driveContingencyFileId)
          .then((file) => file && !file.trashed ? "ready" as const : "missing" as const)
          .catch((e: unknown) => e instanceof DriveDisconnectedError ? "disconnected" as const : "unknown" as const)
      : "pending" as const,
  ]);
  const drive = files === "disconnected" || sheet === "disconnected" ? "desconectado" : configuredDrive;
  const backups = Array.isArray(files) ? files : null;
  const sampleCalendar = process.env.NODE_ENV === "development" && drive !== "conectado" &&
    /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test((await headers()).get("host") ?? "");
  return (
    <DesignPage title="Datos" actions={
      <Link className="data-button dt-settings" id="studio-settings" scroll={false} href="/datos?tab=estudio" aria-haspopup="dialog">
        <Settings2 size={16} /> Ajustes del estudio
      </Link>
    }>
      <div className="data-workspace">
        <DataBoard
          sampleCalendar={sampleCalendar}
          today={today}
          counts={counts}
          drive={drive}
          backups={backups}
          activity={activity}
          enabled={s.backupEnabled}
          contingencyId={sheet === "missing" ? null : s.driveContingencyFileId}
          sheetStatus={sheet === "disconnected" ? "unknown" : sheet}
          lastBackupOk={s.lastBackupOk}
          demo={me.demo}
        />
        {tab === "drive" && <DataDriveDialog><DataSettings tab="drive" flash={flash} meEmail={me.email} /></DataDriveDialog>}
        {(tab === "estudio" || tab === "respaldo") && (
          <DataSettingsDialog tab={tab}>
            <DataSettings tab={tab} flash={null} meEmail={me.email} />
          </DataSettingsDialog>
        )}
      </div>
    </DesignPage>
  );
}
