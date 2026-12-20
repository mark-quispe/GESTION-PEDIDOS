import { desc } from "drizzle-orm";
import { previewImport } from "@/actions/data";
import { db } from "@/db";
import { auditLog } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth-guard";
import { sha256 } from "@/lib/crypto";
import { driveState, getFile, getSettings, SHEET_MIME } from "@/lib/drive";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user?.isAdmin || user.demo || user.viewAsEmployee) return new Response(null, { status: 403 });

  const settings = await getSettings();
  const id = settings.driveContingencyFileId;
  if (!id || driveState(settings) !== "conectado") return new Response(null, { status: 409 });

  try {
    // La hoja puede seguir igual tras importar. La actividad del estudio también
    // invalida el recuento, por ejemplo al crear un cliente que antes faltaba.
    const [file, [last]] = await Promise.all([
      getFile(id),
      db.select({ id: auditLog.id }).from(auditLog).orderBy(desc(auditLog.createdAt)).limit(1),
    ]);
    if (!file || file.trashed || file.mimeType !== SHEET_MIME) return new Response(null, { status: 409 });
    const headers = new Headers({ "Cache-Control": "private, no-store" });
    if (file.version) {
      const tag = '"' + sha256(JSON.stringify([id, file.version, last?.id])) + '"';
      headers.set("ETag", tag);
      if (request.headers.get("If-None-Match") === tag) return new Response(null, { status: 304, headers });
    }

    const form = new FormData();
    form.set("mode", "contingencia");
    form.set("shared", "1");
    const result = await previewImport(form);
    if (!result.ok || !result.data?.shared || result.data.items.some(item => item.line === 0)) {
      return new Response(null, { status: 409 });
    }
    const { valid, errors } = result.data;
    return Response.json({ valid, errors }, { headers });
  } catch {
    return new Response(null, { status: 502 });
  }
}
