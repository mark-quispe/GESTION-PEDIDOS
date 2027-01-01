"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db, batch } from "@/db";
import { jobFiles, jobs } from "@/db/schema";
import { assertRole } from "@/lib/auth-guard";
import { assertId, fail, UserError } from "@/lib/action-utils";
import { audit } from "@/lib/audit";
import { decrypt, encrypt } from "@/lib/crypto";
import { createFolder, createJobFolders, DriveError, FOLDER_MIME, folderExists, getFile, getSettings, isInsideRoot, startResumableUpload, trashFile } from "@/lib/drive";
import { isDriveReady } from "@/lib/drive-status";
import { isClosed } from "@/lib/domain";
import type { ActionResult } from "./result";

/**
 * RF-24 y RF-25: archivos del trabajo en Recibido, Avances y Entrega final.
 * El navegador sube el archivo directo a Drive (subida reanudable, RNF-08: Vercel no acepta
 * más de 4.5 MB); el servidor solo abre la sesión con el token del Drive conectado y, al
 * terminar, confirma el archivo con Drive antes de guardarlo. El token nunca sale del servidor.
 */

const FOLDERS = { recibido: "Recibido", avances: "Avances", entrega_final: "Entrega final" } as const;
type Folder = keyof typeof FOLDERS;
const COLUMN = { recibido: "driveRecibidoId", avances: "driveAvancesId", entrega_final: "driveEntregaFinalId" } as const;
/** Planos, renders y videos pueden pesar mucho; Drive lo aguanta, pero se pone un tope razonable. */
const MAX_SIZE = 2 * 1024 ** 3;

type Upload = { jobId: string; folder: Folder; parentId: string; userId: string; name: string; size: number; expires: number };

const startSchema = z.object({
  jobId: z.string(),
  folder: z.enum(["recibido", "avances", "entrega_final"]),
  name: z.string().trim().min(1, "El archivo no tiene nombre.").max(240, "El nombre del archivo es muy largo."),
  mimeType: z.string().max(200),
  size: z.number().int().positive("El archivo está vacío.").max(MAX_SIZE, "El archivo pesa más de 2 GB."),
});

function failure(e: unknown) {
  return fail(e instanceof DriveError ? new UserError(e.message) : e);
}

async function loadJob(jobId: string) {
  assertId(jobId, "trabajo");
  const job = await db.query.jobs.findFirst({
    where: and(eq(jobs.id, jobId), isNull(jobs.deletedAt)),
    with: { client: { columns: { name: true } } },
  });
  if (!job) throw new UserError("El trabajo ya no está disponible.");
  const settings = await getSettings();
  if (!isDriveReady(settings)) throw new UserError("Drive no está conectado. Pídele al admin que lo conecte en Datos.");
  return { job, root: settings.driveRootFolderId! };
}

/** Carpeta del trabajo y su subcarpeta; se crean una sola vez y se vuelven a crear si las borraron (RF-31). */
async function ensureFolder(job: Awaited<ReturnType<typeof loadJob>>["job"], folder: Folder, root: string) {
  const jobFolder = job.driveFolderId;
  const current = jobFolder ? await getFile(jobFolder) : null;
  const usable = current && !current.trashed && current.mimeType === FOLDER_MIME && (await isInsideRoot(current, root));
  if (!usable) {
    const made = await createJobFolders({ ...job, description: job.description ?? job.title ?? "" });
    return { recibido: made.recibido, avances: made.avances, entrega_final: made.entregaFinal }[folder];
  }
  const sub = job[COLUMN[folder]];
  if (sub) {
    const f = await getFile(sub);
    if (f && !f.trashed && f.parents?.includes(jobFolder!)) return sub;
  }
  const id = await createFolder(FOLDERS[folder], jobFolder!);
  await db.update(jobs).set({ [COLUMN[folder]]: id }).where(eq(jobs.id, job.id));
  return id;
}

/** Nombre sin rutas ni caracteres que Drive o Windows rechazan. */
const cleanName = (name: string) => name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-").replace(/\s+/g, " ").trim().slice(0, 240);

