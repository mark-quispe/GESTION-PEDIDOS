import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { contingencyPreview } from "@/lib/data-io";

/**
 * Solo desarrollo: la planilla de contingencia generada con la base local.
 * Con ?guardar=1 la deja en la carpeta temporal y responde la ruta (para revisarla con scripts).
 */
export async function GET(request: Request) {
  if (process.env.NODE_ENV === "production") return new Response("No disponible", { status: 404 });
  let data: Buffer;
  try {
    data = await contingencyPreview();
  } catch (error) {
    return new Response(error instanceof Error ? `${error.message}\n${error.stack}` : String(error), { status: 500 });
  }
  if (new URL(request.url).searchParams.get("guardar") === "1") {
    const path = join(tmpdir(), "planilla-contingencia-local.xlsx");
    await writeFile(path, data);
    return Response.json({ path, bytes: data.length });
  }
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="planilla-contingencia-local.xlsx"',
    },
  });
}
