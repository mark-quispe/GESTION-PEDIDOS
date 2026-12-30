"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, batch } from "@/db";
import { settings } from "@/db/schema";
import type { ActionResult } from "@/actions/result";
import { assertRealAdmin } from "@/lib/auth-guard";
import { audit } from "@/lib/audit";
import { fail, UserError } from "@/lib/action-utils";
import { ensureRootFolder, FOLDER_MIME, forgetAccessToken, getAccessToken, getFile, listRootPermissions, moveFile, ROOT_FOLDERS, shareRoot, tryDrive } from "@/lib/drive";
import { users } from "@/db/schema";
import { getSettings } from "@/lib/settings";

export type PickerConfig = { accessToken: string; apiKey: string; appId: string };

/** Token de corta duración para abrir el Google Picker. Solo el admin. */
export async function getPickerConfig(): Promise<ActionResult<PickerConfig>> {
  try {
    await assertRealAdmin();
    const apiKey = process.env.NEXT_PUBLIC_GOOGLE_API_KEY;
    const appId = process.env.NEXT_PUBLIC_GOOGLE_APP_ID;
    if (!apiKey || !appId) throw new UserError("Falta configurar el selector de Google (NEXT_PUBLIC_GOOGLE_API_KEY y NEXT_PUBLIC_GOOGLE_APP_ID).");
    return { ok: true, data: { accessToken: await getAccessToken(), apiKey, appId } };
  } catch (e) {
    return fail(e);
  }
}

/** RF-22 y RF-26: guarda la carpeta raíz elegida con el Picker. */
export async function setDriveRoot(folderId: string): Promise<ActionResult> {
  try {
    const user = await assertRealAdmin();
    const id = z.string().min(5).max(200).parse(folderId);
    const folder = await getFile(id);
    if (!folder || folder.mimeType !== FOLDER_MIME || folder.trashed) throw new UserError("Elige una carpeta de Drive.");
    const before = await getSettings();
    const changed = before.driveRootFolderId !== folder.id;
    // La hoja compartida se conserva al cambiar de carpeta: el equipo sigue usando el mismo enlace (29/12).
    const sheet = changed && before.driveContingencyFileId ? await tryDrive(() => getFile(before.driveContingencyFileId!)) : null;
    const keepSheet = sheet && !sheet.trashed ? sheet : null;
    await batch([
      db
        .update(settings)
        .set({ driveRootFolderId: folder.id, driveRootFolderName: folder.name, ...(changed ? { driveBackupsFolderId: null, ...(keepSheet ? {} : { driveContingencyFileId: null }) } : {}) })
        .where(eq(settings.id, 1)),
      audit({ entity: "configuracion", entityId: "drive", action: "carpeta", summary: `eligió la carpeta raíz «${folder.name}»`, before: before.driveRootFolderName, after: folder.name, userId: user.id }),
    ]);
    // Si no se puede mover, la hoja sigue funcionando desde la carpeta anterior con el mismo enlace.
    if (keepSheet) await tryDrive(async () => moveFile(keepSheet.id, await ensureRootFolder(ROOT_FOLDERS.contingency)));
    // RF-22: la carpeta nueva se comparte con todos los que tienen acceso.
    if (changed) for (const u of await db.select({ email: users.email }).from(users).where(eq(users.active, true))) if (u.email !== before.driveAccountEmail) await tryDrive(() => shareRoot(u.email));
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/**
 * RF-22: vuelve a compartir la carpeta raíz con cada usuario activo. Al elegir la carpeta se
 * intenta sin avisar; aquí se informa qué correo falló y por qué.
 */
export async function shareRootWithTeam(): Promise<ActionResult<{ shared: number; failed: string[] }>> {
  try {
    await assertRealAdmin();
    const s = await getSettings();
    if (!s.driveRootFolderId) throw new UserError("Elige primero la carpeta raíz.");
    const people = await db.select({ email: users.email }).from(users).where(eq(users.active, true));
    const have = new Set((await listRootPermissions()).map((p) => p.emailAddress?.toLowerCase()).filter(Boolean));
    let shared = 0;
    const failed: string[] = [];
    for (const { email } of people) {
      if (email === s.driveAccountEmail || have.has(email.toLowerCase())) continue;
      try {
        await shareRoot(email);
        shared++;
      } catch (e) {
        failed.push(`${email}: ${e instanceof Error ? e.message : "error de Drive"}`);
      }
    }
    revalidatePath("/", "layout");
    return { ok: true, data: { shared, failed } };
  } catch (e) {
    return fail(e);
  }
}

/** Quita la llave de Drive. Los archivos se quedan donde están. */
export async function disconnectDrive(): Promise<ActionResult> {
  try {
    const user = await assertRealAdmin();
    await batch([
      db.update(settings).set({ driveRefreshTokenEnc: null, driveDisconnectedAt: null, driveConnectedAt: null }).where(eq(settings.id, 1)),
      audit({ entity: "configuracion", entityId: "drive", action: "desconectar", summary: "desconectó Drive", userId: user.id }),
    ]);
    forgetAccessToken();
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
