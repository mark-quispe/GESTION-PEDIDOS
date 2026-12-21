import "server-only";
import type ExcelJS from "exceljs";
import { C, expressions, finishDesign, surface } from "./sheets-design";

/**
 * Panel, Ficha y cálculos de la planilla de contingencia: con ellos se trabaja
 * solo en la hoja mientras el sistema está caído. Se regeneran en cada respaldo
 * (nadie escribe en ellos) y la importación los ignora.
 *
 * Las fórmulas no usan matrices dinámicas (FILTER, SORT): las listas salen de
 * rangos ordenados con COUNTIFS e INDEX/MATCH, que valen igual en Google Sheets,
 * Excel 365, Excel antiguo y LibreOffice.
 */

export const PANEL = "Panel";
export const FICHA = "Ficha";
export const CALC = "Cálculos";
export const SNAPSHOT = { jobs: "Trabajos del sistema", items: "Ítems del sistema", payments: "Pagos del sistema" } as const;

/** Lo que había en el sistema al hacer el respaldo: trabajos abiertos o por cobrar, sus ítems y pagos. */
export type ContingencySnapshot = {
  jobs: { code: string; client: string; whatsapp: string; title: string; due: string | null; urgency: string; responsible: string | null; status: string; total: number; paid: number; pending: number; corrections: number; notes: string | null }[];
  items: { code: string; item: string; quantity: number; amount: number; done: boolean; who: string | null }[];
  payments: { code: string; type: string; amount: number; date: string; method: string; operation: string | null }[];
  /** Filas de la planilla ya importadas («Pagos:12»): ya están en la copia del sistema y no se cuentan dos veces. */
  imported: string[];
};

export type PanelContext = {
  spare: number;
  updatedAt: string;
  snapshot: ContingencySnapshot;
  people: string[];
  methods: string[];
  urgencies: string[];
  tabs: { clients: string; jobs: string; items: string; statuses: string; payments: string; done: string; how: string };
  /** Rangos de Listas para los desplegables de la Ficha. */
  refs: { people: string; codes: string; yesNo: string; methods: string; types: string; items: string; clients: string; urgency: string; tariff: string; factors: string; urgencyTable: string };
  /** Letras de las columnas de «Trabajos nuevos». */
  jobCols: { code: string; whatsapp: string; title: string; due: string; urgency: string; responsible: string; total: string; finalPrice: string };
};

/* ---------- Estilo ---------- */

const MONEY = '"S/" #,##0.00';
const DUE = "dd/mm hh:mm";

type Style = { fill?: string; color?: string; bold?: boolean; size?: number; italic?: boolean; align?: "left" | "center" | "right"; valign?: "top" | "middle" | "bottom"; wrap?: boolean; fmt?: string; line?: boolean; box?: boolean };
type Val = boolean | string | number | { formula: string } | { text: string; hyperlink: string } | null;

function put(ws: ExcelJS.Worksheet, addr: string, value: Val, st: Style = {}) {
  const cell = ws.getCell(addr);
  if (value !== null) cell.value = value as ExcelJS.CellValue;
  cell.font = { name: "Arial", size: st.size ?? 10, bold: st.bold, italic: st.italic, color: { argb: st.color ?? C.ink } };
  if (st.fill) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: st.fill } };
  cell.alignment = { horizontal: st.align ?? "left", vertical: st.valign ?? "middle", wrapText: st.wrap };
  if (st.fmt) cell.numFmt = st.fmt;
  if (st.line) cell.border = { bottom: { style: "thin", color: { argb: C.line } } };
  // Casilla que se elige o escribe: borde en los cuatro lados (lo calculado no lleva borde).
  if (st.box) {
    const side = { style: "thin" as const, color: { argb: C.edge } };
    cell.border = { top: side, left: side, bottom: side, right: side };
  }
  return cell;
}

/** Une `from:to` y aplica el estilo a todas sus celdas (el fondo se ve entero en Sheets y Excel). */
function block(ws: ExcelJS.Worksheet, from: string, to: string, value: Val, st: Style = {}) {
  if (from !== to) {
    const [a, b] = [ws.getCell(from), ws.getCell(to)];
    for (let r = Number(a.row); r <= Number(b.row); r++) for (let c = Number(a.col); c <= Number(b.col); c++) put(ws, ws.getCell(r, c).address, null, st);
    ws.mergeCells(`${from}:${to}`);
  }
  return put(ws, from, value, st);
}

const f = (formula: string) => ({ formula });
const col = (n: number) => {
  let s = "";
  for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
};
const q = (sheet: string) => `'${sheet.replace(/'/g, "''")}'`;
const str = (s: string) => `"${s.replace(/"/g, '""')}"`;

/* ---------- Cálculos (oculta) ---------- */

/** Columnas de la hoja Cálculos. Cada bloque une la copia del sistema y lo anotado en la planilla. */
const J = { code: "A", client: "B", whatsapp: "C", title: "D", due: "E", urgency: "F", who: "G", status: "H", total: "I", paid: "J", pending: "K", open: "L", late: "M", soon: "N", owed: "O", free: "P", origin: "Q", rLate: "R", rSoon: "S", rOwed: "T", rFree: "U", corrections: "V", notes: "W", dueKey: "X", owedKey: "Y", changed: "Z" } as const;
const S = { code: "AB", status: "AC", at: "AD", latest: "AE", who: "AF", key: "AG" } as const;
const P = { code: "AH", type: "AI", amount: "AJ", date: "AK", method: "AL", operation: "AM", valid: "AN", origin: "AO", income: "AP", rank: "AQ", refund: "AR" } as const;
const I = { code: "AT", item: "AU", qty: "AV", amount: "AW", done: "AX", who: "AY", valid: "AZ", rank: "BA" } as const;
const IMPORTED = "BC";
/** Pasos de estado para la Ficha: label (la lista ya filtrada), name, to, ok, rank; montos rápidos y «Guardar pago». */
const A = { label: "BE", name: "BF", to: "BG", ok: "BH", rank: "BI", amounts: "BK", save: "BL" } as const;
/**
 * Pasos que la app ofrece según el estado (mismos nombres que sus botones). El script
 * del menú Trampil usa esta tabla tal cual: si cambia, actualiza scripts/planilla/Codigo.gs.
 */
export const ACTIONS: { name: string; to: string; from: string[] }[] = [
  { name: "Confirmar cotización", to: "Confirmado", from: ["Cotización"] },
  { name: "Tomar pedido", to: "En proceso", from: ["Confirmado"] },
  { name: "Marcar terminado", to: "Terminado", from: ["Confirmado", "En proceso"] },
  { name: "Corrección hecha", to: "Terminado", from: ["Correcciones"] },
  { name: "Enviado al cliente", to: "En revisión por el cliente", from: ["Terminado"] },
  { name: "Deshacer envío", to: "Terminado", from: ["En revisión por el cliente"] },
  { name: "Corrección", to: "Correcciones", from: ["Terminado", "En revisión por el cliente"] },
  { name: "Finalizar", to: "Finalizado", from: ["Terminado", "En revisión por el cliente"] },
  { name: "Anular", to: "Cancelado", from: ["Cotización", "Confirmado", "En proceso", "Terminado", "En revisión por el cliente", "Correcciones"] },
];
export const PAY_SHORTCUTS = ["50 %", "Todo", "Personalizado"];
export const SAVE_PAYMENT = "Guardar pago";
/** La Ficha se elige en C4 con el nombre legible; K3 guarda solo el código. */
const FICHA_PICK = "$C$4";
const FICHA_CODE = "$K$3";
/**
 * Botones de la Ficha: casillas de verificación (en Google Sheets) que el script del
 * menú Trampil desmarca al terminar. Tomar pedido, los cuatro pasos de estado y Guardar pago.
 * Si cambian de sitio, actualiza FICHA en scripts/planilla/Codigo.gs.
 */
const PAYMENT_BUTTONS = ["J14", "G18"];
const PAYMENT_INPUTS = ["I13", "H14", "H15:I16"];
export const FICHA_BUTTONS = ["G3", "B17", "D17", "B18", "D18", ...PAYMENT_BUTTONS];
/** Celdas de la Ficha que se pueden editar (las lee el script del menú Trampil). */
export const FICHA_INPUTS = ["C4:F4", "H4:I4", ...FICHA_BUTTONS, "H13", ...PAYMENT_INPUTS, "C19:F19", "H22:H41"];
/** «PA26-001 · Andrea Quispe · …» → «PA26-001». */
const codeIn = (x: string) => `IFERROR(LEFT(${x},FIND(" · ",${x})-1),${x})`;

function sizes(c: PanelContext) {
  const s = c.snapshot;
  return {
    jobsEnd: 1 + s.jobs.length + c.spare,
    statusEnd: 1 + c.spare,
    paysEnd: 1 + s.payments.length + c.spare,
    itemsEnd: 1 + s.items.length + c.spare,
    importedEnd: Math.max(2, 1 + s.imported.length),
  };
}

