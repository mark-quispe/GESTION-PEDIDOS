import "server-only";
import ExcelJS from "exceljs";
import { METHOD_LABEL, STATUS_LABEL } from "@/lib/domain";
import { CALC, FICHA, FICHA_INPUTS, PANEL, REGISTRAR, REGISTRAR_INPUTS, SNAPSHOT, buildCalc, buildFicha, buildPanel, buildRegistrar, regeneratedRequests, type ContingencySnapshot } from "@/lib/sheets-panel";

export type { ContingencySnapshot } from "@/lib/sheets-panel";

/**
 * Columnas de la plantilla de importación (RF-28). El respaldo diario (RF-32)
 * usa las mismas, para que un respaldo se pueda volver a cargar. La importación
 * lee por nombre de encabezado, así que las columnas que solo ayudan a leer
 * (Cliente, Pagado, Pendiente) no estorban.
 */
export const CLIENT_COLUMNS = [
  "Nombre",
  "WhatsApp",
  "Universidad",
  "Carrera",
  "Ciclo",
  "Cómo llegó",
  "Software",
  "Versión",
  "Formato habitual",
  "Observaciones",
] as const;

export const JOB_COLUMNS = [
  "Código",
  "WhatsApp del cliente",
  "Cliente",
  "Ítems",
  "Ciclo",
  "Curso",
  "Profesor",
  "Sección",
  "Ciclo académico",
  "Descripción",
  "Fecha de entrega",
  "Urgencia",
  "Precio",
  "Responsable",
  "Estado",
  "Relacionado con",
  "Correcciones",
  "Ítems hechos",
  "Universidad",
  "Motivo de cancelación",
  "Notas",
] as const;

export const PAYMENT_COLUMNS = [
  "Código del trabajo",
  "Tipo",
  "Monto",
  "Fecha",
  "Medio",
  "Número de operación",
  "Motivo",
  "Registrado por",
] as const;

/** Hojas de la planilla de contingencia (sección 7.3). */
export const CONTINGENCY = {
  codes: "Cómo usar",
  clients: "Clientes nuevos",
  jobs: "Trabajos nuevos",
  items: "Ítems",
  statuses: "Cambios de estado",
  /** Ítems terminados de trabajos que ya estaban en el sistema (los nuevos se marcan en «Ítems»). */
  done: "Ítems hechos",
  payments: "Pagos",
} as const;

export type SheetRow = Record<string, string>;

/** Listas para los desplegables y el tarifario (salen de la base). */
export type SheetLists = {
  catalog: { code: string; name: string; category: string; unit: string; price: number; perCycle: boolean; hours: number | null }[];
  factors: { cycle: number; factor: number }[];
  urgency: { label: string; pct: number; hours: number }[];
  people: string[];
  clients: { name: string; whatsapp: string; university: string | null; career: string | null }[];
  openJobs: string[];
};

export const PAYMENT_TYPES = ["Adelanto", "Pago", "Devolución"] as const;
export const itemLabel = (code: string, name: string) => `${code} · ${name}`;

/* ---------- Estilo ---------- */

const HEAD = "FF292929";
const CALC_HEAD = "FF525252";
const CALC_FILL = "FFF3F3F3";
const MUTED = "FF8A8A8A";
const LATE_FILL = "FFFDECEC";
const LATE_INK = "FF9B1C1C";
const MONEY = '"S/" #,##0.00';
const DATE = "dd/mm/yyyy";
const DATETIME = "dd/mm/yyyy hh:mm";
/** Filas vacías ya preparadas (formato, desplegables y fórmulas) para escribir a mano. */
const SPARE = 300;

type Fmt = "money" | "date" | "datetime" | "int" | "wrap" | "text";
type Col = { header: string; width: number; fmt?: Fmt; note?: string; calc?: boolean };
type Value = string | number | null;

const NUM_FMT: Partial<Record<Fmt, string>> = { money: MONEY, date: DATE, datetime: DATETIME, int: "0", text: "@" };

function sheet(wb: ExcelJS.Workbook, name: string, cols: Col[]) {
  const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1, zoomScale: 110 }], properties: { defaultRowHeight: 20 } });
  ws.columns = cols.map((c) => ({ header: c.header, width: c.width }));
  cols.forEach((c, i) => {
    const col = ws.getColumn(i + 1);
    if (NUM_FMT[c.fmt ?? "wrap"]) col.numFmt = NUM_FMT[c.fmt!]!;
    if (c.fmt === "wrap") col.alignment = { vertical: "top", wrapText: true };
    else col.alignment = { vertical: "top" };
    const h = ws.getCell(1, i + 1);
    h.font = { bold: true, color: { argb: "FFFFFFFF" } };
    h.fill = { type: "pattern", pattern: "solid", fgColor: { argb: c.calc ? CALC_HEAD : HEAD } };
    h.alignment = { vertical: "middle", wrapText: true };
    h.numFmt = "General";
    if (c.note) h.note = c.note;
  });
  ws.getRow(1).height = 30;
  return ws;
}

const letter = (ws: ExcelJS.Worksheet, header: string) => {
  let found = "";
  ws.getRow(1).eachCell((cell, n) => {
    if (cell.value === header) found = ws.getColumn(n).letter;
  });
  if (!found) throw new Error(`Falta la columna ${header}`);
  return found;
};

/** «2026-12-09 18:00» → fecha de Excel con la misma hora de pared (Lima). */
function asDate(v: Value): Value | Date {
  if (typeof v !== "string") return v;
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?$/.exec(v);
  return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0))) : v;
}

function fill(ws: ExcelJS.Worksheet, cols: Col[], rows: Value[][]) {
  for (const r of rows) {
    ws.addRow(r.map((v, i) => (v === null ? "" : cols[i]?.fmt === "date" || cols[i]?.fmt === "datetime" ? asDate(v) : v)));
  }
}