export async function beginJobUpload(input: z.input<typeof startSchema>): Promise<ActionResult<{ url: string; ticket: string; contentType: string }>> {
  try {
    const user = await assertRole();
    if (user.demo) throw new UserError("En la demo no se suben archivos.");
    const v = startSchema.parse(input);
    const origin = (await headers()).get("origin");
    if (!origin || origin === "null") throw new UserError("Vuelve a abrir la ficha e inténtalo otra vez.");
    const { job, root } = await loadJob(v.jobId);
    // Igual que el resto de la ficha: un trabajo cerrado solo lo cambia el admin (tabla 2.1).
    if (isClosed(job.status) && !(user.isAdmin && !user.viewAsEmployee)) throw new UserError("El trabajo está cerrado: solo el admin puede subir archivos.");
    const parentId = await ensureFolder(job, v.folder, root);
    const name = cleanName(v.name) || "archivo";
    const contentType = v.mimeType || "application/octet-stream";
    const url = await startResumableUpload({ name, mimeType: contentType, size: v.size, parentId, origin });
    const upload: Upload = { jobId: job.id, folder: v.folder, parentId, userId: user.id, name, size: v.size, expires: Date.now() + 6 * 60 * 60_000 };
    return { ok: true, data: { url, ticket: encrypt(JSON.stringify(upload)), contentType } };
  } catch (e) {
    return failure(e);
  }
}

export type UploadedFile = { id: string; name: string; folder: string; webViewLink: string | null; createdAt: string; uploadedBy: { name: string } | null };

export async function finishJobUpload(ticket: string, fileId: string): Promise<ActionResult<UploadedFile>> {
  try {
    const user = await assertRole();
    let upload: Upload;
    try {
      upload = JSON.parse(decrypt(ticket));
    } catch {
      throw new UserError("No se pudo verificar la subida.");
    }
    if (upload.userId !== user.id || upload.expires < Date.now() || typeof fileId !== "string" || !/^[\w-]{5,200}$/.test(fileId)) {
      throw new UserError("La subida ya no es válida. Súbelo de nuevo.");
    }
    const { job } = await loadJob(upload.jobId);
    const already = await db.query.jobFiles.findFirst({ where: eq(jobFiles.driveFileId, fileId) });
    if (already) {
      return { ok: true, data: { id: already.id, name: already.name, folder: already.folder, webViewLink: already.webViewLink, createdAt: already.createdAt.toISOString(), uploadedBy: { name: user.name } } };
    }
    // Se confirma con Drive: el archivo existe, está en la subcarpeta pedida y pesa lo anunciado.
    const file = await getFile(fileId);
    if (!file || file.trashed || !file.parents?.includes(upload.parentId) || file.name !== upload.name || Number(file.size) !== upload.size) {
      throw new UserError("Drive no pudo verificar el archivo. Súbelo de nuevo.");
    }
    const link = file.webViewLink ?? `https://drive.google.com/file/d/${fileId}/view`;
    const [[row]] = await batch([
      db
        .insert(jobFiles)
        .values({ jobId: job.id, folder: upload.folder, driveFileId: fileId, name: file.name, mimeType: file.mimeType, size: upload.size, webViewLink: link, uploadedById: user.id })
        .returning(),
      audit({ entity: "trabajo", entityId: job.id, jobId: job.id, action: "archivo", summary: `subió «${file.name}» a ${FOLDERS[upload.folder]}`, userId: user.id }),
    ]);
    revalidatePath(`/trabajos/${job.code}`);
    return { ok: true, data: { id: row.id, name: row.name, folder: row.folder, webViewLink: row.webViewLink, createdAt: row.createdAt.toISOString(), uploadedBy: { name: user.name } } };
  } catch (e) {
    return failure(e);
  }
}

/** Solo el admin. El archivo va a la papelera de Drive (se puede recuperar 30 días) y la fila queda marcada, nunca se borra. */
export async function trashJobFile(id: string): Promise<ActionResult> {
  try {
    const user = await assertRole("admin");
    if (user.viewAsEmployee) throw new UserError("Sal de «Ver como empleado» para borrar archivos.");
    if (user.demo) throw new UserError("En la demo no se borran archivos.");
    assertId(id, "archivo");
    const file = await db.query.jobFiles.findFirst({ where: and(eq(jobFiles.id, id), isNull(jobFiles.deletedAt)) });
    if (!file || file.folder === "pagos") throw new UserError("El archivo ya no está.");
    const job = await db.query.jobs.findFirst({ where: eq(jobs.id, file.jobId), columns: { id: true, code: true } });
    const settings = await getSettings();
    if (!isDriveReady(settings)) throw new UserError("Drive no está conectado.");
    // Si ya no existe en Drive (lo borraron a mano), igual se quita de la lista.
    if (await folderExists(file.driveFileId).catch(() => false)) await trashFile(file.driveFileId);
    await batch([
      db.update(jobFiles).set({ deletedAt: new Date() }).where(eq(jobFiles.id, id)),
      audit({ entity: "trabajo", entityId: file.jobId, jobId: file.jobId, action: "archivo", summary: `mandó «${file.name}» a la papelera de Drive`, userId: user.id }),
    ]);
    if (job) revalidatePath(`/trabajos/${job.code}`);
    return { ok: true };
  } catch (e) {
    return failure(e);
  }
}