export function buildCalc(ws: ExcelJS.Worksheet, c: PanelContext) {
  const z = sizes(c);
  const s = c.snapshot;
  const t = c.tabs;
  const jc = c.jobCols;
  const imp = `${q(CALC)}!$${IMPORTED}$2:$${IMPORTED}$${z.importedEnd}`;
  const notImported = (tab: string, line: number) => `COUNTIF(${imp},${str(`${tab}:${line}`)})=0`;
  const ref = (x: string) => `IF(${x}="","",${x})`;
  const rng = (letter: string, end: number) => `$${letter}$2:$${letter}$${end}`;

  const heads: [string, string][] = [
    [J.code, "Código"], [J.client, "Cliente"], [J.whatsapp, "WhatsApp"], [J.title, "Descripción"], [J.due, "Entrega"], [J.urgency, "Urgencia"],
    [J.who, "Responsable"], [J.status, "Estado"], [J.total, "Total"], [J.paid, "Pagado"], [J.pending, "Pendiente"], [J.open, "Abierto"],
    [J.late, "Atrasado"], [J.soon, "En 7 días"], [J.owed, "Por cobrar"], [J.free, "Por tomar"], [J.origin, "Origen"], [J.rLate, "Orden atrasados"],
    [J.rSoon, "Orden 7 días"], [J.rOwed, "Orden por cobrar"], [J.rFree, "Orden por tomar"], [J.corrections, "Correcciones"], [J.notes, "Notas"],
    [J.dueKey, "Clave entrega"], [J.owedKey, "Clave pendiente"], [J.changed, "Último cambio"],
    [S.code, "Cambio: código"], [S.status, "Estado"], [S.at, "Fecha"], [S.latest, "Último"], [S.who, "Quién"], [S.key, "Clave"],
    [P.code, "Pago: código"], [P.type, "Tipo"], [P.amount, "Monto (±)"], [P.date, "Fecha"], [P.method, "Medio"], [P.operation, "Operación"],
    [P.valid, "Vale"], [P.origin, "Origen"], [P.income, "Cobro"], [P.rank, "Orden ficha"], [P.refund, "Devolución"],
    [I.code, "Ítem: código"], [I.item, "Ítem"], [I.qty, "Cantidad"], [I.amount, "Subtotal"], [I.done, "Hecho"], [I.who, "Quién"], [I.valid, "Vale"], [I.rank, "Orden ficha"],
    [IMPORTED, "Importadas"],
  ];
  for (const [letter, label] of heads) put(ws, `${letter}1`, label, { bold: true, color: C.white, fill: C.head });

  // Estado vigente: el último cambio anotado (sin las filas ya importadas).
  for (let k = 0; k < c.spare; k++) {
    const r = 2 + k;
    const src = (letter: string) => `${q(t.statuses)}!${letter}${r}`;
    ws.getCell(`${S.code}${r}`).value = f(`IF(AND(${src("A")}<>"",${src("B")}<>"",${notImported(t.statuses, r)}),${codeIn(src("A"))},"")`);
    ws.getCell(`${S.status}${r}`).value = f(`IF($${S.code}${r}="","",${src("B")})`);
    // Con la misma hora gana la fila de más abajo.
    ws.getCell(`${S.at}${r}`).value = f(`IF($${S.code}${r}="",0,N(${src("C")})+ROW()/10000000)`);
    ws.getCell(`${S.latest}${r}`).value = f(`IF($${S.code}${r}="","",IF($${S.at}${r}=SUMPRODUCT(MAX((${rng(S.code, z.statusEnd)}=$${S.code}${r})*${rng(S.at, z.statusEnd)})),$${S.code}${r},""))`);
    ws.getCell(`${S.who}${r}`).value = f(`IF($${S.code}${r}="","",${ref(src("D"))})`);
    // «Soltó el pedido» en Motivo: la clave lo marca para que el responsable quede vacío.
    ws.getCell(`${S.key}${r}`).value = f(`IF($${S.code}${r}="","",$${S.code}${r}&"|"&IF(LEFT(${src("E")},5)="Soltó","Soltó",$${S.status}${r}))`);
  }
  // «Tomar pedido» (En proceso) deja el trabajo a nombre de quien lo anotó, como en la app.
  // Si lo soltaron, nadie lo tiene hasta que alguien lo vuelva a tomar (gana la última toma).
  // Fila de la última toma con SUMPRODUCT (sin fórmulas matriciales); 1/(1/0) da error si no hay ninguna.
  const taker = (code: string) =>
    `IFERROR(INDEX($${S.who}$1:$${S.who}$${z.statusEnd},1/(1/SUMPRODUCT(MAX((${rng(S.key, z.statusEnd)}=${code}&"|En proceso")*ROW(${rng(S.key, z.statusEnd)}))))),"")`;
  const lastKey = (code: string) => `IFERROR(INDEX(${rng(S.key, z.statusEnd)},MATCH(${code},${rng(S.latest, z.statusEnd)},0)),"")`;
  const holder = (code: string, stored: string) =>
    `IF(${lastKey(code)}=${code}&"|Soltó","",IF(OR(${stored}="",COUNTIF(${rng(S.key, z.statusEnd)},${code}&"|Soltó")>0),${taker(code)},${stored}))`;
  const latestStatus = (code: string, fallback: string) =>
    `IFERROR(INDEX(${rng(S.status, z.statusEnd)},MATCH(${code},${rng(S.latest, z.statusEnd)},0)),${fallback})`;

  // Pagos: la copia del sistema y, debajo, la hoja «Pagos». Las devoluciones restan.
  s.payments.forEach((_, i) => {
    const r = 2 + i;
    const src = (letter: string) => `${q(SNAPSHOT.payments)}!${letter}${r}`;
    ws.getCell(`${P.code}${r}`).value = f(ref(src("A")));
    ws.getCell(`${P.type}${r}`).value = f(`IF($${P.code}${r}="","",${src("B")})`);
    ws.getCell(`${P.amount}${r}`).value = f(`IF($${P.code}${r}="","",IF($${P.type}${r}="Devolución",-1,1)*N(${src("C")}))`);
    ws.getCell(`${P.date}${r}`).value = f(`IF($${P.code}${r}="","",N(${src("D")}))`);
    ws.getCell(`${P.method}${r}`).value = f(`IF($${P.code}${r}="","",${ref(src("E"))})`);
    ws.getCell(`${P.operation}${r}`).value = f(`IF($${P.code}${r}="","",${ref(src("F"))})`);
    ws.getCell(`${P.origin}${r}`).value = 1;
  });
  for (let k = 0; k < c.spare; k++) {
    const r = 2 + s.payments.length + k;
    const line = 2 + k;
    const src = (letter: string) => `${q(t.payments)}!${letter}${line}`;
    ws.getCell(`${P.code}${r}`).value = f(`IF(AND(${src("A")}<>"",N(${src("C")})>0,${notImported(t.payments, line)}),${codeIn(src("A"))},"")`);
    ws.getCell(`${P.type}${r}`).value = f(`IF($${P.code}${r}="","",IF(${src("B")}="","Pago",${src("B")}))`);
    ws.getCell(`${P.amount}${r}`).value = f(`IF($${P.code}${r}="","",IF($${P.type}${r}="Devolución",-1,1)*N(${src("C")}))`);
    ws.getCell(`${P.date}${r}`).value = f(`IF($${P.code}${r}="","",N(${src("D")}))`);
    ws.getCell(`${P.method}${r}`).value = f(`IF($${P.code}${r}="","",${ref(src("E"))})`);
    ws.getCell(`${P.operation}${r}`).value = f(`IF($${P.code}${r}="","",${ref(src("F"))})`);
    ws.getCell(`${P.origin}${r}`).value = 2;
  }
  for (let r = 2; r <= z.paysEnd; r++) {
    ws.getCell(`${P.valid}${r}`).value = f(`IF($${P.code}${r}="",0,1)`);
    ws.getCell(`${P.income}${r}`).value = f(`IF($${P.valid}${r}=1,MAX(0,$${P.amount}${r}),0)`);
    ws.getCell(`${P.refund}${r}`).value = f(`IF($${P.valid}${r}=1,MAX(0,-$${P.amount}${r}),0)`);
    ws.getCell(`${P.rank}${r}`).value = f(`IF(AND($${P.valid}${r}=1,$${P.code}${r}=${q(FICHA)}!${FICHA_CODE}),COUNTIFS($${P.code}$2:$${P.code}${r},${q(FICHA)}!${FICHA_CODE},$${P.valid}$2:$${P.valid}${r},1),"")`);
    ws.getCell(`${P.date}${r}`).numFmt = "dd/mm/yyyy";
  }
  const newPaid = (code: string) => `SUMIFS(${rng(P.amount, z.paysEnd)},${rng(P.code, z.paysEnd)},${code},${rng(P.origin, z.paysEnd)},2)`;

  // Ítems: copia del sistema y hoja «Ítems». «Ítems hechos» marca los del sistema terminados durante la caída.
  const hechos = (letter: string) => `${q(t.done)}!$${letter}$2:$${letter}$${1 + c.spare}`;
  const doneLater = (code: string, item: string) => `COUNTIFS(${hechos("A")},${code}&"*",${hechos("B")},${item})>0`;
  const doneRow = (code: string, item: string) => `MATCH(1,INDEX((${hechos("A")}=${code})*(${hechos("B")}=${item}),0),0)`;
  const doneBy = (code: string, item: string, own: string) =>
    `IF(${own}<>"",${own},IFERROR(INDEX(${hechos("C")},${doneRow(code, item)})&IF(ISNUMBER(INDEX(${hechos("D")},${doneRow(code, item)}))," · "&TEXT(INDEX(${hechos("D")},${doneRow(code, item)}),"dd/mm hh:mm"),""),""))`;
  s.items.forEach((_, i) => {
    const r = 2 + i;
    const src = (letter: string) => `${q(SNAPSHOT.items)}!${letter}${r}`;
    ws.getCell(`${I.code}${r}`).value = f(ref(src("A")));
    ws.getCell(`${I.item}${r}`).value = f(`IF($${I.code}${r}="","",${ref(src("B"))})`);
    ws.getCell(`${I.qty}${r}`).value = f(`IF($${I.code}${r}="","",N(${src("C")}))`);
    ws.getCell(`${I.amount}${r}`).value = f(`IF($${I.code}${r}="","",N(${src("D")}))`);
    ws.getCell(`${I.done}${r}`).value = f(`IF($${I.code}${r}="","",IF(OR(${src("E")}="Sí",${doneLater(`$${I.code}${r}`, `$${I.item}${r}`)}),"Sí","No"))`);
    ws.getCell(`${I.who}${r}`).value = f(`IF($${I.code}${r}="","",${doneBy(`$${I.code}${r}`, `$${I.item}${r}`, src("F"))})`);
  });
  for (let k = 0; k < c.spare; k++) {
    const r = 2 + s.items.length + k;
    const line = 2 + k;
    const src = (letter: string) => `${q(t.items)}!${letter}${line}`;
    ws.getCell(`${I.code}${r}`).value = f(`IF(AND(${src("A")}<>"",${src("B")}<>"",${notImported(t.items, line)}),${codeIn(src("A"))},"")`);
    ws.getCell(`${I.item}${r}`).value = f(`IF($${I.code}${r}="","",${src("B")})`);
    ws.getCell(`${I.qty}${r}`).value = f(`IF($${I.code}${r}="","",IF(N(${src("C")})>0,${src("C")},1))`);
    ws.getCell(`${I.amount}${r}`).value = f(`IF($${I.code}${r}="","",N(${src("F")}))`);
    ws.getCell(`${I.done}${r}`).value = f(`IF($${I.code}${r}="","",IF(OR(${src("G")}="Sí",${doneLater(`$${I.code}${r}`, `$${I.item}${r}`)}),"Sí","No"))`);
    ws.getCell(`${I.who}${r}`).value = f(`IF($${I.code}${r}="","",${doneBy(`$${I.code}${r}`, `$${I.item}${r}`, src("H"))})`);
  }
  for (let r = 2; r <= z.itemsEnd; r++) {
    ws.getCell(`${I.valid}${r}`).value = f(`IF($${I.code}${r}="",0,1)`);
    ws.getCell(`${I.rank}${r}`).value = f(`IF(AND($${I.valid}${r}=1,$${I.code}${r}=${q(FICHA)}!${FICHA_CODE}),COUNTIFS($${I.code}$2:$${I.code}${r},${q(FICHA)}!${FICHA_CODE},$${I.valid}$2:$${I.valid}${r},1),"")`);
  }

  // Trabajos: copia del sistema y, debajo, los de «Trabajos nuevos» que aún no se importaron.
  const snapCodes = `${q(SNAPSHOT.jobs)}!$A$2:$A$${Math.max(2, 1 + s.jobs.length)}`;
  s.jobs.forEach((_, i) => {
    const r = 2 + i;
    const src = (letter: string) => `${q(SNAPSHOT.jobs)}!${letter}${r}`;
    const g = (x: string) => `IF($A${r}="","",${x})`;
    ws.getCell(`${J.code}${r}`).value = f(ref(src("A")));
    ws.getCell(`${J.client}${r}`).value = f(g(ref(src("B"))));
    ws.getCell(`${J.whatsapp}${r}`).value = f(g(ref(src("C"))));
    ws.getCell(`${J.title}${r}`).value = f(g(ref(src("D"))));
    ws.getCell(`${J.due}${r}`).value = f(g(`IF(ISNUMBER(${src("E")}),${src("E")},"")`));
    ws.getCell(`${J.urgency}${r}`).value = f(g(ref(src("F"))));
    ws.getCell(`${J.who}${r}`).value = f(g(holder(`$A${r}`, src("G"))));
    ws.getCell(`${J.status}${r}`).value = f(g(latestStatus(`$A${r}`, src("H"))));
    ws.getCell(`${J.total}${r}`).value = f(g(`N(${src("I")})`));
    ws.getCell(`${J.paid}${r}`).value = f(g(`N(${src("J")})+${newPaid(`$A${r}`)}`));
    ws.getCell(`${J.origin}${r}`).value = "Sistema";
    ws.getCell(`${J.corrections}${r}`).value = f(g(`N(${src("L")})`));
    ws.getCell(`${J.notes}${r}`).value = f(g(ref(src("M"))));
  });
  for (let k = 0; k < c.spare; k++) {
    const r = 2 + s.jobs.length + k;
    const line = 2 + k;
    const src = (letter: string) => `${q(t.jobs)}!${letter}${line}`;
    const g = (x: string) => `IF($A${r}="","",${x})`;
    const wa = src(jc.whatsapp);
    const dot = `FIND(" · ",${wa})`;
    ws.getCell(`${J.code}${r}`).value = f(`IF(AND(${src(jc.code)}<>"",${notImported(t.jobs, line)},COUNTIF(${snapCodes},${src(jc.code)})=0),${src(jc.code)},"")`);
    // «Andrea Quispe · 923 456 789» (o al revés, como en planillas antiguas): el lado con dígitos es el WhatsApp.
    const left = `LEFT(${wa},${dot}-1)`;
    const right = `MID(${wa},${dot}+3,200)`;
    const phoneLeft = `ISNUMBER(VALUE(SUBSTITUTE(${left}," ","")))`;
    ws.getCell(`${J.client}${r}`).value = f(g(`IF(ISNUMBER(${dot}),IF(${phoneLeft},${right},${left}),IFERROR(INDEX(${q(t.clients)}!$A$2:$A$${1 + c.spare},MATCH(${wa},${q(t.clients)}!$B$2:$B$${1 + c.spare},0)),${ref(wa)}))`));
    ws.getCell(`${J.whatsapp}${r}`).value = f(g(`IF(ISNUMBER(${dot}),IF(${phoneLeft},${left},${right}),${ref(wa)})`));
    ws.getCell(`${J.title}${r}`).value = f(g(ref(src(jc.title))));
    ws.getCell(`${J.due}${r}`).value = f(g(`IF(ISNUMBER(${src(jc.due)}),${src(jc.due)},"")`));
    ws.getCell(`${J.urgency}${r}`).value = f(g(`IF(${src(jc.urgency)}="",${str(c.urgencies[0] ?? "Normal")},${src(jc.urgency)})`));
    ws.getCell(`${J.who}${r}`).value = f(g(holder(`$A${r}`, src(jc.responsible))));
    ws.getCell(`${J.status}${r}`).value = f(g(latestStatus(`$A${r}`, `"Confirmado"`)));
    ws.getCell(`${J.total}${r}`).value = f(g(`IF(${src(jc.finalPrice)}<>"",N(${src(jc.finalPrice)}),N(${src(jc.total)}))`));
    ws.getCell(`${J.paid}${r}`).value = f(g(newPaid(`$A${r}`)));
    ws.getCell(`${J.origin}${r}`).value = f(g(`"Planilla"`));
    ws.getCell(`${J.corrections}${r}`).value = f(g("0"));
    ws.getCell(`${J.notes}${r}`).value = f(g(`""`));
  }
  const all = (letter: string) => rng(letter, z.jobsEnd);
  for (let r = 2; r <= z.jobsEnd; r++) {
    const x = (letter: string) => `$${letter}${r}`;
    ws.getCell(x(J.pending).slice(1)).value = f(`IF($A${r}="","",IF(${x(J.status)}="Cancelado",0,MAX(0,ROUND(${x(J.total)}-${x(J.paid)},2))))`);
    ws.getCell(x(J.open).slice(1)).value = f(`IF($A${r}="",0,IF(OR(${x(J.status)}="Finalizado",${x(J.status)}="Cancelado"),0,1))`);
    ws.getCell(x(J.late).slice(1)).value = f(`IF(AND(${x(J.open)}=1,OR(${x(J.status)}="Confirmado",${x(J.status)}="En proceso",${x(J.status)}="Correcciones"),ISNUMBER(${x(J.due)})),IF(N(${x(J.due)})<NOW(),1,0),0)`);
    ws.getCell(x(J.soon).slice(1)).value = f(`IF(AND(${x(J.open)}=1,${x(J.late)}=0,${x(J.status)}<>"Cotización",ISNUMBER(${x(J.due)})),IF(AND(N(${x(J.due)})>=NOW(),N(${x(J.due)})<TODAY()+8),1,0),0)`);
    ws.getCell(x(J.owed).slice(1)).value = f(`IF($A${r}="",0,IF(AND(${x(J.status)}<>"Cotización",${x(J.status)}<>"Cancelado",N(${x(J.pending)})>0.004),1,0))`);
    ws.getCell(x(J.free).slice(1)).value = f(`IF(AND(${x(J.open)}=1,${x(J.status)}<>"Cotización",${x(J.who)}=""),1,0)`);
    // Claves enteras: los criterios de COUNTIFS no dependen del separador decimal de la hoja.
    ws.getCell(x(J.dueKey).slice(1)).value = f(`IF(ISNUMBER(${x(J.due)}),ROUND(${x(J.due)}*1440,0),99999999)`);
    ws.getCell(x(J.owedKey).slice(1)).value = f(`IF($A${r}="",0,ROUND(N(${x(J.pending)})*100,0))`);
    const rank = (flag: string, key: string, op: "<" | ">") =>
      `IF(${x(flag)}=1,COUNTIFS(${all(flag)},1,${all(key)},"${op}"&${x(key)})+COUNTIFS($${flag}$2:${x(flag)},1,$${key}$2:${x(key)},${x(key)}),"")`;
    ws.getCell(x(J.rLate).slice(1)).value = f(rank(J.late, J.dueKey, "<"));
    ws.getCell(x(J.rSoon).slice(1)).value = f(rank(J.soon, J.dueKey, "<"));
    ws.getCell(x(J.rOwed).slice(1)).value = f(rank(J.owed, J.owedKey, ">"));
    ws.getCell(x(J.rFree).slice(1)).value = f(rank(J.free, J.dueKey, "<"));
    ws.getCell(x(J.changed).slice(1)).value = f(`IF($A${r}="","",IFERROR(INDEX(${rng(S.at, z.statusEnd)},MATCH($A${r},${rng(S.latest, z.statusEnd)},0)),""))`);
    ws.getCell(x(J.due).slice(1)).numFmt = "dd/mm/yyyy hh:mm";
    ws.getCell(x(J.changed).slice(1)).numFmt = "dd/mm/yyyy hh:mm";
  }
  s.imported.forEach((id, i) => (ws.getCell(`${IMPORTED}${2 + i}`).value = id));

  // Pasos válidos desde el estado del trabajo elegido en la Ficha.
  for (const [letter, label] of [[A.label, "Pasos"], [A.name, "Paso"], [A.to, "A estado"], [A.ok, "Vale"], [A.rank, "Orden"], [A.amounts, "Montos"], [A.save, "Guardar"]]) put(ws, `${letter}1`, label, { bold: true, color: C.white, fill: C.head });
  const pickRow = `MATCH(${q(FICHA)}!${FICHA_CODE},${all(J.code)},0)`;
  const st = `IFERROR(INDEX(${all(J.status)},${pickRow}),"")`;
  const end = 1 + ACTIONS.length;
  ACTIONS.forEach((a, i) => {
    const r = 2 + i;
    ws.getCell(`${A.name}${r}`).value = a.name === "Corrección" ? f(`"Corrección "&(IFERROR(INDEX(${all(J.corrections)},${pickRow}),0)+1)&"/2"`) : a.name;
    ws.getCell(`${A.to}${r}`).value = a.to;
    ws.getCell(`${A.ok}${r}`).value = a.name === "Tomar pedido" ? 0 : f(`IF(OR(${a.from.map((x) => `${st}=${str(x)}`).join(",")}),1,0)`);
    ws.getCell(`${A.rank}${r}`).value = f(`IF($${A.ok}${r}=1,COUNTIF($${A.ok}$2:$${A.ok}${r},1),"")`);
    ws.getCell(`${A.label}${r}`).value = f(`IFERROR(INDEX($${A.name}$2:$${A.name}$${end},MATCH(${i + 1},$${A.rank}$2:$${A.rank}$${end},0)),"")`);
  });
  PAY_SHORTCUTS.forEach((x, i) => (ws.getCell(`${A.amounts}${2 + i}`).value = x));
  ws.getCell(`${A.save}2`).value = SAVE_PAYMENT;
}

