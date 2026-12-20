import { and, eq, isNull, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { jobFiles, jobs, payments } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth-guard";
import { driveState, getFile, getSettings, readDriveFile } from "@/lib/drive";
import { receiptError } from "@/lib/payment-receipt";

const headers = { "Cache-Control": "private, no-store", "Cross-Origin-Resource-Policy": "same-origin" };
const unavailable = (status: number) => new Response(null, { status, headers });

export async function GET(request: Request, context: RouteContext<"/api/pagos/[id]/comprobante">) {
  const user = await getCurrentUser();
  if (!user?.isAdmin || user.demo || user.viewAsEmployee) return unavailable(403);
  const { id } = await context.params;
  if (!z.uuid().safeParse(id).success) return unavailable(404);

  // Solo se admite el archivo vinculado a este pago y a su trabajo, nunca una URL del navegador.
  const [receipt] = await db
    .select({ fileId: jobFiles.driveFileId, folderId: jobs.drivePagosId })
    .from(payments)
    .innerJoin(jobs, eq(jobs.id, payments.jobId))
    .innerJoin(jobFiles, and(eq(jobFiles.paymentId, payments.id), eq(jobFiles.jobId, jobs.id)))
    .where(and(
      eq(payments.id, id), isNull(payments.deletedAt), isNull(jobs.deletedAt), isNull(jobFiles.deletedAt),
      eq(jobFiles.folder, "pagos"), or(isNull(payments.receiptFileId), eq(jobFiles.driveFileId, payments.receiptFileId)),
    )).limit(1);
  if (!receipt) return unavailable(404);

  try {
    if (driveState(await getSettings()) !== "conectado") return unavailable(409);
    const meta = await getFile(receipt.fileId);
    if (!meta || meta.trashed || (receipt.folderId && !meta.parents?.includes(receipt.folderId))) return unavailable(404);
    if (receiptError(meta.mimeType, Number(meta.size))) return unavailable(415);

    const file = await readDriveFile(receipt.fileId, request.signal);
    if (!file.ok || !file.body) return unavailable(file.status === 404 ? 404 : 502);
    const mime = file.headers.get("content-type")?.split(";")[0].trim();
    if (mime !== meta.mimeType) {
      await file.body.cancel();
      return unavailable(415);
    }
    return new Response(file.body, { headers: {
      ...headers, "Content-Type": mime, "Content-Disposition": "inline", "X-Content-Type-Options": "nosniff",
    } });
  } catch {
    return unavailable(502);
  }
}
