/**
 * Crea la «Planilla base · Trampil» en la raíz del Drive conectado en este equipo (localhost):
 * la planilla de contingencia vacía, sin datos del estudio. Después se le pega el script
 * (Codigo.gs y Ventana.html) y su id va en SHEETS_TEMPLATE_ID. Ver LEEME.md.
 *
 *   PGLITE_DIR=.pglite DATABASE_URL= NODE_OPTIONS="--conditions=react-server" npx tsx --env-file=.env.local scripts/planilla/crear-plantilla.ts
 */
import { getAccessToken, refreshReferences, setPeruFormat, SHEET_MIME, XLSX_MIME } from "@/lib/drive";
import { buildContingencyTemplate, referenceRequests } from "@/lib/sheets";
import { yearLima } from "@/lib/dates";

async function main() {
  const year = yearLima();
  const template = await buildContingencyTemplate({
    year, lastSeq: 0, types: [], updatedAt: "plantilla",
    lists: { catalog: [], factors: [], urgency: [], people: [], clients: [], openJobs: [] },
  });
  const data = Buffer.from(await template.xlsx.writeBuffer());
  const boundary = `gp${crypto.randomUUID().replace(/-/g, "")}`;
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name: "Planilla base · Trampil", mimeType: SHEET_MIME })}\r\n`),
    Buffer.from(`--${boundary}\r\nContent-Type: ${XLSX_MIME}\r\n\r\n`), data, Buffer.from(`\r\n--${boundary}--`),
  ]);
  const res = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id", {
    method: "POST",
    headers: { Authorization: `Bearer ${await getAccessToken()}`, "Content-Type": `multipart/related; boundary=${boundary}` },
    body: new Uint8Array(body),
  });
  if (!res.ok) throw new Error(`Drive respondió ${res.status}`);
  const { id } = await res.json() as { id: string };
  await setPeruFormat(id);
  await refreshReferences(id, grids => referenceRequests(template, grids));
  console.log(`Planilla base creada: https://docs.google.com/spreadsheets/d/${id}/edit`);
}

main().then(() => process.exit(0), (e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