/* ---------- Panel ---------- */

export function buildPanel(ws: ExcelJS.Worksheet, c: PanelContext) {
  const z = sizes(c);
  const cj = (letter: string) => `${q(CALC)}!$${letter}$2:$${letter}$${z.jobsEnd}`;
  const cp = (letter: string) => `${q(CALC)}!$${letter}$2:$${letter}$${z.paysEnd}`;
  ws.views = [{ showGridLines: false, zoomScale: 100 }];
  ws.columns = [{ width: 2.5 }, ...Array.from({ length: 12 }, () => ({ width: 14 })), ...Array.from({ length: 2 }, () => ({ width: 6, hidden: true }))];
  const L = (n: number) => col(n + 1); // B = 1

  surface(ws, "A1:M60", C.canvas);
  for (const [start, end] of [[7, 9], [11, 13], [15, 27], [29, 41], [43, 59]]) surface(ws, `B${start}:M${end}`, C.white);
  ws.getRow(2).height = 32;
  ws.getRow(3).height = 22;
  block(ws, "B2", "H2", "Panel de contingencia", { size: 22, bold: true });
  block(ws, "B3", "M3", `Última copia del sistema · ${c.updatedAt}   /   Incluye los cambios anotados en esta hoja.`, { color: C.sub });
  block(ws, "I2", "K2", f(`"Hoy · "&TEXT(TODAY(),"dd/mm/yyyy")`), { color: C.sub, align: "right" });
  put(ws, "L2", "Tema", { color: C.sub, align: "center" });
  put(ws, "M2", "Día", { fill: C.field, box: true, bold: true, align: "center" }).dataValidation =
    { type: "list", formulae: ['"Día,Noche"'], showErrorMessage: true, errorStyle: "stop" };

  // Las hojas donde se anota están ocultas: se anota con el menú Trampil o desde la Ficha.
  block(ws, "B5", "G5", "Usa el menú Trampil para trabajar en paralelo con tu equipo.", { fill: C.white, color: C.sub, align: "center" });
  block(ws, "H5", "J5", { text: "Registrar trabajo →", hyperlink: `#${q(REGISTRAR)}!A1` }, { fill: C.white, color: C.blue, bold: true, align: "center" });
  block(ws, "K5", "M5", { text: "Ficha del trabajo →", hyperlink: `#${q(FICHA)}!A1` }, { fill: C.fog, color: C.fogText, bold: true, align: "center" });
  ws.getRow(5).height = 30;

  // Tarjetas.
  const cards: [string, string, string, string?][] = [
    ["Trabajos abiertos", `COUNTIF(${cj(J.open)},1)`, `"sin finalizar ni cancelar"`],
    ["Atrasados", `COUNTIF(${cj(J.late)},1)`, `"pasaron su fecha de entrega"`],
    ["Entregas en 7 días", `COUNTIF(${cj(J.soon)},1)`, `"hasta el "&TEXT(TODAY()+7,"dd/mm")`],
    ["Por cobrar", `SUMIFS(${cj(J.pending)},${cj(J.owed)},1)`, `COUNTIF(${cj(J.owed)},1)&" trabajos con saldo"`, MONEY],
    ["Cobrado hoy", `SUMIFS(${cp(P.income)},${cp(P.date)},">="&TODAY(),${cp(P.date)},"<"&(TODAY()+1))`, `"sin contar devoluciones"`, MONEY],
    ["Por tomar", `COUNTIF(${cj(J.free)},1)`, `"abiertos sin responsable"`],
  ];
  cards.forEach(([label, value, hint, fmt], i) => {
    const [a, b] = [L(1 + i * 2), L(2 + i * 2)];
    block(ws, `${a}7`, `${b}7`, label, { fill: C.white, color: C.sub, size: 10, align: "center" });
    block(ws, `${a}8`, `${b}8`, f(value), { fill: C.white, align: "center", color: i === 4 ? C.greenInk : i === 0 ? C.blue : C.ink, bold: true, size: fmt ? 15 : 20, fmt: fmt ?? "0" });
    block(ws, `${a}9`, `${b}9`, f(hint), { fill: C.white, align: "center", color: C.sub, size: 9 });
  });
  ws.getRow(8).height = 32;
  // Atrasados en rojo y Por tomar en ámbar, solo si hay alguno.
  const tone = (range: string, cell: string, fill: string, ink: string) =>
    ws.addConditionalFormatting({ ref: range, rules: [{ type: "expression", priority: 1, formulae: [`${cell}>0`], style: { fill: { type: "pattern", pattern: "solid", bgColor: { argb: fill } }, font: { color: { argb: ink } } } }] });
  tone("D7:E9", "$D$8", C.redFill, C.redInk);
  tone("L7:M9", "$L$8", C.amberFill, C.amberInk);

  // Abiertos por estado.
  put(ws, "B11", "Abiertos por estado", { bold: true, size: 12 });
  const states: [string, string][] = [["Cotización", "Cotización"], ["Confirmado", "Confirmado"], ["En proceso", "En proceso"], ["Terminado", "Terminado"], ["En revisión", "En revisión por el cliente"], ["Correcciones", "Correcciones"]];
  states.forEach(([label, value], i) => {
    const [a, b] = [L(1 + i * 2), L(2 + i * 2)];
    block(ws, `${a}12`, `${b}12`, label, { color: C.sub, size: 9, line: true });
    block(ws, `${a}13`, `${b}13`, f(`COUNTIFS(${cj(J.status)},${str(value)},${cj(J.open)},1)`), { bold: true, size: 14, fmt: "0" });
  });

  // Listas de 10 filas: izquierda B–G, derecha H–M. Las columnas N y O (ocultas) guardan la fila encontrada.
  type ListCol = { head: string; letter: string; span?: 2; fmt?: string; align?: "right" };
  const list = (row: number, side: "left" | "right", title: string, rankCol: string, flag: string, cols: ListCol[], empty: string, rows = 10) => {
    const start = side === "left" ? 1 : 7;
    const helper = side === "left" ? "N" : "O";
    put(ws, `${L(start)}${row}`, title, { bold: true, size: 12 });
    let at = start;
    const spans = cols.map((cc) => {
      const from = at;
      at += cc.span ?? 1;
      return { ...cc, from, to: at - 1 };
    });
    for (const cc of spans) block(ws, `${L(cc.from)}${row + 1}`, `${L(cc.to)}${row + 1}`, cc.head, { color: C.sub, size: 9, bold: true, line: true, align: cc.align });
    for (let k = 1; k <= rows; k++) {
      const r = row + 1 + k;
      ws.getRow(r).height = 30;
      put(ws, `${helper}${r}`, f(`IFERROR(MATCH(${k},${cj(rankCol)},0),"")`), { color: C.faint, size: 8 });
      for (const cc of spans) {
        // La primera fila dice que la lista está vacía.
        const blank = k === 1 && cc === spans[1] ? `IF(COUNTIF(${cj(flag)},1)=0,${str(empty)},"")` : `""`;
        const value = f(`IF($${helper}${r}="",${blank},INDEX(${cj(cc.letter)},$${helper}${r}))`);
        block(ws, `${L(cc.from)}${r}`, `${L(cc.to)}${r}`, value, { fmt: cc.fmt, align: cc.align, fill: k % 2 ? C.white : C.card, wrap: true });
      }
    }
    const more = row + 2 + rows;
    block(ws, `${L(start)}${more}`, `${L(start + 5)}${more}`, f(`IF(COUNTIF(${cj(flag)},1)>${rows},"y "&(COUNTIF(${cj(flag)},1)-${rows})&" más","")`), { color: C.faint, size: 9, italic: true });
    return { first: row + 2, last: row + 1 + rows, from: L(start), to: L(start + 5) };
  };

  const late = list(15, "left", "Atrasados", J.rLate, J.late, [
    { head: "Código", letter: J.code }, { head: "Cliente", letter: J.client, span: 2 }, { head: "Entrega", letter: J.due, fmt: DUE }, { head: "Responsable", letter: J.who }, { head: "Estado", letter: J.status },
  ], "Ningún trabajo atrasado");
  const soon = list(15, "right", "Entregas de los próximos 7 días", J.rSoon, J.soon, [
    { head: "Código", letter: J.code }, { head: "Cliente", letter: J.client, span: 2 }, { head: "Entrega", letter: J.due, fmt: DUE }, { head: "Responsable", letter: J.who }, { head: "Urgencia", letter: J.urgency },
  ], "Sin entregas esta semana");
  list(29, "left", "Por cobrar", J.rOwed, J.owed, [
    { head: "Código", letter: J.code }, { head: "Cliente", letter: J.client, span: 2 }, { head: "Total", letter: J.total, fmt: MONEY, align: "right" }, { head: "Pagado", letter: J.paid, fmt: MONEY, align: "right" }, { head: "Pendiente", letter: J.pending, fmt: MONEY, align: "right" },
  ], "Nada por cobrar");
  const free = list(29, "right", "Por tomar", J.rFree, J.free, [
    { head: "Código", letter: J.code }, { head: "Cliente", letter: J.client, span: 2 }, { head: "Entrega", letter: J.due, fmt: DUE }, { head: "Estado", letter: J.status }, { head: "Urgencia", letter: J.urgency },
  ], "Todos tienen responsable");

  // Atrasados en rojo; urgencia «Urgente» en ámbar.
  const red = { fill: { type: "pattern" as const, pattern: "solid" as const, bgColor: { argb: C.redFill } }, font: { color: { argb: C.redInk } } };
  const amber = { fill: { type: "pattern" as const, pattern: "solid" as const, bgColor: { argb: C.amberFill } }, font: { color: { argb: C.amberInk } } };
  ws.addConditionalFormatting({ ref: `${late.from}${late.first}:${late.to}${late.last}`, rules: [{ type: "expression", priority: 1, formulae: [`$N${late.first}<>""`], style: red }] });
  const top = c.urgencies[c.urgencies.length - 1] ?? "Urgente";
  ws.addConditionalFormatting({ ref: `M${soon.first}:M${soon.last}`, rules: [{ type: "expression", priority: 1, formulae: [`$M${soon.first}=${str(top)}`], style: amber }] });
  ws.addConditionalFormatting({ ref: `M${free.first}:M${free.last}`, rules: [{ type: "expression", priority: 1, formulae: [`$M${free.first}=${str(top)}`], style: amber }] });

  // Cobros por medio.
  const pay = 43;
  put(ws, `B${pay}`, "Cobros por medio", { bold: true, size: 12 });
  block(ws, `B${pay + 1}`, `C${pay + 1}`, "Medio", { color: C.sub, size: 9, bold: true, line: true });
  block(ws, `D${pay + 1}`, `E${pay + 1}`, "Hoy", { color: C.sub, size: 9, bold: true, line: true, align: "right" });
  block(ws, `F${pay + 1}`, `G${pay + 1}`, "Últimos 7 días", { color: C.sub, size: 9, bold: true, line: true, align: "right" });
  const today = `${cp(P.date)},">="&TODAY(),${cp(P.date)},"<"&(TODAY()+1)`;
  const week = `${cp(P.date)},">="&(TODAY()-6),${cp(P.date)},"<"&(TODAY()+1)`;
  c.methods.forEach((m, i) => {
    const r = pay + 2 + i;
    block(ws, `B${r}`, `C${r}`, m, { line: true });
    block(ws, `D${r}`, `E${r}`, f(`SUMIFS(${cp(P.income)},${cp(P.method)},${str(m)},${today})`), { fmt: MONEY, align: "right", line: true });
    block(ws, `F${r}`, `G${r}`, f(`SUMIFS(${cp(P.income)},${cp(P.method)},${str(m)},${week})`), { fmt: MONEY, align: "right", line: true });
  });
  const rf = pay + 2 + c.methods.length;
  block(ws, `B${rf}`, `C${rf}`, "Devoluciones", { color: C.sub, line: true });
  block(ws, `D${rf}`, `E${rf}`, f(`-SUMIFS(${cp(P.refund)},${today})`), { fmt: MONEY, align: "right", color: C.sub, line: true });
  block(ws, `F${rf}`, `G${rf}`, f(`-SUMIFS(${cp(P.refund)},${week})`), { fmt: MONEY, align: "right", color: C.sub, line: true });
  block(ws, `B${rf + 1}`, `C${rf + 1}`, "Neto", { bold: true });
  block(ws, `D${rf + 1}`, `E${rf + 1}`, f(`SUM(D${pay + 2}:E${rf})`), { fmt: MONEY, align: "right", bold: true });
  block(ws, `F${rf + 1}`, `G${rf + 1}`, f(`SUM(F${pay + 2}:G${rf})`), { fmt: MONEY, align: "right", bold: true });

  // Carga por responsable.
  put(ws, `H${pay}`, "Carga por responsable", { bold: true, size: 12 });
  block(ws, `H${pay + 1}`, `I${pay + 1}`, "Responsable", { color: C.sub, size: 9, bold: true, line: true });
  [["J", "Abiertos"], ["K", "Atrasados"], ["L", "En 7 días"], ["M", "Urgentes"]].forEach(([letter, label]) => put(ws, `${letter}${pay + 1}`, label, { color: C.sub, size: 9, bold: true, line: true, align: "right" }));
  const names = [...new Set([...c.people, ...c.snapshot.jobs.map((j) => j.responsible ?? "").filter(Boolean)])].slice(0, 14);
  const who = (name: string | null, extra: string) => (name === null ? `${cj(J.who)},""` : `${cj(J.who)},${str(name)}`) + extra;
  [...names, null].forEach((name, i) => {
    const r = pay + 2 + i;
    block(ws, `H${r}`, `I${r}`, name ?? "Sin responsable", { line: true, color: name ? undefined : C.sub });
    put(ws, `J${r}`, f(`COUNTIFS(${who(name, `,${cj(J.open)},1`)})`), { fmt: "0", align: "right", line: true });
    put(ws, `K${r}`, f(`COUNTIFS(${who(name, `,${cj(J.late)},1`)})`), { fmt: "0", align: "right", line: true });
    put(ws, `L${r}`, f(`COUNTIFS(${who(name, `,${cj(J.soon)},1`)})`), { fmt: "0", align: "right", line: true });
    put(ws, `M${r}`, f(`COUNTIFS(${who(name, `,${cj(J.open)},1,${cj(J.urgency)},${str(top)}`)})`), { fmt: "0", align: "right", line: true });
  });
  const lastRow = pay + 2 + names.length;
  ws.addConditionalFormatting({ ref: `K${pay + 2}:K${lastRow}`, rules: [{ type: "expression", priority: 1, formulae: [`$K${pay + 2}>0`], style: red }] });
  ws.addConditionalFormatting({ ref: `M${pay + 2}:M${lastRow}`, rules: [{ type: "expression", priority: 1, formulae: [`$M${pay + 2}>0`], style: amber }] });
  // Las listas mantienen sus rangos y su orden de cálculo.
  for (const r of [11, 15, 29, 43]) {
    ws.getRow(r).height = 30;
    ws.getRow(r + 1).height = 23;
    surface(ws, `B${r + 1}:M${r + 1}`, C.card);
  }
  for (const r of [15, 29, 43]) {
    for (const [from, to] of [["B", "G"], ["H", "M"]]) ws.mergeCells(`${from}${r}:${to}${r}`);
  }
  ws.mergeCells("B11:M11");
  for (const r of [4, 6, 10, 14, 28, 42]) ws.getRow(r).height = 11;
  for (const r of [7, 9, 13]) ws.getRow(r).height = 22;
  const bottom = Math.max(lastRow, rf + 1);
  for (let r = 17; r <= bottom; r++) {
    if (!ws.getRow(r).height) ws.getRow(r).height = 21;
  }
  finishDesign(ws, 13, Math.max(60, bottom), "$M$2");
}