/** Escribe una fórmula por fila (de la 2 a `last`). `f` recibe el número de fila. */
function formulas(ws: ExcelJS.Worksheet, col: string, last: number, f: (r: number) => string) {
  for (let r = 2; r <= last; r++) {
    const cell = ws.getCell(`${col}${r}`);
    cell.value = { formula: f(r) };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: CALC_FILL } };
  }
}

function finish(ws: ExcelJS.Worksheet, cols: Col[], last: number) {
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: last, column: cols.length } };
}

type Rule = { list?: string; whole?: [number, number]; positive?: boolean; strict?: boolean; prompt?: string; error?: string };
function validate(ws: ExcelJS.Worksheet, col: string, last: number, rule: Rule) {
  const base = {
    allowBlank: true,
    showErrorMessage: true,
    errorStyle: rule.strict === false ? "warning" : "stop",
    errorTitle: "Revisa el valor",
    error: rule.error ?? "Elige una opción de la lista.",
    showInputMessage: Boolean(rule.prompt),
    prompt: rule.prompt,
  } as const;
  const dv: ExcelJS.DataValidation = rule.list
    ? { ...base, type: "list", formulae: [rule.list] }
    : rule.whole
      ? { ...base, type: "whole", operator: "between", formulae: rule.whole, error: rule.error ?? `Un número del ${rule.whole[0]} al ${rule.whole[1]}.` }
      : { ...base, type: "decimal", operator: "greaterThan", formulae: [0], error: rule.error ?? "Un monto mayor que cero." };
  // Una regla por celda: Google Sheets y Excel la conservan igual al convertir.
  for (let r = 2; r <= last; r++) ws.getCell(`${col}${r}`).dataValidation = dv;
}

const range = (sheetName: string, col: string, from: number, to: number) => `'${sheetName}'!$${col}$${from}:$${col}$${Math.max(from, to)}`;

/* ---------- Tarifario y listas ---------- */

const TARIFF = "Tarifario";
const LISTS = "Listas";

/** Hoja Tarifario (solo lectura) y la hoja oculta Listas. Devuelve las referencias para los desplegables. */
async function addReference(wb: ExcelJS.Workbook, lists: SheetLists, extra: { codes?: string; clients?: string; calcRows?: number } = {}) {
  const t = sheet(wb, TARIFF, [
    { header: "Ítem", width: 46 },
    { header: "Categoría", width: 26 },
    { header: "Unidad", width: 16 },
    { header: "Precio base", width: 13, fmt: "money" },
    { header: "Cobro", width: 10 },
    { header: "Horas", width: 8 },
    { header: "", width: 3 },
    { header: "Ciclo", width: 8 },
    { header: "Factor", width: 9 },
    { header: "", width: 3 },
    { header: "Urgencia", width: 12 },
    { header: "Recargo %", width: 11 },
    { header: "Plazo (h)", width: 10 },
  ]);
  for (const c of ["G1", "J1"]) t.getCell(c).fill = { type: "pattern", pattern: "none" };
  t.getCell("A1").note = "«× ciclo»: el precio se multiplica por el factor del ciclo del cliente. «Fijo»: no cambia con el ciclo.";
  lists.catalog.forEach((c, i) => {
    t.getRow(i + 2).values = [itemLabel(c.code, c.name), c.category, c.unit, c.price, c.perCycle ? "× ciclo" : "Fijo", c.hours ?? ""];
  });
  lists.factors.forEach((f, i) => {
    t.getCell(`H${i + 2}`).value = f.cycle;
    t.getCell(`I${i + 2}`).value = f.factor;
    t.getCell(`I${i + 2}`).numFmt = "0.00";
  });
  lists.urgency.forEach((u, i) => {
    t.getCell(`K${i + 2}`).value = u.label;
    t.getCell(`L${i + 2}`).value = u.pct;
    t.getCell(`M${i + 2}`).value = u.hours;
  });
  t.autoFilter = { from: { row: 1, column: 1 }, to: { row: lists.catalog.length + 1, column: 6 } };
  await t.protect("", { selectLockedCells: true, selectUnlockedCells: true, autoFilter: true, sort: true });

  const l = wb.addWorksheet(LISTS, { state: "hidden" });
  const put = (col: string, title: string, values: (string | { formula: string })[]) => {
    l.getCell(`${col}1`).value = title;
    values.forEach((v, i) => (l.getCell(`${col}${i + 2}`).value = v));
    return range(LISTS, col, 2, values.length + 1);
  };
  const refs = {
    items: range(TARIFF, "A", 2, lists.catalog.length + 1),
    urgency: range(TARIFF, "K", 2, lists.urgency.length + 1),
    factors: `'${TARIFF}'!$H:$I`,
    tariff: `'${TARIFF}'!$A:$E`,
    urgencyTable: `'${TARIFF}'!$K:$M`,
    statuses: put("A", "Estados", Object.values(STATUS_LABEL)),
    methods: put("B", "Medios", Object.values(METHOD_LABEL)),
    types: put("C", "Tipos", [...PAYMENT_TYPES]),
    people: put("D", "Personas", lists.people.length ? lists.people : [""]),
    yesNo: put("E", "Sí o no", ["Sí", "No"]),
    codes: "",
    clients: "",
  };
  // Trabajos con nombre legible («PA26-001 · Andrea Quispe · Panel de terreno»): en la contingencia salen de
  // Cálculos (copia del sistema y lo nuevo); la importación se queda con el código de la izquierda.
  const calc = `'${CALC}'`;
  const label = (r: number) => ({ formula: `IF(${calc}!$A$${r}="","",${calc}!$A$${r}&" · "&${calc}!$B$${r}&IF(${calc}!$D$${r}="",""," · "&LEFT(${calc}!$D$${r},28)))` });
  refs.codes = put("F", "Trabajos", extra.calcRows ? Array.from({ length: extra.calcRows }, (_, i) => label(i + 2)) : lists.openJobs);
  const newClients = extra.clients
    ? Array.from({ length: SPARE }, (_, i) => ({ formula: `IF('${CONTINGENCY.clients}'!B${i + 2}="","",'${CONTINGENCY.clients}'!A${i + 2}&" · "&'${CONTINGENCY.clients}'!B${i + 2})` }))
    : [];
  refs.clients = put("G", "Clientes", [...lists.clients.map((c) => `${c.name} · ${c.whatsapp}`), ...newClients]);
  return refs;
}

