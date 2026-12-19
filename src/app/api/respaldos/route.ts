import { type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth-guard";
import { audit } from "@/lib/audit";
import { driveState, exportSheetAsXlsx, getFile, SHEET_MIME, XLSX_MIME } from "@/lib/drive";
import { getSettings } from "@/lib/settings";

/** Descargar únicamente copias del estudio, con los permisos de la aplicación. */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user?.isAdmin || user.viewAsEmployee || user.demo) return new Response("No autorizado", { status: 403 });
  const id = request.nextUrl.searchParams.get("id");
  if (!id || !/^[\w-]+$/.test(id)) return new Response("Identificador no válido.", { status: 400 });
  const settings = await getSettings();
  if (driveState(settings) !== "conectado" || !settings.driveBackupsFolderId) {
    return new Response("Conecta Drive para consultar los respaldos.", { status: 409 });
  }
  try {
    const file = await getFile(id);
    if (!file || file.trashed || !file.parents?.includes(settings.driveBackupsFolderId) ||
        file.mimeType !== SHEET_MIME || !/^Respaldo \d{4}-\d{2}-\d{2}$/.test(file.name)) {
      return new Response("Esta copia ya no está disponible.", { status: 404 });
    }
    const data = await exportSheetAsXlsx(id);
    await audit({ entity: "configuracion", entityId: "respaldo", action: "descargar", summary: "descargó " + file.name, userId: user.id });
    return new Response(new Uint8Array(data), {
      headers: { "Content-Type": XLSX_MIME, "Content-Disposition": 'attachment; filename="' + file.name + '.xlsx"', "Cache-Control": "no-store" },
    });
  } catch {
    return new Response("No se pudo descargar la copia. Revisa la conexión con Drive.", { status: 502 });
  }
}