/* ---------- Ficha ---------- */

// Las dos fichas comparten proporciones, manteniendo las direcciones de edición.
function formColumns() {
  return [2.5, 18, 26, 6, 26, 6.5, 19, 20, 22, 4, 6, 6].map((width, i) => ({ width, hidden: i >= 10 }));
}

function list(cell: ExcelJS.Cell, formula: string, title: string, error: string, strict = false) {
  cell.dataValidation = { type: "list", allowBlank: true, formulae: [formula], showErrorMessage: true, errorStyle: strict ? "stop" : "warning", errorTitle: title, error };
}
const edit = { fill: C.field, size: 11, bold: true, box: true } as const;
const button = { fill: C.fog, color: C.fogText, size: 12, bold: true } as const;
const hide = (argb: string) => ({ fill: { type: "pattern" as const, pattern: "solid" as const, bgColor: { argb } }, font: { color: { argb } } });

/** Las dos hojas comparten los campos y las casillas que atiende el Apps Script. */
function paymentForm(ws: ExcelJS.Worksheet, c: PanelContext, mode: "ficha" | "adelanto") {
  const advance = mode === "adelanto";
  const jobsEnd = sizes(c).jobsEnd;
  const cj = (letter: string) => `${q(CALC)}!$${letter}$2:$${letter}$${jobsEnd}`;
  const inactive = advance ? '$C$14<>"Confirmado"' : '$K$4=""';
  const base = advance ? "$H$8" : `IF($H$13="Devolución",INDEX(${cj(J.paid)},$K$4),INDEX(${cj(J.pending)},$K$4))`;
  surface(ws, "G10:I18", C.pay);
  block(ws, "G10", "I10", "Registrar pago", { bold: true, size: 14 });
  if (advance) {
    block(ws, "G11", "I11", "El adelanto se calcula sobre el total del trabajo.", { size: 10, color: C.hint });
  } else {
    block(ws, "G11", "I11", f(`IF($K$4="",IF(${FICHA_CODE}="","","Trabajo no encontrado. Revisa el código."),IF(INDEX(${cj(J.late)},$K$4)=1,"Entrega atrasada",IF($H$13="Devolución","El monto se calcula sobre lo pagado.","El monto se calcula sobre el saldo pendiente.")))`), { size: 10, color: C.hint });
    ws.addConditionalFormatting({ ref: "G11:I11", rules: [{ type: "expression", priority: 1, formulae: ['OR($G$11="Entrega atrasada",LEFT($G$11,7)="Trabajo")'], style: { font: { color: { argb: C.redInk }, bold: true } } }] });
  }
  put(ws, "H12", "Tipo", { color: C.sub, size: 9 });
  put(ws, "I12", "Medio", { color: C.sub, size: 9 });
  if (advance) put(ws, "H13", "Adelanto", { size: 11, bold: true });
  else list(put(ws, "H13", "Pago", edit), c.refs.types, "Tipo", "Adelanto, Pago o Devolución.");
  list(put(ws, "I13", c.methods[0] ?? "", edit), c.refs.methods, "Medio", "Elige el medio de la lista.");
  put(ws, "G14", "Monto", { color: C.sub, size: 10 });
  list(put(ws, "H14", "", { ...edit, align: "center" }), `${q(CALC)}!$${A.amounts}$2:$${A.amounts}$4`, "Monto", "Elige 50 % o Todo, o escribe en «Otro monto».");
  put(ws, "I14", f(`IF(${inactive},"",IF($H$15<>"","Limpiar monto →",IF(AND($H$14<>"50 %",$H$14<>"Todo"),"",ROUND(IF($H$14="Todo",1,0.5)*N(${base}),2))))`), { fmt: '"S/" #,##0.00"   × →"', size: 10, align: "right", color: C.sub });
  // J14 limpia el atajo y el importe manual. El importe manual prevalece al guardar.
  put(ws, "J14", false, { fill: C.pay, color: C.ink, align: "center" });
  ws.addConditionalFormatting({ ref: "J14", rules: [{ type: "expression", priority: 1, formulae: [`OR(${inactive},AND($H$14="",$H$15=""))`], style: hide(C.canvas) }] });
  // Al marcarla el monto se tacha al instante, antes de que el script lo borre.
  ws.addConditionalFormatting({ ref: "I14", rules: [{ type: "expression", priority: 1, formulae: [`$J$14=TRUE`], style: { font: { color: { argb: C.faint }, strike: true } } }] });
  put(ws, "G15", "Otro monto", { color: C.sub, size: 10 });
  block(ws, "H15", "I15", "", { ...edit, fmt: MONEY, align: "left" });
  ws.addConditionalFormatting({ ref: "H15:I15", rules: [{ type: "expression", priority: 1, formulae: [`AND(NOT(${inactive}),OR($H$14="Personalizado",N($H$15)>0))`], style: { font: { color: { argb: C.blue }, bold: true } } }] });
  put(ws, "G16", "N.º de operación", { color: C.sub, size: 10 });
  block(ws, "H16", "I16", "", { ...edit, fmt: "@" });
  put(ws, "G17", "Se registrará", { color: C.hint, size: 11 });
  const amount = 'IF($H$15<>"",IF(N($H$15)>0,ROUND($H$15,2),"Revisa el monto"),IF($I$14="",IF($H$14="Personalizado","Escribe otro monto","Elige o escribe el monto"),$I$14))';
  block(ws, "H17", "I17", f(`IF($G$18=TRUE,"Guardando…",IF($J$14=TRUE,"Limpiando…",IF(${inactive},"${advance ? "Sin adelanto" : ""}",${amount})))`), { fmt: MONEY, align: "right", bold: true });
  put(ws, "G18", false, { ...button, align: "right" });
  block(ws, "H18", "I18", advance ? "Guardar trabajo" : "Guardar pago", button);
}