/** Atrasado (fecha pasada y estado que depende del estudio) en rojo suave; Finalizado y Cancelado apagados. */
function statusShading(ws: ExcelJS.Worksheet, cols: Col[], last: number, due: string, status: string) {
  const ref = `A2:${ws.getColumn(cols.length).letter}${last}`;
  ws.addConditionalFormatting({
    ref,
    rules: [
      { type: "expression", priority: 1, formulae: [`AND($A2<>"",OR($${status}2="Finalizado",$${status}2="Cancelado"))`], style: { font: { color: { argb: MUTED } } } },
      {
        type: "expression",
        priority: 2,
        formulae: [`AND($A2<>"",ISNUMBER($${due}2),$${due}2<NOW(),OR($${status}2="Confirmado",$${status}2="En proceso",$${status}2="Correcciones"))`],
        style: { fill: { type: "pattern", pattern: "solid", bgColor: { argb: LATE_FILL } }, font: { color: { argb: LATE_INK } } },
      },
    ],
  });
}

/** Sumas de pagos de un código: pagos y adelantos suman, devoluciones restan. */
const paid = (sheetName: string, code: string, amountCol: string, typeCol: string, codeCol = "A") =>
  `SUMIFS('${sheetName}'!$${amountCol}:$${amountCol},'${sheetName}'!$${codeCol}:$${codeCol},${code},'${sheetName}'!$${typeCol}:$${typeCol},"<>Devolución")-SUMIFS('${sheetName}'!$${amountCol}:$${amountCol},'${sheetName}'!$${codeCol}:$${codeCol},${code},'${sheetName}'!$${typeCol}:$${typeCol},"Devolución")`;

/* ---------- Exportar, respaldo y plantilla ---------- */

export type ExportData = {
  clients: Value[][];
  jobs: Value[][];
  payments: Value[][];
};

const CLIENT_COLS: Col[] = [
  { header: "Nombre", width: 26 },
  { header: "WhatsApp", width: 14, fmt: "text" },
  { header: "Universidad", width: 14 },
  { header: "Carrera", width: 16 },
  { header: "Ciclo", width: 7, fmt: "int" },
  { header: "Cómo llegó", width: 14 },
  { header: "Software", width: 12 },
  { header: "Versión", width: 9 },
  { header: "Formato habitual", width: 12 },
  { header: "Observaciones", width: 34, fmt: "wrap" },
];
const JOB_COLS: Col[] = [
  { header: "Código", width: 11 },
  { header: "WhatsApp del cliente", width: 14, fmt: "text" },
  { header: "Cliente", width: 22, note: "Solo para leer: la importación usa el WhatsApp." },
  { header: "Ítems", width: 22, note: "Códigos del tarifario separados por coma. «x2» indica la cantidad. Ejemplo: PL-02 x2, PL-06." },
  { header: "Ciclo", width: 7, fmt: "int" },
  { header: "Curso", width: 18 },
  { header: "Profesor", width: 14 },
  { header: "Sección", width: 8 },
  { header: "Ciclo académico", width: 10 },
  { header: "Descripción", width: 34, fmt: "wrap" },
  { header: "Fecha de entrega", width: 17, fmt: "datetime" },
  { header: "Urgencia", width: 10 },
  { header: "Precio", width: 12, fmt: "money" },
  { header: "Responsable", width: 16 },
  { header: "Estado", width: 15 },
  { header: "Relacionado con", width: 11 },
  { header: "Correcciones", width: 8, fmt: "int" },
  // Para que un respaldo se restaure completo: quién hizo cada ítem, universidad, motivo y notas.
  { header: "Ítems hechos", width: 24, fmt: "wrap", note: "Ítems terminados y quién los hizo. Ejemplo: PL-02 · Ana Torres; PL-06 · Carla Díaz." },
  { header: "Universidad", width: 12 },
  { header: "Motivo de cancelación", width: 22, fmt: "wrap" },
  { header: "Notas", width: 30, fmt: "wrap", note: "Notas del trabajo separadas por « | »." },
];
const PAYMENT_COLS: Col[] = [
  { header: "Código del trabajo", width: 12 },
  { header: "Tipo", width: 12 },
  { header: "Monto", width: 12, fmt: "money" },
  { header: "Fecha", width: 12, fmt: "date" },
  { header: "Medio", width: 14 },
  { header: "Número de operación", width: 14, fmt: "text" },
  { header: "Motivo", width: 26, fmt: "wrap" },
  { header: "Registrado por", width: 16 },
];

function intro(wb: ExcelJS.Workbook, title: string, lines: string[]) {
  const ws = wb.addWorksheet(CONTINGENCY.codes, { views: [{ showGridLines: false }] });
  ws.columns = [{ width: 4 }, { width: 30 }, { width: 12 }, { width: 22 }, { width: 22 }];
  ws.getCell("B2").value = title;
  ws.getCell("B2").font = { bold: true, size: 16 };
  let r = 4;
  for (const line of lines) {
    const step = /^(\d+)\. (.*)$/.exec(line);
    if (step) {
      ws.getCell(`A${r}`).value = Number(step[1]);
      ws.getCell(`A${r}`).font = { bold: true };
      ws.getCell(`A${r}`).alignment = { vertical: "top" };
    }
    ws.mergeCells(`B${r}:E${r}`);
    ws.getCell(`B${r}`).value = step ? step[2] : line;
    ws.getCell(`B${r}`).alignment = { wrapText: true, vertical: "top" };
    ws.getRow(r).height = Math.max(20, Math.ceil((step ? step[2] : line).length / 80) * 16 + 4);
    r++;
  }
  return { ws, next: r + 1 };
}

