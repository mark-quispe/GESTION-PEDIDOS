"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { jobFiles, jobs, payments } from "@/db/schema";
import { assertRealAdmin } from "@/lib/auth-guard";
import { assertId, fail, UserError } from "@/lib/action-utils";
import { decrypt, encrypt } from "@/lib/crypto";
import { createJobFolders, DriveError, ensurePagosFolder, FOLDER_MIME, getFile, getSettings, isInsideRoot, startResumableUpload } from "@/lib/drive";
import { isDriveReady } from "@/lib/drive-status";
import { receiptError, receiptTypes } from "@/lib/payment-receipt";
import type { ActionResult } from "./result";

type Upload = { paymentId: string; userId: string; parentId: string; name: string; mimeType: string; size: number; expires: number };

async function movement(paymentId: string) {
  assertId(paymentId, "pago");
  const payment = await db.query.payments.findFirst({
    where: and(eq(payments.id, paymentId), isNull(payments.deletedAt), isNull(payments.voidedAt)),
  });
  if (!payment) throw new UserError("El pago ya no está vigente.");
  const job = await db.query.jobs.findFirst({
    where: and(eq(jobs.id, payment.jobId), isNull(jobs.deletedAt)),
    with: { client: { columns: { name: true } } },
  });
  if (!job) throw new UserError("El trabajo ya no está disponible.");
  const settings = await getSettings();
  if (!isDriveReady(settings)) throw new UserError("Configura Google Drive y su carpeta raíz en Datos.");
  return { payment, job, root: settings.driveRootFolderId! };
}

// La carpeta del trabajo está dentro de la raíz: en Trabajos / año, dentro del trabajo
// original (relacionados) o, si es antigua, directamente en la raíz.
async function checkFolder(id: string, root: string) {
  const folder = await getFile(id);
  if (folder && !folder.trashed && folder.mimeType === FOLDER_MIME && (await isInsideRoot(folder, root))) return;
  throw new UserError("Revisa la carpeta del trabajo en Drive. Debe estar dentro de la carpeta raíz del estudio.");
}

/** La subcarpeta Pagos está directamente dentro de la carpeta del trabajo. */
async function checkPagos(id: string, jobFolder: string) {
  const folder = await getFile(id);
  if (folder && !folder.trashed && folder.mimeType === FOLDER_MIME && folder.parents?.includes(jobFolder)) return;
  throw new UserError("Revisa la carpeta Pagos del trabajo en Drive.");
}

function uploadFailure(e: unknown) {
  return fail(e instanceof DriveError ? new UserError(e.message) : e);
}

export async function beginReceipt(paymentId: string, mimeType: string, size: number): Promise<ActionResult<{ url: string; ticket: string }>> {
  try {
    const user = await assertRealAdmin();
    const error = receiptError(mimeType, size);
    if (error) throw new UserError(error);
    const origin = (await headers()).get("origin");
    if (!origin || origin === "null") throw new UserError("Vuelve a abrir Pagos e inténtalo otra vez.");
    const { payment, job, root } = await movement(paymentId);
    if (payment.receiptFileId || payment.receiptLink || await db.query.jobFiles.findFirst({
      where: and(eq(jobFiles.paymentId, paymentId), isNull(jobFiles.deletedAt)),
    })) throw new UserError("Este movimiento ya tiene comprobante. Actualiza Pagos.");
    if (!job.driveFolderId && job.parentJobId) {
      const parent = await db.query.jobs.findFirst({ where: eq(jobs.id, job.parentJobId), columns: { driveFolderId: true } });
      if (parent?.driveFolderId) await checkFolder(parent.driveFolderId, root);
    }
    const folder = job.driveFolderId ?? (await createJobFolders({ ...job, description: job.description ?? job.title ?? "" })).folderId;
    await checkFolder(folder, root);
    const parentId = await ensurePagosFolder(job.id);
    await checkPagos(parentId, folder);
    const label = payment.kind === "devolucion" ? "Devolución" : "Pago";
    const name = `${job.code} - ${label} ${payment.method} - ${crypto.randomUUID().slice(0, 8)}.${receiptTypes.get(mimeType)}`;
    const url = await startResumableUpload({ name, mimeType, size, parentId, origin });
    const upload: Upload = { paymentId, userId: user.id, name, mimeType, size, parentId, expires: Date.now() + 30 * 60_000 };
    return { ok: true, data: { url, ticket: encrypt(JSON.stringify(upload)) } };
  } catch (e) {
    return uploadFailure(e);
  }
}

export async function finishReceipt(ticket: string, fileId: string): Promise<ActionResult<{ link: string }>> {
  try {
    const user = await assertRealAdmin();
    let upload: Upload;
    try {
      upload = JSON.parse(decrypt(ticket));
    } catch {
      throw new UserError("No se pudo verificar la subida.");
    }
    if (upload.userId !== user.id || upload.expires < Date.now() || typeof fileId !== "string" || !/^[\w-]{5,200}$/.test(fileId)) {
      throw new UserError("La subida ya no es válida. Inténtalo de nuevo.");
    }
    const { payment, job, root } = await movement(upload.paymentId);
    if (!job.driveFolderId || job.drivePagosId !== upload.parentId) throw new UserError("La carpeta de pagos cambió. Actualiza la página.");
    const [file] = await Promise.all([getFile(fileId), checkFolder(job.driveFolderId, root), checkPagos(upload.parentId, job.driveFolderId)]);
    if (!file || file.trashed || !file.parents?.includes(upload.parentId) || file.name !== upload.name ||
        file.mimeType !== upload.mimeType || Number(file.size) !== upload.size) {
      throw new UserError("Drive no pudo verificar el comprobante. Revisa el archivo.");
    }
    const link = `https://drive.google.com/file/d/${fileId}/view`;
    if (payment.receiptFileId === fileId) return { ok: true, data: { link } };
    // Una sola sentencia: si otra sesión se adelantó, tampoco se insertan archivo ni historial.
    const result = await db.execute(sql`
      WITH attached AS (
        UPDATE payments SET receipt_file_id = ${fileId}, receipt_link = ${link}, updated_at = now()
        WHERE id = ${payment.id} AND job_id = ${job.id} AND deleted_at IS NULL AND voided_at IS NULL
          AND receipt_file_id IS NULL AND receipt_link IS NULL
          AND NOT EXISTS (SELECT 1 FROM job_files WHERE payment_id = ${payment.id} AND deleted_at IS NULL)
          AND EXISTS (SELECT 1 FROM jobs WHERE id = ${job.id} AND deleted_at IS NULL AND drive_pagos_id = ${upload.parentId})
        RETURNING id, job_id
      ), recorded AS (
        INSERT INTO job_files (job_id, payment_id, folder, drive_file_id, name, mime_type, size, web_view_link, uploaded_by_id)
        SELECT job_id, id, 'pagos', ${fileId}, ${file.name}, ${file.mimeType}, ${upload.size}, ${link}, ${user.id} FROM attached
        RETURNING payment_id, job_id
      )
      INSERT INTO audit_log (entity, entity_id, action, job_id, summary, user_id)
      SELECT 'pago', payment_id::text, 'editar', job_id, 'adjuntó el comprobante en Drive', ${user.id} FROM recorded
      RETURNING id
    `);
    if (!result.rows.length) throw new UserError("El pago cambió o ya tiene comprobante. Actualiza Pagos.");
    revalidatePath("/pagos");
    revalidatePath(`/trabajos/${job.id}`);
    return { ok: true, data: { link } };
  } catch (e) {
    return uploadFailure(e);
  }
}