export function buildFicha(ws: ExcelJS.Worksheet, c: PanelContext) {
  const z = sizes(c);
  const cj = (letter: string) => `${q(CALC)}!$${letter}$2:$${letter}$${z.jobsEnd}`;
  const cp = (letter: string) => `${q(CALC)}!$${letter}$2:$${letter}$${z.paysEnd}`;
  const ci = (letter: string) => `${q(CALC)}!$${letter}$2:$${letter}$${z.itemsEnd}`;
  ws.views = [{ showGridLines: false, zoomScale: 100 }];
  // Celdas que lee el Apps Script instalado. Las columnas K y L siguen ocultas.
  ws.columns = formColumns();
  ws.getCell("K1").value = f(`'Panel'!$M$2`);
  surface(ws, "A1:J61", C.canvas);
  for (const ref of ["B6:E14", "G6:I8", "B16:E19", "B20:I41", "B44:I60"]) surface(ws, ref, C.white);
  const heights = [20, 32, 24, 32, 24, 31, 25, 31, 32, 30, 22, 24, 31, 30, 28, 30, 26, 32, 23, 31, 24];
  heights.forEach((height, i) => { ws.getRow(i + 1).height = height; });
  block(ws, "B1", "E1", { text: "← Volver al Panel", hyperlink: `#${q(PANEL)}!A1` }, { color: C.blue, size: 10 });
  block(ws, "B2", "E2", "Ficha del trabajo", { size: 22, bold: true });
  block(ws, "B3", "F3", "Elige el trabajo y tu nombre. Marca una casilla para guardar la acción.", { color: C.sub, size: 10 });
  put(ws, "K3", f(`UPPER(TRIM(${codeIn(FICHA_PICK)}))`), { color: C.faint, size: 8 });
  put(ws, "K4", f(`IFERROR(MATCH(${FICHA_CODE},${cj(J.code)},0),"")`), { color: C.faint, size: 8 });
  const v = (letter: string) => f(`IF($K$4="","",INDEX(${cj(letter)},$K$4))`);
  block(ws, "G2", "I2", f(`IF($K$4="","",IF(INDEX(${cj(J.who)},$K$4)="","Por tomar",INDEX(${cj(J.who)},$K$4)))`), { size: 14, bold: true, align: "center" });
  const takeable = `AND($D$6="Confirmado",$G$2="Por tomar")`;
  // Soltar (RF-61): solo quien lo tiene, mientras se trabaja en él.
  const releasable = `AND(OR($D$6="En proceso",$D$6="Correcciones"),$H$4<>"",$G$2=$H$4)`;
  put(ws, "G3", false, { fill: C.card, color: C.blue, align: "right" });
  block(ws, "H3", "I3", f(`IF($G$3=TRUE,IF(${takeable},"Tomando…","Soltando…"),IF(${takeable},"Tomar pedido",IF(${releasable},"Soltar pedido",IF($K$4="","","Responsable"))))`), { color: C.sub, size: 9, align: "right" });
  ws.addConditionalFormatting({ ref: "G2:I2", rules: [{ type: "expression", priority: 1, formulae: [`$G$2="Por tomar"`], style: { fill: { type: "pattern", pattern: "solid", bgColor: { argb: C.amberFill } }, font: { color: { argb: C.amberInk }, bold: true } } }] });
  ws.addConditionalFormatting({ ref: "G3", rules: [{ type: "expression", priority: 1, formulae: [`NOT(OR(${takeable},${releasable}))`], style: hide(C.canvas) }] });
  ws.addConditionalFormatting({ ref: "H3:I3", rules: [{ type: "expression", priority: 1, formulae: [`OR(${takeable},${releasable})`], style: { fill: { type: "pattern", pattern: "solid", bgColor: { argb: C.card } }, font: { color: { argb: C.blue }, bold: true } } }] });

  put(ws, "B4", "Trabajo", { bold: true, size: 11, color: C.sub });
  const first = c.snapshot.jobs[0];
  const pick = block(ws, "C4", "F4", first ? `${first.code} · ${first.client}${first.title ? ` · ${first.title.slice(0, 28)}` : ""}` : "", { ...edit, wrap: true });
  list(pick, c.refs.codes, "Trabajo", "Ese trabajo no está en la planilla. Elígelo de la lista.");
  put(ws, "G4", "Soy", { color: C.sub, bold: true, size: 11, align: "center" });
  list(block(ws, "H4", "I4", "", edit), c.refs.people, "Quién eres", "No está en la lista del equipo.");
  // Franja de avisos del script (✓ guardado, ✕ no se guardó), a la vista en el centro de la Ficha.
  block(ws, "B5", "I5", "", { bold: true, align: "center", wrap: true });
  ws.addConditionalFormatting({ ref: "B5:I5", rules: [
    { type: "expression", priority: 1, formulae: [`LEFT($B$5,1)="✓"`], style: { fill: { type: "pattern", pattern: "solid", bgColor: { argb: C.greenFill } }, font: { color: { argb: C.greenInk }, bold: true } } },
    { type: "expression", priority: 2, formulae: [`LEFT($B$5,1)="✕"`], style: { fill: { type: "pattern", pattern: "solid", bgColor: { argb: C.redFill } }, font: { color: { argb: C.redInk }, bold: true } } },
  ] });

  // Resumen del trabajo. El estado acompaña al título y las fechas quedan junto a sus etiquetas.
  block(ws, "B6", "C6", "Datos del trabajo", { bold: true, size: 14 });
  block(ws, "D6", "E6", v(J.status), { bold: true, size: 11, align: "right", color: C.blue, wrap: true });
  const fields: [string, string, string?][] = [
    ["Cliente", J.client], ["WhatsApp", J.whatsapp], ["Descripción", J.title],
    ["Entrega", J.due, "dd/mm/yyyy hh:mm"], ["Urgencia", J.urgency],
    ["Correcciones", J.corrections, "0"], ["Notas", J.notes],
  ];
  fields.forEach(([label, letter, fmt], i) => {
    const r = 7 + i;
    put(ws, `B${r}`, label, { color: C.sub, size: 11 });
    block(ws, `C${r}`, `E${r}`, v(letter), { fmt, size: i === 0 ? 13 : 11, bold: i === 0 || i === 3, wrap: true });
  });
  put(ws, "B14", "Último cambio", { color: C.sub, size: 9 });
  put(ws, "C14", v(J.changed), { fmt: "dd/mm/yyyy hh:mm", size: 9, color: C.sub });
  block(ws, "D14", "E14", f(`IF($K$4="","",IF(INDEX(${cj(J.origin)},$K$4)="Sistema","Copia del sistema","Anotado en la planilla"))`), { align: "right", size: 9, color: C.sub });
  ws.addConditionalFormatting({
    ref: "D6:E6",
    rules: [
      { type: "expression", priority: 1, formulae: [`AND($K$4<>"",INDEX(${cj(J.late)},$K$4)=1)`], style: { fill: { type: "pattern", pattern: "solid", bgColor: { argb: C.redFill } }, font: { color: { argb: C.redInk } } } },
      { type: "expression", priority: 2, formulae: [`$D$6="Finalizado"`], style: { fill: { type: "pattern", pattern: "solid", bgColor: { argb: C.greenFill } }, font: { color: { argb: C.greenInk } } } },
      { type: "expression", priority: 3, formulae: [`$D$6="Cancelado"`], style: { font: { color: { argb: C.faint } } } },
    ],
  });
  const top = c.urgencies[c.urgencies.length - 1] ?? "Urgente";
  ws.addConditionalFormatting({ ref: "C11:E11", rules: [{ type: "expression", priority: 1, formulae: [`$C$11=${str(top)}`], style: { fill: { type: "pattern", pattern: "solid", bgColor: { argb: C.amberFill } }, font: { color: { argb: C.amberInk } } } }] });

  // Cambiar estado: un botón por paso posible desde el estado actual (los arma Cálculos).
  block(ws, "B16", "C16", "Cambiar estado", { bold: true, size: 14 });
  // Solo se descuenta el pago propuesto en el aviso. El permiso de confirmar usa lo ya registrado.
  put(ws, "K16", f(`IF($D$6="Cotización",ROUND(ROUND(N($I$6)/2,2)-N($I$7)-IF($H$13="Devolución",-1,1)*N($H$17),2),0)`));
  block(ws, "D16", "E16", f(`IF($D$6<>"Cotización","",IF($K$16>0,"Faltan S/ "&TEXT($K$16,"0.00")&" para el 50 %",IF(ROUND($I$6/2,2)>$I$7,"Guarda el pago para confirmar","Adelanto cubierto")))`), { color: C.sub, align: "right", size: 10, wrap: true });
  ["B17", "D17", "B18", "D18"].forEach((box, k) => {
    const label = `${String.fromCharCode(box.charCodeAt(0) + 1)}${box.slice(1)}`;
    put(ws, box, false, { align: "right", color: C.sub });
    put(ws, label, f(`IF(AND($${box}=TRUE,${q(CALC)}!$${A.label}$${2 + k}<>""),"Guardando…",${q(CALC)}!$${A.label}$${2 + k})`), { bold: true, size: 11, wrap: true });
    ws.addConditionalFormatting({ ref: `${box}:${label}`, rules: [
      { type: "expression", priority: 1, formulae: [`$${label}=""`], style: hide(C.white) },
      { type: "expression", priority: 2, formulae: [`$${label}="Anular"`], style: { font: { color: { argb: C.redInk }, bold: true } } },
    ] });
  });
  // Nota al soltar: para quien lo tome. Solo se ve cuando puedes soltar.
  put(ws, "B19", f(`IF(${releasable},"Nota al soltar","")`), { color: C.sub, size: 9 });
  block(ws, "C19", "F19", "", { color: C.ink, wrap: true });
  ws.addConditionalFormatting({ ref: "C19:F19", rules: [{ type: "expression", priority: 1, formulae: [releasable], style: { fill: { type: "pattern", pattern: "solid", bgColor: { argb: C.card } } } }] });


  // Cuentas (calculadas).
  const money: [string, string, boolean?][] = [["Total", J.total], ["Pagado", J.paid], ["Pendiente", J.pending, true]];
  money.forEach(([label, letter, strong], i) => {
    const r = 6 + i;
    put(ws, `G${r}`, label, { size: strong ? 12 : 11, bold: strong, color: strong ? C.ink : C.sub });
    put(ws, `I${r}`, v(letter), { fmt: MONEY, align: "right", bold: strong || i === 0, color: strong ? C.blue : C.ink, size: strong ? 16 : 12 });
  });
  paymentForm(ws, c, "ficha");

  // Ítems.
  const items = 20;
  block(ws, "B20", "E20", "Ítems", { bold: true, size: 14 });
  surface(ws, "B21:I21", C.card);
  block(ws, `B${items + 1}`, `E${items + 1}`, "Ítem y descripción", { color: C.sub, size: 9, bold: true });
  put(ws, `F${items + 1}`, "Cant.", { color: C.sub, size: 9, bold: true, align: "right" });
  put(ws, `G${items + 1}`, "Subtotal", { color: C.sub, size: 9, bold: true, align: "right" });
  put(ws, `H${items + 1}`, "Hecho", { color: C.sub, size: 9, bold: true, align: "center" });
  put(ws, `I${items + 1}`, "Quién", { color: C.sub, size: 9, bold: true });
  const itemRows = 20;
  for (let k = 1; k <= itemRows; k++) {
    const r = items + 1 + k;
    ws.getRow(r).height = 24;
    if (k % 2 === 0) surface(ws, `B${r}:I${r}`, C.card);
    put(ws, `K${r}`, f(`IFERROR(MATCH(${k},${ci(I.rank)},0),"")`), { color: C.faint, size: 8 });
    const g = (letter: string) => f(`IF($K${r}="","",INDEX(${ci(letter)},$K${r}))`);
    block(ws, `B${r}`, `E${r}`, k === 1 ? f(`IF($K${r}="",IF($K$4="","","Sin ítems anotados"),INDEX(${ci(I.item)},$K${r}))`) : g(I.item), { wrap: true });
    put(ws, `F${r}`, g(I.qty), { align: "right", fmt: "0" });
    put(ws, `G${r}`, g(I.amount), { align: "right", fmt: MONEY });
    // «Hecho» se elige aquí mismo; el script lo anota y vuelve a poner la fórmula (copia en L).
    list(put(ws, `H${r}`, g(I.done), { align: "center" }), c.refs.yesNo, "Hecho", "Elige Sí o No.");
    put(ws, `L${r}`, g(I.done), { color: C.faint, size: 8 });
    put(ws, `I${r}`, g(I.who), {});
  }
  const itemsLast = items + 1 + itemRows;
  const canMark = `AND(OR($D$6="En proceso",$D$6="Correcciones"),$H$4<>"",$G$2=$H$4)`;
  ws.addConditionalFormatting({ ref: `H${items + 2}:H${itemsLast}`, rules: [{ type: "expression", priority: 1, formulae: [`AND($H${items + 2}<>"Sí",NOT(${canMark}))`], style: { font: { color: { argb: C.faint } } } },
    { type: "expression", priority: 2, formulae: [`$H${items + 2}="Sí"`], style: { fill: { type: "pattern", pattern: "solid", bgColor: { argb: C.card } }, font: { color: { argb: C.greenInk }, bold: true } } },
    { type: "expression", priority: 3, formulae: [`$K${items + 2}<>""`], style: { fill: { type: "pattern", pattern: "solid", bgColor: { argb: C.card } } } }] });
  block(ws, "F20", "I20", f(`IF($K$4="","",COUNTIFS(${ci(I.code)},${FICHA_CODE},${ci(I.done)},"Sí")&" de "&COUNTIFS(${ci(I.code)},${FICHA_CODE},${ci(I.valid)},1)&" ítems hechos")`), { color: C.sub, size: 10, align: "right" });

  // Pagos y devoluciones.
  const pays = itemsLast + 3;
  block(ws, "B44", "I44", "Pagos y devoluciones", { bold: true, size: 14 });
  surface(ws, "B45:I45", C.card);
  ws.getRow(44).height = 31;
  ws.getRow(45).height = 24;
  const ph: [string, string, "right"?][] = [["B", "Fecha"], ["C", "Tipo"], ["D", "Medio"], ["F", "Operación"], ["H", "Monto", "right"], ["I", "Origen"]];
  for (const [letter, label, align] of ph) put(ws, `${letter}${pays + 1}`, label, { color: C.sub, size: 9, bold: true, align });
  ws.mergeCells("D45:E45");
  ws.mergeCells("F45:G45");
  const payRows = 15;
  for (let k = 1; k <= payRows; k++) {
    const r = pays + 1 + k;
    ws.getRow(r).height = 24;
    if (k % 2 === 0) surface(ws, `B${r}:I${r}`, C.card);
    put(ws, `K${r}`, f(`IFERROR(MATCH(${k},${cp(P.rank)},0),"")`), { color: C.faint, size: 8 });
    const g = (letter: string) => f(`IF($K${r}="","",INDEX(${cp(letter)},$K${r}))`);
    put(ws, `B${r}`, k === 1 ? f(`IF($K${r}="",IF($K$4="","","Sin pagos"),INDEX(${cp(P.date)},$K${r}))`) : g(P.date), { fmt: "dd/mm/yyyy" });
    put(ws, `C${r}`, g(P.type), {});
    block(ws, `D${r}`, `E${r}`, g(P.method));
    block(ws, `F${r}`, `G${r}`, g(P.operation));
    put(ws, `H${r}`, g(P.amount), { fmt: MONEY, align: "right" });
    put(ws, `I${r}`, f(`IF($K${r}="","",IF(INDEX(${cp(P.origin)},$K${r})=1,"Sistema","Planilla"))`), { color: C.sub });
  }
  const payLast = pays + 1 + payRows;
  ws.addConditionalFormatting({ ref: `B${pays + 2}:I${payLast}`, rules: [{ type: "expression", priority: 1, formulae: [`$C${pays + 2}="Devolución"`], style: { font: { color: { argb: C.redInk } } } }] });
  finishDesign(ws, 10, 61, "$K$1");
}