/** RF-27 y RF-32: una hoja por tabla (solo las pedidas), con desplegables y el tarifario si hay listas. */
export async function buildDataWorkbook(
  data: Partial<ExportData> & { history?: Value[][] },
  opts: { lists?: SheetLists; intro?: { title: string; lines: string[] } } = {},
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Gestión de pedidos";
  wb.calcProperties = { fullCalcOnLoad: true };
  if (opts.intro) intro(wb, opts.intro.title, opts.intro.lines);
  const lists = opts.lists;

  if (data.clients) {
    const ws = sheet(wb, "Clientes", CLIENT_COLS);
    fill(ws, CLIENT_COLS, data.clients);
    const last = data.clients.length + 1 + (lists ? SPARE : 0);
    if (lists) validate(ws, "E", last, { whole: [1, 10] });
    finish(ws, CLIENT_COLS, data.clients.length + 1);
  }

  const jobsSheet = data.jobs ? sheet(wb, "Trabajos", lists && data.payments ? [...JOB_COLS, { header: "Pagado", width: 12, fmt: "money", calc: true }, { header: "Pendiente", width: 12, fmt: "money", calc: true }] : JOB_COLS) : null;
  const paySheet = data.payments ? sheet(wb, "Pagos", PAYMENT_COLS) : null;
  if (paySheet) fill(paySheet, PAYMENT_COLS, data.payments!);

  const refs = lists ? await addReference(wb, lists) : null;

  if (jobsSheet && data.jobs) {
    const cols = lists && data.payments ? [...JOB_COLS, { header: "Pagado", width: 12 }, { header: "Pendiente", width: 12 }] : JOB_COLS;
    fill(jobsSheet, JOB_COLS, data.jobs);
    const filled = data.jobs.length + 1;
    const last = filled + (lists ? SPARE : 0);
    if (refs) {
      const L = (h: string) => letter(jobsSheet, h);
      validate(jobsSheet, L("Ciclo"), last, { whole: [1, 10] });
      validate(jobsSheet, L("Urgencia"), last, { list: refs.urgency });
      validate(jobsSheet, L("Estado"), last, { list: refs.statuses });
      validate(jobsSheet, L("Responsable"), last, { list: refs.people, strict: false, error: "No está en Producción ni en externos. Revisa el nombre." });
      validate(jobsSheet, L("Precio"), last, { positive: true });
      if (data.payments) {
        const price = L("Precio");
        const status = L("Estado");
        formulas(jobsSheet, L("Pagado"), filled, (r) => `IF($A${r}="","",${paid("Pagos", `$A${r}`, "C", "B")})`);
        formulas(jobsSheet, L("Pendiente"), filled, (r) => `IF($A${r}="","",IF($${status}${r}="Cancelado",0,MAX(0,N($${price}${r})-N($${L("Pagado")}${r}))))`);
      }
      statusShading(jobsSheet, cols, last, L("Fecha de entrega"), L("Estado"));
    }
    finish(jobsSheet, cols, filled);
  }

  if (paySheet && data.payments) {
    const last = data.payments.length + 1 + (refs ? SPARE : 0);
    if (refs) {
      validate(paySheet, "B", last, { list: refs.types });
      validate(paySheet, "C", last, { positive: true });
      validate(paySheet, "E", last, { list: refs.methods });
      validate(paySheet, "H", last, { list: refs.people, strict: false, error: "No está en la lista del equipo. Revisa el nombre." });
    }
    finish(paySheet, PAYMENT_COLS, data.payments.length + 1);
  }

  if (data.history) {
    const cols: Col[] = [
      { header: "Fecha y hora", width: 17, fmt: "datetime" },
      { header: "Quién", width: 16 },
      { header: "Trabajo", width: 11 },
      { header: "Qué", width: 12 },
      { header: "Acción", width: 12 },
      { header: "Detalle", width: 60, fmt: "wrap" },
    ];
    const ws = sheet(wb, "Historial", cols);
    fill(ws, cols, data.history);
    finish(ws, cols, data.history.length + 1);
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** Plantilla vacía para la carga inicial (RF-28). */
export async function buildTemplateWorkbook(lists?: SheetLists): Promise<Buffer> {
  return buildDataWorkbook(
    {
      clients: [["Lucía Huamán", "987 654 321", "UPC", "Arquitectura", "7", "Instagram", "AutoCAD", "2024", "A3", "Paga por Yape"]],
      jobs: [["", "987 654 321", "Lucía Huamán", "PL-02 x2, PL-06", 7, "Taller 5", "Arq. Ramos", "B", "", "Planos de vivienda", "2026-12-05 18:00", "Normal", "", "", "Confirmado", "", 0]],
      payments: [],
    },
    { lists },
  );
}

/* ---------- Planilla de contingencia (RF-33, sección 7.3) ---------- */

/** RF-33: plantilla inicial y pestañas de consulta de la hoja compartida. */
export async function buildContingencyTemplate(info: {
  year: number;
  lastSeq: number;
  types: { name: string; prefix: string; lastCode: string | null; nextCode: string }[];
  updatedAt: string;
  lists: SheetLists;
  snapshot?: ContingencySnapshot;
}) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Gestión de pedidos";
  wb.calcProperties = { fullCalcOnLoad: true };
  const last = SPARE + 1;
  const snapshot = info.snapshot ?? { jobs: [], items: [], payments: [], imported: [] };

  // Panel y Ficha van primero: es lo que se abre al entrar.
  const panelWs = wb.addWorksheet(PANEL, { views: [{ showGridLines: false }] });
  const fichaWs = wb.addWorksheet(FICHA, { views: [{ showGridLines: false }] });
  const registrarWs = wb.addWorksheet(REGISTRAR, { views: [{ showGridLines: false }] });

  const { ws: how, next } = intro(wb, "Planilla de contingencia", [
    `Actualizada: ${info.updatedAt}. Úsala solo si el sistema está caído.`,
    "1. Empieza por «Panel»: atrasados, entregas de la semana, lo que falta cobrar, los cobros del día, la carga de cada responsable y lo que está por tomar. Se recalcula solo con lo que se anote.",
    "2. Un trabajo nuevo se anota en «Registrar trabajo» (también en el celular). Con el menú «Trampil» (arriba, junto a Ayuda) se trabaja como en la app: Nuevo trabajo, Cambiar estado (Tomar pedido, Marcar terminado, Finalizar…), Registrar pago o devolución y Marcar ítems hechos. Todo es con listas y el código sale solo. La primera vez elige «Quién soy».",
    "3. En «Ficha» eliges el trabajo y ves todo: cliente y WhatsApp, estado, fechas, ítems, pagos y lo pendiente. Usa las casillas para cambiar de estado o guardar un pago y elige Sí para completar un ítem.",
    "4. Todo lo que hace el menú queda como filas al final de las hojas del equipo (Trabajos nuevos, Ítems, Cambios de estado, Ítems hechos, Pagos). También se pueden escribir a mano.",
    "5. A mano: cliente nuevo en «Clientes nuevos»; trabajo nuevo en «Trabajos nuevos» con el siguiente código de la tabla de abajo y sus ítems en «Ítems», uno por fila.",
    "6. Usa «Registrar pago» para los cobros. Elige 50 %, Todo o Personalizado. «Otro monto» tiene prioridad. Al crear un trabajo confirmado, «Guardar trabajo» guarda también su adelanto.",
    "7. Cada formulario es compartido. Antes de editar, comprueba que nadie más esté completando esa misma pestaña.",
    "8. No borres ni reordenes filas. El administrador importa desde Datos → Contingencia → Importar cambios. Corrige lo ya importado en la app.",
    "«Trabajos del sistema», «Ítems del sistema» y «Pagos del sistema» son la copia de lo que estaba abierto o por cobrar en el último respaldo: solo se leen. Para lo anterior, abre el último «Respaldo» de esta carpeta. Las columnas grises se calculan solas.",
  ]);
  how.getCell(`B${next}`).value = `Último número usado en ${info.year}: ${info.lastSeq}. El número es compartido por todos los tipos: sigue desde el siguiente.`;
  how.mergeCells(`B${next}:E${next}`);
  const head = how.getRow(next + 2);
  head.values = ["", "Tipo de servicio", "Prefijo", "Último código usado", "Siguiente código"];
  for (let c = 2; c <= 5; c++) {
    head.getCell(c).font = { bold: true, color: { argb: "FFFFFFFF" } };
    head.getCell(c).fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEAD } };
  }
  info.types.forEach((t, i) => (how.getRow(next + 3 + i).values = ["", t.name, t.prefix, t.lastCode ?? "—", t.nextCode]));

  // Hojas en el orden en que se usan; el tarifario y las listas al final.
  const clientCols: Col[] = [
    { header: "Nombre", width: 26 },
    { header: "WhatsApp", width: 14, fmt: "text", note: "9 dígitos, por ejemplo 987 654 321." },
    { header: "Universidad", width: 14 },
    { header: "Carrera", width: 16 },
    { header: "Ciclo", width: 7, fmt: "int" },
    { header: "Cómo llegó", width: 16 },
  ];
  const clientsWs = sheet(wb, CONTINGENCY.clients, clientCols);

  const jobCols: Col[] = [
    { header: "Código", width: 11, note: "El siguiente código de la hoja «Cómo usar» (por ejemplo PL26-015)." },
    { header: "WhatsApp del cliente", width: 30, note: "Elige al cliente. Si es nuevo, anótalo antes en «Clientes nuevos» y aparecerá aquí." },
    { header: "Descripción", width: 32, fmt: "wrap" },
    { header: "Ciclo", width: 7, fmt: "int", note: "Ciclo del cliente (1 a 10). Cambia el precio de los ítems «× ciclo»." },
    { header: "Curso", width: 16 },
    { header: "Profesor", width: 14 },
    { header: "Sección", width: 8 },
    { header: "Fecha de entrega", width: 17, fmt: "datetime", note: "Día y hora, por ejemplo 21/12/2026 18:00." },
    { header: "Urgencia", width: 10 },
    { header: "Responsable", width: 16 },
    { header: "Relacionado con", width: 11, note: "Código del trabajo original, si es una corrección o continuación." },
    { header: "Subtotal ítems", width: 12, fmt: "money", calc: true, note: "Suma de sus filas en «Ítems»." },
    { header: "Recargo", width: 10, fmt: "money", calc: true, note: "Recargo por urgencia del tarifario." },
    { header: "Adicional", width: 10, fmt: "money", note: "Monto extra por complejidad, si lo hay." },
    { header: "Total", width: 12, fmt: "money", calc: true },
    { header: "Precio final", width: 12, fmt: "money", note: "Solo si acordaron otro precio. Si lo dejas vacío, vale el Total." },
    { header: "Pagado", width: 11, fmt: "money", calc: true, note: "Suma de «Pagos» de este código (las devoluciones restan)." },
    { header: "Pendiente", width: 11, fmt: "money", calc: true },
    { header: "Finalizado o cancelado", width: 12, calc: true, note: "Sale de «Cambios de estado»." },
  ];
  const jobsWs = sheet(wb, CONTINGENCY.jobs, jobCols);

  const itemCols: Col[] = [
    { header: "Código del trabajo", width: 12, note: "Elige un código de «Trabajos nuevos»." },
    { header: "Ítem", width: 46, note: "Escribe el código (por ejemplo PL-02) para filtrar la lista." },
    { header: "Cantidad", width: 9, fmt: "int", note: "Vacío cuenta como 1." },
    { header: "Precio unitario", width: 12, fmt: "money", calc: true },
    { header: "Factor de ciclo", width: 10, calc: true, note: "1 si el ítem es de precio fijo." },
    { header: "Subtotal", width: 12, fmt: "money", calc: true },
    { header: "Hecho", width: 8 },
    { header: "Quién", width: 16 },
  ];
  const itemsWs = sheet(wb, CONTINGENCY.items, itemCols);

  const statusCols: Col[] = [
    { header: "Código", width: 30, note: "Elige el trabajo en la lista: sale con el cliente y la descripción." },
    { header: "Nuevo estado", width: 22 },
    { header: "Fecha y hora", width: 17, fmt: "datetime" },
    { header: "Quién", width: 16 },
  ];
  const statusWs = sheet(wb, CONTINGENCY.statuses, statusCols);

  const doneCols: Col[] = [
    { header: "Código", width: 30, note: "Elige el trabajo del sistema." },
    { header: "Ítem", width: 46, note: "El ítem tal como sale en la Ficha." },
    { header: "Quién", width: 16 },
    { header: "Fecha y hora", width: 17, fmt: "datetime" },
  ];
  const doneWs = sheet(wb, CONTINGENCY.done, doneCols);

  const payCols: Col[] = [
    { header: "Código del trabajo", width: 30, note: "Elige el trabajo en la lista: sale con el cliente y la descripción." },
    { header: "Tipo", width: 12 },
    { header: "Monto", width: 11, fmt: "money" },
    { header: "Fecha", width: 12, fmt: "date" },
    { header: "Medio", width: 14 },
    { header: "Número de operación", width: 14, fmt: "text" },
    { header: "Quién lo registró", width: 16 },
  ];
  const payWs = sheet(wb, CONTINGENCY.payments, payCols);

  // Copia de lo abierto o por cobrar en el sistema: el Panel y la Ficha la suman a lo anotado.
  const snapJobCols: Col[] = [
    { header: "Código", width: 11 },
    { header: "Cliente", width: 24 },
    { header: "WhatsApp", width: 14, fmt: "text" },
    { header: "Descripción", width: 32, fmt: "wrap" },
    { header: "Fecha de entrega", width: 17, fmt: "datetime" },
    { header: "Urgencia", width: 10 },
    { header: "Responsable", width: 16 },
    { header: "Estado", width: 16 },
    { header: "Total", width: 12, fmt: "money" },
    { header: "Pagado", width: 12, fmt: "money" },
    { header: "Pendiente", width: 12, fmt: "money" },
    { header: "Correcciones", width: 9, fmt: "int" },
    { header: "Notas", width: 40, fmt: "wrap" },
  ];
  const snapJobs = sheet(wb, SNAPSHOT.jobs, snapJobCols);
  fill(snapJobs, snapJobCols, snapshot.jobs.map((j) => [j.code, j.client, j.whatsapp, j.title, j.due, j.urgency, j.responsible, j.status, j.total, j.paid, j.pending, j.corrections, j.notes]));
  statusShading(snapJobs, snapJobCols, snapshot.jobs.length + 1, "E", "H");
  finish(snapJobs, snapJobCols, snapshot.jobs.length + 1);
  const snapItemCols: Col[] = [
    { header: "Código", width: 11 },
    { header: "Ítem", width: 46 },
    { header: "Cantidad", width: 9, fmt: "int" },
    { header: "Subtotal", width: 12, fmt: "money" },
    { header: "Hecho", width: 8 },
    { header: "Quién", width: 16 },
  ];
  const snapItems = sheet(wb, SNAPSHOT.items, snapItemCols);
  fill(snapItems, snapItemCols, snapshot.items.map((x) => [x.code, x.item, x.quantity, x.amount, x.done ? "Sí" : "No", x.who]));
  finish(snapItems, snapItemCols, snapshot.items.length + 1);
  const snapPayCols: Col[] = [
    { header: "Código del trabajo", width: 12 },
    { header: "Tipo", width: 12 },
    { header: "Monto", width: 12, fmt: "money" },
    { header: "Fecha", width: 12, fmt: "date" },
    { header: "Medio", width: 14 },
    { header: "Número de operación", width: 14, fmt: "text" },
  ];
  const snapPays = sheet(wb, SNAPSHOT.payments, snapPayCols);
  fill(snapPays, snapPayCols, snapshot.payments.map((p) => [p.code, p.type, p.amount, p.date, p.method, p.operation]));
  finish(snapPays, snapPayCols, snapshot.payments.length + 1);
  for (const ws of [snapJobs, snapItems, snapPays]) await ws.protect("", { selectLockedCells: true, selectUnlockedCells: true, autoFilter: true, sort: true });

  const clientsRefCols: Col[] = [
    { header: "Nombre", width: 26 },
    { header: "WhatsApp", width: 14, fmt: "text" },
    { header: "Universidad", width: 14 },
    { header: "Carrera", width: 18 },
  ];
  const known = sheet(wb, "Clientes registrados", clientsRefCols);
  fill(known, clientsRefCols, info.lists.clients.map((c) => [c.name, c.whatsapp, c.university, c.career]));
  finish(known, clientsRefCols, info.lists.clients.length + 1);
  await known.protect("", { selectLockedCells: true, selectUnlockedCells: true, autoFilter: true, sort: true });

  const refs = await addReference(wb, info.lists, { codes: "fresh", clients: "fresh", calcRows: snapshot.jobs.length + SPARE });
  const people = { list: refs.people, strict: false, error: "No está en la lista del equipo. Revisa el nombre." } as const;

  validate(clientsWs, "E", last, { whole: [1, 10] });
  finish(clientsWs, clientCols, last);

  const J = (h: string) => letter(jobsWs, h);
  validate(jobsWs, J("WhatsApp del cliente"), last, { list: refs.clients, strict: false, error: "No está en la lista. Si es un cliente nuevo, anótalo primero en «Clientes nuevos»." });
  validate(jobsWs, J("Ciclo"), last, { whole: [1, 10] });
  validate(jobsWs, J("Urgencia"), last, { list: refs.urgency });
  validate(jobsWs, J("Responsable"), last, people);
  validate(jobsWs, J("Relacionado con"), last, { list: refs.codes, strict: false, error: "No es un código conocido. Revísalo." });
  for (const h of ["Adicional", "Precio final"]) validate(jobsWs, J(h), last, { positive: true });
  const it = `'${CONTINGENCY.items}'`;
  const ch = `'${CONTINGENCY.statuses}'`;
  formulas(jobsWs, J("Subtotal ítems"), last, (r) => `IF($A${r}="","",SUMIF(${it}!$A:$A,$A${r},${it}!$F:$F))`);
  formulas(jobsWs, J("Recargo"), last, (r) => `IF($A${r}="","",ROUND(N($${J("Subtotal ítems")}${r})*IFERROR(VLOOKUP($${J("Urgencia")}${r},${refs.urgencyTable},2,FALSE),0)/100,2))`);
  formulas(jobsWs, J("Total"), last, (r) => `IF($A${r}="","",N($${J("Subtotal ítems")}${r})+N($${J("Recargo")}${r})+N($${J("Adicional")}${r}))`);
  formulas(jobsWs, J("Pagado"), last, (r) => `IF($A${r}="","",${paid(CONTINGENCY.payments, `$A${r}`, "C", "B")})`);
  formulas(jobsWs, J("Pendiente"), last, (r) => `IF($A${r}="","",IF($${J("Precio final")}${r}<>"",N($${J("Precio final")}${r}),N($${J("Total")}${r}))-N($${J("Pagado")}${r}))`);
  formulas(jobsWs, J("Finalizado o cancelado"), last, (r) => `IF($A${r}="","",IF(COUNTIFS(${ch}!$A:$A,$A${r},${ch}!$B:$B,"Finalizado")+COUNTIFS(${ch}!$A:$A,$A${r},${ch}!$B:$B,"Cancelado")>0,"Sí","No"))`);
  const due = J("Fecha de entrega");
  const closed = J("Finalizado o cancelado");
  jobsWs.addConditionalFormatting({
    ref: `A2:${jobsWs.getColumn(jobCols.length).letter}${last}`,
    rules: [
      { type: "expression", priority: 1, formulae: [`AND($A2<>"",$${closed}2="Sí")`], style: { font: { color: { argb: MUTED } } } },
      { type: "expression", priority: 2, formulae: [`AND($A2<>"",ISNUMBER($${due}2),$${due}2<NOW(),$${closed}2="No")`], style: { fill: { type: "pattern", pattern: "solid", bgColor: { argb: LATE_FILL } }, font: { color: { argb: LATE_INK } } } },
    ],
  });
  finish(jobsWs, jobCols, last);

  const jobsCycle = jobsWs.getColumn(J("Ciclo")).number;
  validate(itemsWs, "A", last, { list: range(CONTINGENCY.jobs, "A", 2, last), strict: false, error: "Ese código no está en «Trabajos nuevos»." });
  validate(itemsWs, "B", last, { list: refs.items, error: "Elige un ítem del tarifario." });
  validate(itemsWs, "C", last, { whole: [1, 999], error: "Una cantidad entera, 1 o más." });
  validate(itemsWs, "G", last, { list: refs.yesNo });
  validate(itemsWs, "H", last, people);
  formulas(itemsWs, "D", last, (r) => `IF($B${r}="","",IFERROR(VLOOKUP($B${r},${refs.tariff},4,FALSE),""))`);
  formulas(itemsWs, "E", last, (r) => `IF($B${r}="","",IF(IFERROR(VLOOKUP($B${r},${refs.tariff},5,FALSE),"")="× ciclo",IFERROR(VLOOKUP(VLOOKUP($A${r},'${CONTINGENCY.jobs}'!$A:$${jobsWs.getColumn(jobsCycle).letter},${jobsCycle},FALSE),${refs.factors},2,FALSE),1),1))`);
  itemsWs.getColumn("E").numFmt = "0.00";
  formulas(itemsWs, "F", last, (r) => `IF(OR($B${r}="",$D${r}=""),"",ROUND($D${r}*IF(N($C${r})>0,$C${r},1)*$E${r},2))`);
  finish(itemsWs, itemCols, last);

  validate(statusWs, "A", last, { list: refs.codes, strict: false, error: "No es un código conocido. Revísalo." });
  validate(statusWs, "B", last, { list: refs.statuses });
  validate(statusWs, "D", last, people);
  finish(statusWs, statusCols, last);

  validate(doneWs, "A", last, { list: refs.codes, strict: false, error: "No es un trabajo conocido. Revísalo." });
  validate(doneWs, "B", last, { list: refs.items, strict: false, error: "Elige el ítem como sale en la Ficha." });
  validate(doneWs, "C", last, people);
  finish(doneWs, doneCols, last);

  validate(payWs, "A", last, { list: refs.codes, strict: false, error: "No es un código conocido. Revísalo." });
  validate(payWs, "B", last, { list: refs.types });
  validate(payWs, "C", last, { positive: true });
  validate(payWs, "E", last, { list: refs.methods });
  validate(payWs, "G", last, people);
  finish(payWs, payCols, last);

  const calcWs = wb.addWorksheet(CALC, { state: "hidden" });
  const ctx = {
    spare: SPARE,
    updatedAt: info.updatedAt,
    snapshot,
    people: info.lists.people,
    methods: Object.values(METHOD_LABEL),
    urgencies: info.lists.urgency.map((u) => u.label),
    refs: {
      people: refs.people, codes: refs.codes, yesNo: refs.yesNo, methods: refs.methods, types: refs.types,
      items: refs.items, clients: refs.clients, urgency: refs.urgency, tariff: refs.tariff, factors: refs.factors, urgencyTable: refs.urgencyTable,
    },
    tabs: { clients: CONTINGENCY.clients, jobs: CONTINGENCY.jobs, items: CONTINGENCY.items, statuses: CONTINGENCY.statuses, payments: CONTINGENCY.payments, done: CONTINGENCY.done, how: CONTINGENCY.codes },
    jobCols: {
      code: J("Código"), whatsapp: J("WhatsApp del cliente"), title: J("Descripción"), due: J("Fecha de entrega"), urgency: J("Urgencia"),
      responsible: J("Responsable"), total: J("Total"), finalPrice: J("Precio final"),
    },
  };
  buildCalc(calcWs, ctx);
  buildPanel(panelWs, ctx);
  buildFicha(fichaWs, ctx);
  buildRegistrar(registrarWs, ctx);
  // Campos del equipo y tema compartido. El resto se calcula o se rellena desde la app.
  for (const [ws, inputs] of [[panelWs, ["M2"]], [fichaWs, FICHA_INPUTS], [registrarWs, REGISTRAR_INPUTS]] as const) {
    for (const ref of inputs) {
      const [a, b = a] = ref.split(":");
      const [from, to] = [ws.getCell(a), ws.getCell(b)];
      for (let r = Number(from.row); r <= Number(to.row); r++) for (let c = Number(from.col); c <= Number(to.col); c++) ws.getCell(r, c).protection = { locked: false };
    }
  }
  for (const ws of [panelWs, fichaWs, registrarWs, how, calcWs]) await ws.protect("", { selectLockedCells: true, selectUnlockedCells: true });
  // Solo se ven Panel, Ficha y Registrar trabajo: lo demás se anota con el menú Trampil y la Ficha.
  wb.eachSheet((ws) => { if (ws !== panelWs && ws !== fichaWs && ws !== registrarWs) ws.state = "hidden"; });

  return wb;
}

