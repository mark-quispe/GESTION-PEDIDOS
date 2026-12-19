import Link from "next/link";
import { headers } from "next/headers";
import { Settings2 } from "lucide-react";
import { requireUser } from "@/lib/auth-guard";
import { backupActivity, countExport, listBackups } from "@/lib/data-io";
import { driveState } from "@/lib/drive";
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
  const drive = driveState(s);
  const sampleCalendar = process.env.NODE_ENV === "development" && drive !== "conectado" &&
    /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test((await headers()).get("host") ?? "");
  const [counts, backups, activity] = await Promise.all([
    countExport({ from: monthStart(today), to: today }),
    drive === "conectado" ? listBackups().catch(() => null) : null,
    backupActivity(),
  ]);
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
          contingencyId={s.driveContingencyFileId}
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
