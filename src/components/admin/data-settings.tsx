import "server-only";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { jobs, users } from "@/db/schema";
import { driveState, folderUrl, listRootPermissions, storageQuota, tryDrive } from "@/lib/drive";
import { getSettings } from "@/lib/settings";
import { yearLima } from "@/lib/dates";
import { ConfigBoard, type ConfigTab } from "@/components/admin/config-board";

/** Ajustes integrados en Datos. Solo se renderiza después del permiso admin de la ruta. */
export async function DataSettings({ tab, flash, meEmail }: { tab: ConfigTab; flash: string | null; meEmail: string }) {
  const s = await getSettings();
  const state = driveState(s);
  const [quota, perms, people, last] = await Promise.all([
    tab === "drive" ? tryDrive(storageQuota) : null,
    tab === "drive" ? tryDrive(listRootPermissions) : null,
    tab === "drive" ? db.select({ id: users.id, name: users.name, email: users.email }).from(users).where(eq(users.active, true)) : [],
    tab === "respaldo" ? db.query.jobs.findFirst({ where: eq(jobs.year, yearLima()), orderBy: desc(jobs.seq), columns: { code: true } }) : null,
  ]);
  return (
      <ConfigBoard
        key={tab}
        tab={tab}
        flash={flash}
        meEmail={meEmail}
        drive={{
          state,
          account: s.driveAccountEmail,
          rootName: s.driveRootFolderName,
          rootUrl: s.driveRootFolderId ? folderUrl(s.driveRootFolderId) : null,
          backupsUrl: s.driveBackupsFolderId ? folderUrl(s.driveBackupsFolderId) : null,
          connectedAt: s.driveConnectedAt?.toISOString() ?? null,
          disconnectedAt: s.driveDisconnectedAt?.toISOString() ?? null,
          quota,
          shared: perms
            ? people
                .filter((p) => p.email !== s.driveAccountEmail)
                .map((p) => ({ ...p, shared: perms.some((x) => x.emailAddress?.toLowerCase() === p.email.toLowerCase()) }))
            : null,
        }}
        studio={{ studioName: s.studioName, whatsapp: s.whatsapp ?? "", contactEmail: s.contactEmail ?? "", academicTerm: s.academicTerm ?? "", instagram: s.instagram ?? "", tiktok: s.tiktok ?? "", facebook: s.facebook ?? "", logoUrl: s.logoUrl ?? "" }}
        backup={{ enabled: s.backupEnabled, lastAt: s.lastBackupAt?.toISOString() ?? null, lastCode: last?.code ?? null }}
      />
  );
}