// Solo las pestañas generadas. Las entradas del equipo ni se leen ni se
// reenvían, incluso si se escriben mientras se ejecuta el respaldo. Tarifario,
// Listas y Clientes registrados conservan su pestaña (las hojas del equipo las
// usan); Panel, Ficha, Cómo usar, la copia del sistema y Cálculos se rehacen.
export function referenceRequests(wb: ExcelJS.Workbook, grids: import("./drive").SheetGrid[]) {
  const requests: unknown[] = regeneratedRequests(wb, grids, { how: CONTINGENCY.codes, payments: CONTINGENCY.payments, once: [{ title: CONTINGENCY.done, after: CONTINGENCY.statuses }] });
  for (const title of [TARIFF, LISTS, "Clientes registrados"]) {
    const grid = grids.find(g => g.title === title);
    const ws = wb.getWorksheet(title);
    if (!grid?.gridProperties || !ws) throw new Error("Falta una pestaña de consulta");
    const { sheetId, gridProperties } = grid;
    const width = ws.columnCount;
    const height = ws.rowCount;
    for (const [dimension, length] of [["ROWS", height - gridProperties.rowCount], ["COLUMNS", width - gridProperties.columnCount]] as const) {
      if (length > 0) requests.push({ appendDimension: { sheetId, dimension, length } });
    }
    const rows = Array.from({ length: height }, (_, r) => ({
      values: Array.from({ length: width }, (_, c) => {
        const cell = ws.getCell(r + 1, c + 1);
        if (cell.isMerged && cell.master.address !== cell.address) return {};
        const value = cell.value;
        if (value == null) return {};
        if (typeof value === "number") return { userEnteredValue: { numberValue: value } };
        if (cell.formula) return { userEnteredValue: { formulaValue: "=" + cell.formula } };
        return { userEnteredValue: { stringValue: cell.text } };
      }),
    }));
    requests.push({ updateCells: {
      range: { sheetId, startRowIndex: 0, startColumnIndex: 0, endColumnIndex: width },
      rows, fields: "userEnteredValue",
    } });
  }
  return requests;
}


