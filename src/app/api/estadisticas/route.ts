import { NextResponse, type NextRequest } from "next/server";
import ExcelJS from "exceljs";
import { getCurrentUser } from "@/lib/auth-guard";
import { audit } from "@/lib/audit";
import { METHOD_LABEL } from "@/lib/domain";
import { XLSX_MIME } from "@/lib/drive";
import { getStats, statsPeriod } from "@/lib/queries/stats";

export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user?.isAdmin || user.demo || user.viewAsEmployee) return new NextResponse("No autorizado", { status: 403 });
  const s = await getStats(statsPeriod(request.nextUrl.searchParams.get("p")));
  const workbook = new ExcelJS.Workbook();
  function sheet(title: string, headers: string[], rows: (number | string | null)[][]) {
    const ws = workbook.addWorksheet(title, { views: [{ state: "frozen", ySplit: 1 }] });
    const head = ws.addRow(headers);
    head.font = { bold: true, color: { argb: "FFFFFFFF" } };
    head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF253342" } };
    head.height = 22;
    ws.addRows(rows);
    ws.columns.forEach((column, i) => {
      column.width = Math.min(
        55,
        Math.max(15, headers[i].length + 5, ...rows.map((row) => String(row[i] ?? "").length + 3)),
      );
      column.alignment = { vertical: "middle", wrapText: true };
      if (headers[i].includes("(S/)")) column.numFmt = "#,##0.00";
    });
  }
  const k = s.keys;
  sheet(
    "Resumen",
    ["Indicador", "Valor"],
    [
      ["Desde", s.from],
      ["Hasta", s.to],
      ["Ingresos netos (S/)", k.income],
      ["Finalizados", k.finished],
      ["Precio promedio (S/)", k.finished ? k.avgPrice : null],
      ["Conversión (%)", k.quotesTotal ? k.conversion : null],
      ["Cotizaciones concretadas", s.quotes.won],
      ["Sin respuesta", s.quotes.open],
      ["Canceladas", s.quotes.lost],
      ["Plazo medio (días)", k.finished ? k.leadDays : null],
      ["Entregas a tiempo (%)", k.finished ? s.onTime.pct : null],
      ["Pagos recibidos (S/)", s.money.received],
      ["Devoluciones (S/)", s.money.refunds],
      ["Pagos anulados (S/)", s.money.voided],
      ["Extras por correcciones (S/)", s.money.extrasPaid],
      ["Cambios de precio", s.prices.count],
      ["Aumentos (S/)", s.prices.up],
      ["Rebajas (S/)", s.prices.down],
    ],
  );
  const bucket = s.byDay ? "Día" : "Semana desde";
  sheet(
    "Ingresos netos",
    [bucket, "Total (S/)", ...s.methods.map((m) => METHOD_LABEL[m.method] + " (S/)")],
    s.incomeSeries.map((x, i) => [x.date, x.value, ...s.methods.map((m) => m.series[i])]),
  );
  sheet(
    "Pagos",
    ["Medio", "Cuota (%)", "Pagos", "Total bruto válido (S/)", "Promedio (S/)"],
    s.methods.map((m) => [METHOD_LABEL[m.method], m.pct, m.count, m.total, m.count ? m.avg : null]),
  );
  sheet(
    "Actividad",
    [
      bucket,
      "Concretadas",
      "Espera (h)",
      "A tiempo (%)",
      "Primer pedido",
      "Recurrentes",
      "Incluidas",
      "Extras cobradas",
      "Errores",
    ],
    s.incomeSeries.map((x, i) => [
      x.date,
      s.quotes.series[i].value,
      s.take.series[i].value,
      s.onTime.series[i].value,
      s.newVsReturning[i].fresh,
      s.newVsReturning[i].back,
      s.correctionSeries[i].incl,
      s.correctionSeries[i].paid,
      s.correctionSeries[i].error,
    ]),
  );
  sheet(
    "Equipo",
    ["Integrante", "Rol", "Tomados", "Ítems terminados", "Horas aprox.", "Liberados"],
    s.team.map((p) => [p.name, p.role, p.taken, p.items, p.hours, p.released]),
  );
  sheet(
    "Servicios",
    ["Servicio", "Código", "Unidades", "Importe (S/)", ...(s.period === "todo" ? [] : ["Variación en unidades"])],
    s.topItems.map((it) => [it.name, it.code, it.times, it.amount, ...(s.period === "todo" ? [] : [it.delta])]),
  );
  sheet(
    "Entregas",
    ["Servicio", "Promedio (días)"],
    s.leadCats.map((x) => [x.label, x.value]),
  );
  sheet(
    "Por ciclo",
    ["Categoría", ...Array.from({ length: 10 }, (_, i) => "Ciclo " + (i + 1))],
    s.byCycle.map((r) => [r.label, ...r.values]),
  );
  sheet(
    "Pendientes actuales",
    ["Antigüedad", "Trabajos", "Saldo (S/)"],
    s.pendingAge.map((r) => [r.label, r.count, r.total]),
  );
  const name = `estadisticas-${s.from}-${s.to}.xlsx`;
  const data = await workbook.xlsx.writeBuffer();
  await audit({
    entity: "configuracion",
    entityId: "exportacion",
    action: "descargar",
    summary: `descargó ${name}`,
    after: { from: s.from, to: s.to },
    userId: user.id,
  });
  return new NextResponse(new Uint8Array(data), {
    headers: {
      "Content-Type": XLSX_MIME,
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
}