/* ---------- Envío a Google Sheets (respaldo sobre la hoja ya creada) ---------- */

type Grid = import("./drive").SheetGrid;

const rgb = (argb?: string) => (argb && argb.length === 8 ? { red: parseInt(argb.slice(2, 4), 16) / 255, green: parseInt(argb.slice(4, 6), 16) / 255, blue: parseInt(argb.slice(6, 8), 16) / 255 } : undefined);

function decode(a1: string) {
  const m = /^\$?([A-Z]+)\$?(\d+)$/.exec(a1.trim());
  if (!m) throw new Error(`Celda no válida: ${a1}`);
  const c = [...m[1]].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
  return { row: Number(m[2]) - 1, col: c - 1 };
}
function gridRange(sheetId: number, ref: string) {
  const [a, b = a] = ref.split(":");
  const [s, e] = [decode(a), decode(b)];
  return { sheetId, startRowIndex: s.row, endRowIndex: e.row + 1, startColumnIndex: s.col, endColumnIndex: e.col + 1 };
}

function cellFormat(cell: ExcelJS.Cell) {
  const out: Record<string, unknown> = {};
  const page = cell.worksheet.name;
  if (page === FICHA || page === REGISTRAR || page === PANEL) {
    const col = Number(cell.col);
    const cardStart = col === 2 || (col === 7 && Number(cell.row) < 20 && page !== PANEL);
    const inset = page === PANEL ? 6 : 9;
    out.padding = { top: 2, bottom: 2, left: cardStart ? 14 : inset, right: col === 9 ? 14 : inset };
  }
  const fill = cell.fill;
  if (fill?.type === "pattern" && fill.pattern === "solid" && fill.fgColor?.argb) out.backgroundColor = rgb(fill.fgColor.argb);
  const font = cell.font;
  if (font) {
    out.textFormat = {
      ...(font.name ? { fontFamily: font.name } : {}),
      ...(font.bold ? { bold: true } : {}),
      ...(font.italic ? { italic: true } : {}),
      ...(font.size ? { fontSize: font.size } : {}),
      ...(font.color?.argb ? { foregroundColor: rgb(font.color.argb) } : {}),
    };
  }
  const al = cell.alignment;
  if (al?.horizontal) out.horizontalAlignment = ({ left: "LEFT", center: "CENTER", right: "RIGHT" } as Record<string, string>)[al.horizontal];
  if (al?.vertical) out.verticalAlignment = ({ top: "TOP", middle: "MIDDLE", bottom: "BOTTOM" } as Record<string, string>)[al.vertical];
  if (al?.wrapText) out.wrapStrategy = "WRAP";
  const fmt = cell.numFmt;
  if (fmt && fmt !== "General") out.numberFormat = fmt === "@" ? { type: "TEXT" } : { type: /[dmyh]/.test(fmt.replace(/"[^"]*"/g, "")) ? "DATE_TIME" : "NUMBER", pattern: fmt };
  const borders: Record<string, unknown> = {};
  for (const side of ["top", "left", "bottom", "right"] as const) {
    const b = cell.border?.[side];
    if (b?.style) borders[side] = { style: "SOLID", color: rgb(b.color?.argb ?? "FFE0E0E0") };
  }
  if (Object.keys(borders).length) out.borders = borders;
  return Object.keys(out).length ? out : undefined;
}

function cellData(cell: ExcelJS.Cell, gidOf: (title: string) => number | undefined) {
  if (cell.isMerged && cell.master.address !== cell.address) {
    const fmt = cellFormat(cell);
    return fmt ? { userEnteredFormat: fmt } : {};
  }
  const v = cell.value as unknown;
  const out: Record<string, unknown> = {};
  if (v instanceof Date) out.userEnteredValue = { numberValue: v.getTime() / 86400000 + 25569 };
  else if (typeof v === "number") out.userEnteredValue = { numberValue: v };
  else if (typeof v === "boolean") out.userEnteredValue = { boolValue: v };
  else if (v && typeof v === "object" && "formula" in v) out.userEnteredValue = { formulaValue: "=" + String((v as { formula: string }).formula).replace(/_xlfn\./g, "") };
  else if (v && typeof v === "object" && "hyperlink" in v) {
    const { text, hyperlink } = v as { text: string; hyperlink: string };
    const m = /^#'((?:[^']|'')+)'!/.exec(hyperlink);
    const gid = m ? gidOf(m[1].replace(/''/g, "'")) : undefined;
    out.userEnteredValue = gid !== undefined ? { formulaValue: `=HYPERLINK("#gid=${gid}",${str(text)})` } : { stringValue: text };
  } else if (v !== null && v !== undefined && v !== "") out.userEnteredValue = { stringValue: cell.text };
  const fmt = cellFormat(cell);
  if (fmt) out.userEnteredFormat = fmt;
  return out;
}

/** Peticiones para crear una pestaña igual a `ws` (valores, fórmulas, formato, uniones, anchos, desplegables y colores condicionales). */
function sheetRequests(ws: ExcelJS.Worksheet, sheetId: number, index: number, gidOf: (title: string) => number | undefined, protect: Protect) {
  const rows = ws.rowCount;
  // Las columnas ocultas de ayuda pueden no tener celdas: se cuentan por su definición.
  const cols = Math.max(1, ws.columnCount, ws.columns?.length ?? 0);
  const view = ws.views?.[0] as { showGridLines?: boolean; ySplit?: number; state?: string } | undefined;
  const reqs: unknown[] = [{
    addSheet: { properties: {
      sheetId, title: ws.name, index, hidden: ws.state === "hidden",
      gridProperties: { rowCount: rows + 20, columnCount: cols + 1, hideGridlines: view?.showGridLines === false, frozenRowCount: view?.state === "frozen" ? (view.ySplit ?? 0) : 0 },
    } },
  }];
  const data = Array.from({ length: rows }, (_, r) => ({ values: Array.from({ length: cols }, (_, c) => cellData(ws.getCell(r + 1, c + 1), gidOf)) }));
  // En tandas: una sola petición enorme tarda más en procesarse.
  for (let from = 0; from < rows; from += 200) {
    reqs.push({ updateCells: { range: { sheetId, startRowIndex: from, endRowIndex: Math.min(rows, from + 200), startColumnIndex: 0, endColumnIndex: cols }, rows: data.slice(from, from + 200), fields: "userEnteredValue,userEnteredFormat" } });
  }
  for (let c = 1; c <= cols; c++) {
    const column = ws.getColumn(c);
    const props: Record<string, unknown> = {};
    if (column.width) props.pixelSize = Math.round(column.width * 7 + 5);
    if (column.hidden) props.hiddenByUser = true;
    if (Object.keys(props).length) reqs.push({ updateDimensionProperties: { range: { sheetId, dimension: "COLUMNS", startIndex: c - 1, endIndex: c }, properties: props, fields: Object.keys(props).join(",") } });
  }
  for (let r = 1; r <= rows; r++) {
    const h = ws.getRow(r).height;
    if (h) reqs.push({ updateDimensionProperties: { range: { sheetId, dimension: "ROWS", startIndex: r - 1, endIndex: r }, properties: { pixelSize: Math.round((h * 4) / 3) }, fields: "pixelSize" } });
  }
  const merges = (ws.model as { merges?: string[] }).merges ?? [];
  for (const m of merges) reqs.push({ mergeCells: { range: gridRange(sheetId, m), mergeType: "MERGE_ALL" } });
  ws.eachRow({ includeEmpty: false }, (row) => row.eachCell((cell) => {
    const dv = cell.dataValidation;
    if (dv?.type !== "list" || !dv.formulae?.[0]) return;
    const { row: r, col: c } = decode(cell.address);
    // «"Por tomar,Yo lo tomo"»: lista escrita; lo demás es un rango.
    const formula = String(dv.formulae[0]);
    const condition = formula.startsWith('"')
      ? { type: "ONE_OF_LIST", values: formula.slice(1, -1).split(",").map((x) => ({ userEnteredValue: x })) }
      : { type: "ONE_OF_RANGE", values: [{ userEnteredValue: "=" + formula }] };
    reqs.push({ setDataValidation: {
      range: { sheetId, startRowIndex: r, endRowIndex: r + 1, startColumnIndex: c, endColumnIndex: c + 1 },
      rule: { condition, strict: dv.errorStyle === "stop", showCustomUi: true },
    } });
  }));
  // Botones de la Ficha: casillas de verificación (Excel no las tiene; allí quedan como FALSO).
  if (protect === "registrar") {
    for (const ref of REGISTRAR_BUTTONS) reqs.push({ setDataValidation: { range: gridRange(sheetId, ref), rule: { condition: { type: "BOOLEAN" } } } });
  }
  if (protect === "ficha") {
    for (const ref of FICHA_BUTTONS) reqs.push({ setDataValidation: { range: gridRange(sheetId, ref), rule: { condition: { type: "BOOLEAN" } } } });
  }
  const cfs = expressions(ws);
  let order = 0;
  for (const cf of cfs) {
    for (const rule of cf.rules) {
      if (rule.type !== "expression" || !rule.formulae?.[0]) continue;
      const format: Record<string, unknown> = {};
      if (rule.style?.fill?.type === "pattern" && rule.style.fill.bgColor?.argb) format.backgroundColor = rgb(rule.style.fill.bgColor.argb);
      if (rule.style?.font) format.textFormat = { ...(rule.style.font.color?.argb ? { foregroundColor: rgb(rule.style.font.color.argb) } : {}), ...(rule.style.font.bold ? { bold: true } : {}), ...(rule.style.font.strike ? { strikethrough: true } : {}) };
      reqs.push({ addConditionalFormatRule: { index: order++, rule: {
        ranges: cf.ref.split(/\s+/).map((ref) => gridRange(sheetId, ref)),
        booleanRule: { condition: { type: "CUSTOM_FORMULA", values: [{ userEnteredValue: "=" + otherSheetsIndirect(rule.formulae[0]) }] }, format },
      } } });
    }
  }
  if (protect) {
    reqs.push({ addProtectedRange: { protectedRange: {
      range: { sheetId }, warningOnly: true, description: "Se genera en cada respaldo: lo que se escriba aquí se pierde.",
      ...(ws.name === PANEL ? { unprotectedRanges: [gridRange(sheetId, "M2")] } : {}),
      ...(protect === "ficha" ? { unprotectedRanges: FICHA_INPUTS.map((ref) => gridRange(sheetId, ref)) } : {}),
      ...(protect === "registrar" ? { unprotectedRanges: REGISTRAR_INPUTS.map((ref) => gridRange(sheetId, ref)) } : {}),
    } } });
  }
  return reqs;
}

/** Sheets no acepta referencias a otras pestañas en el formato condicional: van con INDIRECT. */
function otherSheetsIndirect(formula: string) {
  return formula.replace(/('[^']+'|[A-Za-zÁÉÍÓÚÑáéíóúñ_][\wÁÉÍÓÚÑáéíóúñ]*)!(\$?[A-Z]{1,3}\$?\d*(?::\$?[A-Z]{1,3}\$?\d*)?)/g,
    (_, sheet: string, ref: string) => `INDIRECT("${sheet.replace(/"/g, '""')}!${ref}")`);
}

type Protect = "warn" | "ficha" | "registrar" | null;

/** Pestañas que el respaldo borra y vuelve a crear, en el orden en que deben quedar respecto de las demás. */
const PLACEMENT = (how: string, payments: string): { title: string; after: string | null; protect: Protect }[] => [
  { title: PANEL, after: null, protect: "warn" },
  { title: FICHA, after: PANEL, protect: "ficha" },
  { title: REGISTRAR, after: FICHA, protect: "registrar" },
  { title: how, after: REGISTRAR, protect: "warn" },
  { title: SNAPSHOT.jobs, after: payments, protect: "warn" },
  { title: SNAPSHOT.items, after: SNAPSHOT.jobs, protect: "warn" },
  { title: SNAPSHOT.payments, after: SNAPSHOT.items, protect: "warn" },
  { title: CALC, after: "", protect: "warn" },
];

/**
 * Regenera Panel, Ficha, Cómo usar, la copia del sistema y Cálculos en la hoja ya
 * creada. Ninguna fórmula de las hojas del equipo apunta a estas pestañas, así que
 * borrarlas y crearlas de nuevo no rompe nada; se conserva el id de cada una.
 */
export function regeneratedRequests(wb: ExcelJS.Workbook, grids: Grid[], tabs: { how: string; payments: string; once?: { title: string; after: string }[] }) {
  // Hojas del equipo que una planilla antigua no tiene: se crean una vez y luego no se tocan.
  const missing = (tabs.once ?? []).filter((o) => !grids.some((g) => g.title === o.title));
  const plan = [...missing.map((o) => ({ title: o.title, after: o.after, protect: null })), ...PLACEMENT(tabs.how, tabs.payments)];
  const titles = new Set(plan.map((p) => p.title));
  const used = new Set(grids.map((g) => g.sheetId));
  const ids = new Map<string, number>();
  let next = 710000;
  for (const p of plan) {
    const old = grids.find((g) => g.title === p.title);
    if (old) ids.set(p.title, old.sheetId);
    else {
      while (used.has(next)) next++;
      used.add(next);
      ids.set(p.title, next);
    }
  }
  const gidOf = (title: string) => ids.get(title) ?? grids.find((g) => g.title === title)?.sheetId;
  const requests: unknown[] = grids.filter((g) => titles.has(g.title)).map((g) => ({ deleteSheet: { sheetId: g.sheetId } }));
  const order = grids.filter((g) => !titles.has(g.title)).map((g) => g.title);
  for (const p of plan) {
    const ws = wb.getWorksheet(p.title);
    if (!ws) continue;
    const index = p.after === null ? 0 : p.after === "" ? order.length : order.indexOf(p.after) + 1 || order.length;
    order.splice(index, 0, p.title);
    requests.push(...sheetRequests(ws, ids.get(p.title)!, index, gidOf, p.protect));
  }
  for (const g of grids) {
    if (titles.has(g.title) || g.title === PANEL || g.title === FICHA || g.title === REGISTRAR) continue;
    requests.push({ updateSheetProperties: { properties: { sheetId: g.sheetId, hidden: true }, fields: "hidden" } });
  }
  // Primero se crean todas las pestañas: las listas de la Ficha y de Registrar apuntan a
  // Cálculos, que va al final, y Sheets rechaza una validación hacia una pestaña que aún no existe.
  const first = (r: unknown) => typeof r === "object" && r !== null && ("deleteSheet" in r || "addSheet" in r);
  // Sheets no deja borrar todas las pestañas visibles: en una hoja recién creada solo se ven
  // Panel, Ficha y Registrar. Se muestra una de las demás mientras tanto; al final se oculta.
  const kept = grids.filter((g) => !titles.has(g.title));
  const show = kept.length && kept.every((g) => g.hidden)
    ? [{ updateSheetProperties: { properties: { sheetId: kept[0].sheetId, hidden: false }, fields: "hidden" } }] : [];
  // Conserva los borradores dentro del mismo batch atómico. No pasan por el
  // servidor y un fallo no deja una copia temporal ni cambios a medias.
  while (used.has(next)) next++;
  const drafts = preserveFormValues(grids, next);
  const content = requests.filter(r => !first(r));
  const write = (r: unknown) => typeof r === "object" && r !== null && "updateCells" in r;
  return [
    ...show, ...drafts.save, ...requests.filter(first),
    ...content.filter(write), ...drafts.restore, ...content.filter(r => !write(r)),
  ];
}

function preserveFormValues(grids: Grid[], scratch: number) {
  const save: unknown[] = [];
  const restore: unknown[] = [];
  function keep(title: string, ref: string, offset: number, inputs: string[], previous: Record<string, string> = {}) {
    const grid = grids.find(g => g.title === title);
    if (!grid?.gridProperties) return;
    const source = gridRange(grid.sheetId, ref);
    if (source.endRowIndex > grid.gridProperties.rowCount || source.endColumnIndex > grid.gridProperties.columnCount) return;
    // En la plantilla anterior M2 era parte de la fecha, no un selector.
    if (title === PANEL && grid.merges?.some(m => m.startRowIndex <= 1 && m.endRowIndex > 1 && m.startColumnIndex <= 12 && m.endColumnIndex > 12)) return;
    const temp = (range: typeof source) => ({
      ...range, sheetId: scratch, startRowIndex: range.startRowIndex + offset, endRowIndex: range.endRowIndex + offset,
    });
    save.push({ copyPaste: { source, destination: temp(source), pasteType: "PASTE_VALUES" } });
    for (const input of inputs) {
      const destination = gridRange(grid.sheetId, input);
      const from = previous[input] ? gridRange(grid.sheetId, previous[input]) : destination;
      restore.push({ copyPaste: { source: temp(from), destination, pasteType: "PASTE_VALUES" } });
    }
  }
  // Solo valores editables. Nunca volver a marcar un botón ni pisar la fórmula «Hecho».
  keep(PANEL, "M2", 0, ["M2"]);
  keep(FICHA, "A1:J19", 0, ["C4", "H4", "H13:I13", "H14", "H15", "H16", "C19"]);
  // El medio del adelanto anterior ocupaba H13:I13. Tras la primera actualización
  // H13 contiene el tipo fijo e I13 es un selector independiente.
  const legacy = grids.find(g => g.title === REGISTRAR)?.merges?.some(m =>
    m.startRowIndex === 12 && m.endRowIndex === 13 && m.startColumnIndex === 7 && m.endColumnIndex === 9);
  keep(REGISTRAR, "A1:I32", 20,
    ["H4", "C6", "C7", "E7", "C9", "C10:C14", "I13", "H14", "H15", "H16", "B21:B32", "F21:F32"],
    legacy ? { I13: "H13", H14: "H11", H15: "H12", H16: "H14" } : {});
  if (save.length) {
    save.unshift({ addSheet: { properties: { sheetId: scratch, hidden: true, gridProperties: { rowCount: 52, columnCount: 13 } } } });
    restore.push({ deleteSheet: { sheetId: scratch } });
  }
  return { save, restore };
}

/* ---------- Registrar trabajo (como la Ficha: sin ventanas, funciona en el celular) ---------- */

export const REGISTRAR = "Registrar trabajo";
/** Limpiar monto y guardar el trabajo con su adelanto. */
export const REGISTRAR_BUTTONS = [...PAYMENT_BUTTONS, "B4"];
/** Lo que se puede escribir en Registrar trabajo. Igual que REG en scripts/planilla/Codigo.gs. */
export const REGISTRAR_INPUTS = ["H4:I4", "C6:F6", "C7:D7", "E7:F7", "C9:F9", "C10", "C11", "C12", "C13", "C14", ...PAYMENT_INPUTS, ...REGISTRAR_BUTTONS, "B21:E32", "F21:F32"];
const REG_ITEMS = { from: 21, to: 32 } as const;

export function buildRegistrar(ws: ExcelJS.Worksheet, c: PanelContext) {
  ws.views = [{ showGridLines: false, zoomScale: 100 }];
  ws.columns = formColumns();
  ws.getCell("K1").value = f(`'Panel'!$M$2`);
  surface(ws, "A1:J33", C.canvas);
  for (const ref of ["B6:F14", "G6:I8", "B19:I32"]) surface(ws, ref, C.white);
  surface(ws, "B20:I20", C.card);
  const label = (addr: string, text: string) => put(ws, addr, text, { color: C.sub, size: 10 });
  const { from, to } = REG_ITEMS;
  const items = `$H$${from}:$H$${to}`;

  // Arriba: título, leyenda y el código que se va a crear.
  block(ws, "B1", "E1", { text: "← Volver al Panel", hyperlink: `#${q(PANEL)}!A1` }, { align: "left", color: C.blue, size: 10 });
  block(ws, "B2", "E2", "Registrar trabajo", { size: 22, bold: true });
  block(ws, "B3", "F3", "Elige un cliente o escribe uno nuevo. Agrega los ítems del tarifario al final.", { color: C.sub, size: 10 });
  // Código: prefijo del tipo de servicio del primer ítem y el número siguiente (compartido por todos los tipos).
  const year = `TEXT(TODAY(),"yy")`;
  const prefix = `IFERROR(VLOOKUP(VLOOKUP($B$${from},${c.refs.tariff},2,FALSE),${q(c.tabs.how)}!$B:$C,2,FALSE),LEFT($B$${from},2))`;
  const lastUsed = `IFERROR(VALUE(REGEXEXTRACT(TEXTJOIN(" ",TRUE,${q(c.tabs.how)}!$B$1:$B$40),"Último número usado en \\d{4}: (\\d+)")),0)`;
  const codes = `${q(CALC)}!$${J.code}$2:$${J.code}$${c.snapshot.jobs.length + c.spare + 1}`;
  const maxSeq = `SUMPRODUCT(MAX((MID(${codes},3,2)=${year})*IFERROR(VALUE(MID(${codes},6,4)),0)))`;
  block(ws, "G2", "I2", f(`IF($B$${from}="","Elige un ítem",${prefix}&${year}&"-"&TEXT(MAX(${lastUsed},${maxSeq})+1,"000"))`), { size: 14, bold: true, color: C.blue, align: "right" });
  block(ws, "G3", "I3", f(`IF($B$${from}="","Código del trabajo","Se creará con este código")`), { color: C.sub, size: 10, align: "right" });
  // «Limpiar hoja»: casilla-botón que borra un trabajo a medio llenar (lo hace el script).
  put(ws, "B4", false, { ...button, align: "right" });
  block(ws, "C4", "E4", f(`IF($B$4=TRUE,"Limpiando…","Limpiar hoja")`), { ...button, align: "left" });
  put(ws, "G4", "Soy", { color: C.sub, bold: true, size: 11 });
  list(block(ws, "H4", "I4", "", edit), c.refs.people, "Quién eres", "No está en la lista del equipo.");
  // Franja de avisos (✓ guardado, ✕ no se guardó).
  block(ws, "B5", "I5", "", { bold: true, align: "center" });
  ws.addConditionalFormatting({ ref: "B5:I5", rules: [
    { type: "expression", priority: 1, formulae: [`LEFT($B$5,1)="✓"`], style: { fill: { type: "pattern", pattern: "solid", bgColor: { argb: C.greenFill } }, font: { color: { argb: C.greenInk }, bold: true } } },
    { type: "expression", priority: 2, formulae: [`LEFT($B$5,1)="✕"`], style: { fill: { type: "pattern", pattern: "solid", bgColor: { argb: C.redFill } }, font: { color: { argb: C.redInk }, bold: true } } },
  ] });

  // Cliente: de la lista o nuevo.
  put(ws, "B6", "Cliente", { bold: true });
  list(block(ws, "C6", "F6", "", edit), c.refs.clients, "Cliente", "No está en la lista: escríbelo abajo como cliente nuevo.");
  label("B7", "o cliente nuevo");
  block(ws, "C7", "D7", "", edit);
  block(ws, "E7", "F7", "", { ...edit, fmt: "@" });
  block(ws, "C8", "D8", "Nombre", { color: C.faint, size: 8 });
  block(ws, "E8", "F8", "WhatsApp (9 dígitos)", { color: C.faint, size: 8 });
  put(ws, "B9", "Descripción", { bold: true });
  block(ws, "C9", "F9", "", edit);
  put(ws, "B10", "Ciclo", { bold: true });
  const cycle = put(ws, "C10", "", { ...edit, align: "center" });
  cycle.dataValidation = { type: "whole", operator: "between", allowBlank: true, formulae: [1, 10], showErrorMessage: true, errorStyle: "stop", errorTitle: "Ciclo", error: "Un número del 1 al 10." };
  block(ws, "D10", "F10", f(`IF($C$10="","Obligatorio, del 1 al 10","Factor "&TEXT(IFERROR(VLOOKUP($C$10,${c.refs.factors},2,FALSE),1),"0.00"))`), { color: C.sub, size: 9 });
  put(ws, "B11", "Urgencia", { bold: true });
  list(put(ws, "C11", c.urgencies[0] ?? "Normal", edit), c.refs.urgency, "Urgencia", "Elige la urgencia de la lista.", true);
  block(ws, "D11", "F11", f(`"Recargo "&IFERROR(VLOOKUP($C$11,${c.refs.urgencyTable},2,FALSE),0)&" %"`), { color: C.sub, size: 9 });
  put(ws, "B12", "Entrega", { bold: true });
  const due = put(ws, "C12", "", { ...edit, fmt: "dd/mm/yyyy hh:mm" });
  due.dataValidation = { type: "date", operator: "greaterThan", allowBlank: true, formulae: [new Date(Date.UTC(2020, 0, 1))], showErrorMessage: true, errorStyle: "stop", errorTitle: "Entrega", error: "Escribe la fecha como 22/12/2026 18:00." };
  // La entrega la pone el script con el plazo de la urgencia (RF-57); se puede cambiar a mano.
  const hours = `IFERROR(VLOOKUP($C$11,${c.refs.urgencyTable},3,FALSE),0)`;
  block(ws, "D12", "F12", f(`"Plazo "&$C$11&": "&IF(MOD(${hours},24)=0,${hours}/24&IF(${hours}=24," día"," días"),${hours}&" h")&" · puedes cambiarla"`), { color: C.sub, size: 9 });
  put(ws, "B13", "Quién lo hace", { bold: true });
  list(put(ws, "C13", "Por tomar", edit), `"Por tomar,Yo lo tomo"`, "Quién lo hace", "Por tomar o Yo lo tomo.", true);
  put(ws, "B14", "Estado", { bold: true });
  list(put(ws, "C14", "Cotización", edit), `"Cotización,Confirmado"`, "Estado", "Cotización o Confirmado.", true);
  block(ws, "D14", "F14", f(`IF($C$14="Confirmado","Confirmado pide un adelanto del 50 % o más","")`), { color: C.sub, size: 9 });

  // Cuentas y adelanto, como en la Ficha.
  label("G6", "Subtotal");
  put(ws, "I6", f(`SUM(${items})`), { fmt: MONEY, align: "right" });
  label("G7", "Recargo");
  put(ws, "I7", f(`ROUND($I$6*IFERROR(VLOOKUP($C$11,${c.refs.urgencyTable},2,FALSE),0)/100,2)`), { fmt: MONEY, align: "right" });
  put(ws, "G8", "Total", { bold: true });
  block(ws, "H8", "I8", f(`$I$6+$I$7`), { fmt: MONEY, align: "right", color: C.blue, bold: true, size: 16 });
  paymentForm(ws, c, "adelanto");
  block(ws, "B17", "E17", { text: "Ver el último trabajo en la Ficha →", hyperlink: `#${q(FICHA)}!A1` }, { color: C.sub, size: 9 });

  // Ítems del tarifario: precio con el factor del ciclo si es «× ciclo».
  block(ws, "B19", "I19", "Ítems del trabajo", { bold: true, size: 14 });
  block(ws, "B20", "E20", "Ítem del tarifario", { color: C.sub, size: 9, bold: true, line: true });
  put(ws, "F20", "Cant.", { color: C.sub, size: 9, bold: true, line: true, align: "right" });
  put(ws, "G20", "Precio", { color: C.sub, size: 9, bold: true, line: true, align: "right" });
  put(ws, "H20", "Subtotal", { color: C.sub, size: 9, bold: true, line: true, align: "right" });
  put(ws, "I20", "", { line: true });
  for (let r = from; r <= to; r++) {
    list(block(ws, `B${r}`, `E${r}`, "", { ...edit, bold: false }), c.refs.items, "Ítem", "Elige un ítem del tarifario.", true);
    const qty = put(ws, `F${r}`, "", { ...edit, align: "right" });
    qty.dataValidation = { type: "whole", operator: "between", allowBlank: true, formulae: [1, 999], showErrorMessage: true, errorStyle: "stop", errorTitle: "Cantidad", error: "Una cantidad entera, 1 o más." };
    const unit = `IFERROR(VLOOKUP($B${r},${c.refs.tariff},4,FALSE),0)*IF(IFERROR(VLOOKUP($B${r},${c.refs.tariff},5,FALSE),"")="× ciclo",IFERROR(VLOOKUP($C$10,${c.refs.factors},2,FALSE),1),1)`;
    put(ws, `G${r}`, f(`IF($B${r}="","",ROUND(${unit},2))`), { fmt: MONEY, align: "right", color: C.sub });
    put(ws, `H${r}`, f(`IF($B${r}="","",ROUND(N($G${r})*IF(N($F${r})>0,$F${r},1),2))`), { fmt: MONEY, align: "right" });
    ws.getRow(r).height = 28;
  }
  // Adelanto y «Quién lo hace» solo cuentan con Confirmado (RF-58): con Cotización se ven apagados.
  const quiet = { fill: { type: "pattern" as const, pattern: "solid" as const, bgColor: { argb: C.card } }, font: { color: { argb: C.faint } } };
  ws.addConditionalFormatting({ ref: "B13:C13 G10:I17", rules: [{ type: "expression", priority: 1, formulae: [`$C$14<>"Confirmado"`], style: quiet }] });
  block(ws, "B15", "E15", f(`IF($C$14="Cotización","El adelanto y la asignación se activan al elegir Confirmado.","")`), { color: C.sub, size: 10 });
  ws.addConditionalFormatting({ ref: "C13", rules: [{ type: "expression", priority: 1, formulae: ['$C$13="Por tomar"'], style: { fill: { type: "pattern", pattern: "solid", bgColor: { argb: C.amberFill } }, font: { color: { argb: C.amberInk }, bold: true } } }] });
  const heights = [20, 32, 24, 32, 25, 30, 30, 28, 32, 30, 32, 32, 32, 32, 28, 30, 26, 32, 32, 22];
  heights.forEach((height, i) => { ws.getRow(i + 1).height = height; });
  finishDesign(ws, 10, 33, "$K$1");
}