/* ---------- Lectura ---------- */

function cellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) {
    // Una fórmula vacía con formato de fecha llega como fecha inválida (p. ej. la Ficha sin trabajo elegido).
    if (Number.isNaN(value.getTime())) return "";
    // Las fechas llegan como medianoche UTC; si traen hora, se conserva.
    const iso = value.toISOString();
    return iso.endsWith("T00:00:00.000Z") ? iso.slice(0, 10) : iso.slice(0, 16).replace("T", " ");
  }
  if (typeof value === "object") {
    if ("formula" in value || "sharedFormula" in value) return "result" in value ? cellText(value.result as ExcelJS.CellValue) : "";
    if ("result" in value) return cellText(value.result as ExcelJS.CellValue);
    if ("richText" in value) return value.richText.map((t) => t.text).join("");
    if ("text" in value) return String(value.text);
    if ("error" in value) return "";
  }
  return String(value).trim();
}

/** Lee cada hoja como filas { encabezado: texto }. Ignora filas vacías. */
export async function readWorkbook(data: Buffer, headerRow: Record<string, number> = {}) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(data as unknown as ArrayBuffer);
  const sheets: Record<string, { rows: { line: number; values: SheetRow }[] }> = {};
  wb.eachSheet((ws) => {
    const hr = headerRow[ws.name] ?? 1;
    const headers: string[] = [];
    ws.getRow(hr).eachCell({ includeEmpty: true }, (cell, col) => {
      headers[col] = cellText(cell.value);
    });
    const rows: { line: number; values: SheetRow }[] = [];
    ws.eachRow((row, line) => {
      if (line <= hr) return;
      const values: SheetRow = {};
      let any = false;
      row.eachCell({ includeEmpty: true }, (cell, col) => {
        const h = headers[col];
        if (!h) return;
        const t = cellText(cell.value);
        // Las columnas calculadas no cuentan para saber si alguien escribió en la fila.
        if (t && !(typeof cell.value === "object" && cell.value && ("formula" in cell.value || "sharedFormula" in cell.value))) any = true;
        values[h] = t;
      });
      if (any) rows.push({ line, values });
    });
    sheets[ws.name] = { rows };
  });
  return sheets;
}
