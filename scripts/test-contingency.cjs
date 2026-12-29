// node --require tsx/cjs scripts/test-contingency.cjs
/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
delete process.env.DATABASE_URL;
process.env.PGLITE_DIR = "memory://";
global.fetch = async () => { throw new Error("Sin acceso a la red en esta prueba"); };
const stub = (id, exports) => { require.cache[require.resolve(id)] = { loaded: true, exports }; };
stub("server-only", {});
stub("next/cache", { revalidatePath() {} });
const { dbReady, db, closeLocalDb } = require("@/db");
const { settings } = require("@/db/schema");
let viewer = { isAdmin: true };
stub("@/lib/auth-guard", { getCurrentUser: async () => viewer, AuthError: class extends Error {}, assertRealAdmin: () => db.query.users.findFirst() });
const drive = require("@/lib/drive");
const Excel = require("exceljs");
let book, sheetId, refreshCount = 0, unavailable = false, deleted = false;
const uploads = [];
let templateCopy = null, copies = 0;
const trashed = [];
let extraChildren = [];
let version = 1, downloads = 0;
stub("@/lib/drive", {
  ...drive,
  setPeruFormat: async () => {},
  ensureBackupsFolder: async () => "backups",
  // Orden de la raíz: en la prueba todo vive en «backups» y no hay carpetas repetidas.
  ensureRootFolder: async () => "backups",
  ensureChildFolder: async () => "backups",
  listChildFolders: async () => [],
  isInsideRoot: async () => true,
  moveFile: async () => { throw new Error("no debería mover nada"); },
  renameFile: async () => { throw new Error("no debería renombrar nada"); },
  listChildren: async () => [...(sheetId ? [{ id: sheetId, name: "Respaldo 2020-01-01" }] : []), ...extraChildren],
  deleteFile: async () => { deleted = true; },
  trashFile: async id => { trashed.push(id); },
  getFile: async id => ({ id, version: String(version), parents: ["backups"], mimeType: drive.SHEET_MIME }),
  uploadSpreadsheet: async ({ name, data, fileId }) => {
    assert.equal(fileId, undefined);
    uploads.push(name);
    if (name === "Planilla de contingencia") {
      book = new Excel.Workbook();
      await book.xlsx.load(data);
      sheetId = "shared";
      return { id: sheetId };
    }
    return { id: "backup-" + uploads.length };
  },
  copySpreadsheet: async (templateId, { name }) => {
    assert.equal(templateId, "plantilla");
    assert.equal(name, "Planilla de contingencia");
    if (!templateCopy) throw new drive.TemplateAccessError();
    copies++;
    sheetId = templateCopy;
    return { id: sheetId };
  },
  refreshReferences: async (id, build) => {
    assert.equal(id, sheetId);
    if (unavailable) throw new drive.DriveError("Sheets desactivado");
    const grids = book.worksheets.map(ws => ({ sheetId: ws.id, title: ws.name, hidden: ws.state === "hidden", gridProperties: { rowCount: ws.rowCount + 20, columnCount: ws.columnCount + 1 } }));
    const requests = build(grids);
    const tab = name => grids.find(g => g.title === name).sheetId;
    const generated = ["Panel", "Ficha", "Registrar trabajo", "Cómo usar", "Trabajos del sistema", "Ítems del sistema", "Pagos del sistema", "Cálculos"];
    const refs = ["Listas", "Tarifario", "Clientes registrados"];
    const written = new Set();
    const scratch = requests.find(r => r.addSheet && !r.addSheet.properties.title).addSheet.properties.sheetId;
    for (const request of requests) {
      const dest = request.updateCells?.range ?? request.copyPaste?.destination ?? request.appendDimension ?? request.deleteSheet;
      if (!dest || dest.sheetId === scratch) continue;
      const title = book.getWorksheet(dest.sheetId).name;
      assert.ok(generated.includes(title) || refs.includes(title), "No tocar las filas del equipo en " + title);
      if (request.updateCells) {
        if (refs.includes(title)) assert.equal(request.updateCells.fields, "userEnteredValue");
        written.add(title);
      }
    }
    assert.deepEqual([...written].sort(), [...generated, ...refs].sort());
    const restores = requests.map(r => r.copyPaste).filter(r => r?.source.sheetId === scratch);
    assert.ok(restores.every(r => r.pasteType === "PASTE_VALUES"));
    assert.ok(restores.some(r => r.destination.sheetId === tab("Panel") && r.destination.startColumnIndex === 12));
    assert.ok(restores.some(r => r.destination.sheetId === tab("Ficha") && r.destination.startRowIndex === 14));
    // Los borradores deben sobrevivir tanto al cambio de diseño como al siguiente respaldo.
    function restoredPayment(batch) {
      const addr = (g, offset = 0) => String.fromCharCode(g.startColumnIndex + 65) + (g.startRowIndex + 1 - offset);
      return Object.fromEntries(batch.map(r => r.copyPaste)
        .filter(r => r?.source.sheetId === scratch && r.destination.sheetId === tab("Registrar trabajo") && r.destination.startRowIndex >= 10 && r.destination.startRowIndex < 18)
        .map(r => [addr(r.destination), addr(r.source, 20)]));
    }
    assert.deepEqual(restoredPayment(requests), { I13: "I13", H14: "H14", H15: "H15", H16: "H16" });
    if (!refreshCount) {
      const old = grids.map(g => g.title !== "Registrar trabajo" ? g : { ...g, merges: [
        { startRowIndex: 12, endRowIndex: 13, startColumnIndex: 7, endColumnIndex: 9 },
      ] });
      assert.deepEqual(restoredPayment(build(old)), { I13: "H13", H14: "H11", H15: "H12", H16: "H14" });
    }
    assert.ok(requests.some(r => r.deleteSheet?.sheetId === scratch));
    for (const [name, buttons] of [["Ficha", 7], ["Registrar trabajo", 3], ["Panel", 0]]) {
      const props = requests.find(r => r.addSheet?.properties.title === name).addSheet.properties;
      assert.equal(props.gridProperties.frozenRowCount, 0);
      assert.notEqual(book.getWorksheet(name).views[0].state, "frozen");
      const controls = requests.map(r => r.setDataValidation).filter(d => d?.range.sheetId === tab(name));
      assert.equal(controls.filter(d => d.rule.condition.type === "BOOLEAN").length, buttons);
      assert.ok(controls.some(d => d.rule.condition.type.startsWith("ONE_OF_")));
      const cf = requests.map(r => r.addConditionalFormatRule?.rule).filter(r => r?.ranges[0].sheetId === tab(name));
      assert.ok(cf.some(r => r.booleanRule.condition.values[0].userEnteredValue.includes('="Noche"')));
    }
    assert.equal(book.getWorksheet("Panel").getCell("M2").text, "Día");
    assert.equal(book.getWorksheet("Cálculos").getCell("BK4").text, "Personalizado");
    for (const name of ["Ficha", "Registrar trabajo"]) {
      const ws = book.getWorksheet(name);
      assert.equal(ws.getCell("G10").text, "Registrar pago");
      assert.equal(ws.getCell("I13").dataValidation.type, "list");
      assert.equal(ws.getCell("H14").dataValidation.type, "list");
      assert.equal(ws.getCell("H16").numFmt, "@");
      assert.match(ws.getCell("H17").formula, /\$H\$15/);
      assert.match(ws.getCell("H17").formula, /\$J\$14/);
      assert.equal(ws.getCell("J14").value, false);
      assert.equal(ws.getCell("G18").value, false);
    }
    const reg = book.getWorksheet("Registrar trabajo");
    assert.equal(reg.getCell("H13").text, "Adelanto");
    assert.equal(reg.getCell("H18").text, "Guardar trabajo");
    assert.match(reg.getCell("I14").formula, /\$H\$8/);
    assert.match(reg.getCell("H17").formula, /Sin adelanto/);
    refreshCount++;
  },
  exportSheetAsXlsx: async id => {
    assert.equal(id, sheetId);
    downloads++;
    return Buffer.from(await book.xlsx.writeBuffer());
  },
});
const { runBackup, listBackups } = require("@/lib/data-io");
const { previewImport, applyImport, remakeSharedSheet } = require("@/actions/data");
const { GET } = require("@/app/api/contingencia/pendientes/route");
const pending = tag => GET(new Request("http://localhost/api/contingencia/pendientes", {
  headers: tag ? { "If-None-Match": tag } : {},
}));

// Ejecuta el mismo lector de la Ficha que está instalado en Apps Script, sin escribir en Drive.
function testPaymentForm() {
  const script = {};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "planilla", "Codigo.gs"), "utf8"), script);
  const cells = { C4: "PC26-059 · Cliente", I13: "Yape" };
  const form = { getRange: ref => ({
    getValue: () => cells[ref], getDisplayValue: () => String(cells[ref] ?? ""),
    clearContent: () => { cells[ref] = ""; },
  }) };
  const records = [];
  const payments = { getRange: () => ({ setNumberFormat() {} }) };
  Object.assign(script, {
    SpreadsheetApp: { getActive: () => ({ getSheetByName: () => payments }) },
    conCandado_: fn => fn(), exigirSoy_: () => "Admin", hoy_: () => new Date(),
    trabajo_: codigo => ({ codigo, pendiente: 40, pagado: 12 }),
    agregar_: (_, row) => records.push(row), columna_: () => 4, aviso_() {},
  });
  for (const [type, shortcut, amount, expected] of [
    ["Pago", "50 %", "", 20], ["Pago", "Todo", "", 40], ["Adelanto", "Personalizado", 15, 15],
    ["Pago", "Todo", 17.25, 17.25], ["Devolución", "50 %", "", 6], ["Devolución", "Todo", "", 12],
  ]) {
    Object.assign(cells, { H13: type, H14: shortcut, H15: amount, H16: "00042" });
    script.pagoDesdeFicha_(form);
    const saved = records.at(-1);
    assert.equal(saved.Monto, expected);
    assert.equal(saved["Código del trabajo"], "PC26-059");
    assert.equal(saved["Número de operación"], "00042");
    assert.equal(saved.Medio, "Yape");
    assert.equal(saved.Tipo, type);
    assert.deepEqual([cells.H14, cells.H15, cells.H16], ["", "", ""]);
  }
  cells.H14 = "Personalizado";
  assert.throws(() => script.pagoDesdeFicha_(form), /Escribe el monto/);
  cells.H15 = 13;
  assert.throws(() => script.pagoDesdeFicha_(form), /devolver más/);
  assert.equal(records.length, 6);
}

function testAdvance() {
  const script = { Date };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "planilla", "Codigo.gs"), "utf8"), script);
  const cells = { C6: "Cliente · 987654321", C10: 3, C12: new Date(Date.now() + 86400000),
    C14: "Confirmado", H8: 40, H13: "Adelanto", I13: "Plin", H16: "00042" };
  const saved = [];
  const sheet = {
    getName: () => "Registrar trabajo",
    getRange: ref => ({
      getSheet: () => sheet, getA1Notation: () => ref,
      getRow: () => Number(ref.slice(1)), getLastRow: () => Number(ref.slice(1)),
      getColumn: () => ref.charCodeAt(0) - 64, getLastColumn: () => ref.charCodeAt(0) - 64,
      getValue: () => cells[ref], getDisplayValue: () => String(cells[ref] ?? ""),
      getDisplayValues: () => [["VAL-01", "", "", "", 1]], activate() { cells.focus = ref; },
      clearContent() { cells[ref] = ""; }, setValue(value) { cells[ref] = value; },
    }),
    getRangeList: refs => ({ clearContent() { refs.forEach(ref => sheet.getRange(ref).clearContent()); } }),
  };
  Object.assign(script, {
    SpreadsheetApp: { flush() {}, getActive: () => ({ getSheetByName: () => null, getSpreadsheetTimeZone: () => "America/Lima" }) },
    Utilities: { formatDate: () => "2030-04-01T10:00" },
    exigirSoy_: () => "Admin", entregaPorPlazo_() {}, etiquetaTrabajo_() {}, aviso_(msg, error) { if (error) throw Error(msg); },
    crearTrabajo(f) { saved.push(f); return { codigo: "VAL26-001", mensaje: "Listo" }; },
  });
  for (const [shortcut, amount, expected] of [["50 %", "", 20], ["Todo", "", 40], ["Personalizado", 28.25, 28.25], ["Todo", 30, 30]]) {
    Object.assign(cells, { H14: shortcut, H15: amount });
    const f = script.formRegistrar_(sheet);
    assert.deepEqual([f.adelanto, f.medio, f.operacion], [expected, "Plin", "00042"]);
  }
  cells.C14 = "Cotización";
  assert.equal(script.formRegistrar_(sheet).adelanto, 0);
  cells.C14 = "Confirmado";
  cells.H15 = -1;
  assert.throws(() => script.formRegistrar_(sheet), /importe positivo/);
  const click = ref => script.onEdit({ range: sheet.getRange(ref), value: "TRUE" });
  click("J14");
  assert.deepEqual([cells.H14, cells.H15, cells.J14, cells.focus, cells.H16], ["", "", false, "H15", "00042"]);
  assert.throws(() => script.formRegistrar_(sheet), /falta el adelanto/);
  cells.H15 = 25;
  click("G18");
  assert.equal(saved.length, 1);
  assert.deepEqual([saved[0].adelanto, saved[0].medio, saved[0].operacion], [25, "Plin", "00042"]);
  assert.deepEqual([cells.H15, cells.H16, cells.G18, cells.I13], ["", "", false, "Plin"]);

  // Cantidad por defecto: 1 al elegir el ítem, se respeta la que ya hay y se borra con el ítem.
  const pick = (ref, value) => { cells[ref] = value; script.onEdit({ range: sheet.getRange(ref), value }); };
  pick("B21", "VAL-01 · Lámina");
  assert.equal(cells.F21, 1);
  cells.F21 = 3;
  pick("B21", "VAL-02 · Panel");
  assert.equal(cells.F21, 3);
  pick("B21", "");
  assert.equal(cells.F21, "");
  pick("B33", "fuera");
  assert.equal(cells.F33, undefined);

  // «Limpiar hoja» borra el trabajo a medio llenar y se desmarca sola.
  Object.assign(cells, { C7: "julio", E7: "987654321", C9: "Lámina", C10: 3, B21: "VAL-01 · Lámina", F21: 2, H15: 50 });
  click("B4");
  assert.deepEqual([cells.C7, cells.E7, cells.C9, cells.C10, cells.H15, cells.B4, cells.C14], ["", "", "", "", "", false, "Cotización"]);
}

// Registrar trabajo: todo o nada, y un WhatsApp ya registrado con el mismo nombre es ese cliente.
function testAtomicCreate() {
  const script = { Date };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "planilla", "Codigo.gs"), "utf8"), script);
  const book = {};
  const makeSheet = (name, headers) => {
    const rows = [headers];
    const sheet = {
      rows, fail: null,
      getName: () => name,
      getLastColumn: () => rows[0].length, getMaxRows: () => 100, insertRowsAfter() {},
      getRange: (r, c, nr = 1, nc = 1) => ({
        getDisplayValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => String(rows[r - 1 + i]?.[c - 1 + j] ?? ""))),
        setValue(v) {
          if (sheet.fail && rows[0][c - 1] === sheet.fail) throw Error("La celda viola la validación");
          (rows[r - 1] ??= [])[c - 1] = v;
        },
        clearContent() { if (rows[r - 1]) rows[r - 1][c - 1] = ""; },
        setNumberFormat() {},
      }),
    };
    book[name] = sheet;
    return sheet;
  };
  makeSheet("Clientes nuevos", ["Nombre", "WhatsApp", "Universidad", "Carrera", "Ciclo"]);
  makeSheet("Trabajos nuevos", ["Código", "WhatsApp del cliente", "Descripción", "Ciclo", "Curso", "Profesor", "Sección", "Fecha de entrega", "Urgencia", "Responsable", "Adicional", "Precio final"]);
  makeSheet("Ítems", ["Código del trabajo", "Ítem", "Cantidad"]);
  makeSheet("Pagos", ["Código del trabajo", "Tipo", "Monto", "Fecha", "Medio", "Número de operación", "Quién lo registró"]);
  makeSheet("Cambios de estado", ["Código", "Nuevo estado", "Fecha y hora", "Quién"]);
  let known = [];
  Object.assign(script, {
    SpreadsheetApp: { flush() {}, getActive: () => ({ getSheetByName: n => book[n], getSpreadsheetTimeZone: () => "America/Lima" }) },
    Utilities: { parseDate: () => new Date(Date.now() + 86400000) },
    conCandado_: fn => fn(), exigirSoy_: () => "Admin", hoy_: () => new Date(), siguienteCodigo_: () => "LA26-001",
    clientes_: () => known,
    datos: () => ({ tarifario: [{ item: "LA-01 · Lámina", categoria: "Láminas", precio: 50, ciclo: false }], factores: {}, urgencias: [], prefijos: { "Láminas": "LA" } }),
  });
  const form = { cliente: { nuevo: true, nombre: "julio", whatsapp: "987654321" }, descripcion: "Lámina de prueba", ciclo: 3,
    entrega: "2030-01-01T10:00", items: [{ item: "LA-01 · Lámina", cantidad: 1 }], estadoInicial: "Cotización" };
  const filled = name => book[name].rows.slice(1).filter(r => r.some(v => v !== "" && v !== undefined)).length;
  book["Ítems"].fail = "Cantidad";
  assert.throws(() => script.crearTrabajo(form), /validación/);
  assert.deepEqual(["Clientes nuevos", "Trabajos nuevos", "Ítems", "Cambios de estado"].map(filled), [0, 0, 0, 0]);
  book["Ítems"].fail = null;
  assert.equal(script.crearTrabajo(form).codigo, "LA26-001");
  assert.deepEqual(["Clientes nuevos", "Trabajos nuevos", "Ítems"].map(filled), [1, 1, 1]);

  known = [{ nombre: "Julio", whatsapp: "987654321" }];
  const cells = { C7: "julio ", E7: "987 654 321" };
  const sheet = { getRange: ref => ({ getValue: () => cells[ref] ?? "", getDisplayValue: () => String(cells[ref] ?? ""), getDisplayValues: () => [] }) };
  assert.throws(() => script.formRegistrar_(sheet, script.REG), /ciclo/);
  cells.C7 = "Pedro";
  assert.throws(() => script.formRegistrar_(sheet, script.REG), /ya es de Julio/);
}

async function test() {
  testPaymentForm();
  testAdvance();
  testAtomicCreate();
  await dbReady();
  await db.update(settings).set({ driveRootFolderId: "test", driveRefreshTokenEnc: "test" });
  const first = await runBackup();
  assert.equal(first.referenceWarning, null);
  for (const user of [null, { isAdmin: false }, { isAdmin: true, demo: true }, { isAdmin: true, viewAsEmployee: true }]) {
    viewer = user;
    assert.equal((await pending()).status, 403);
  }
  viewer = { isAdmin: true };
  const empty = await pending();
  assert.deepEqual(await empty.json(), { valid: 0, errors: 0 });
  const tag = empty.headers.get("ETag");
  assert.ok(tag);
  const reads = downloads;
  assert.equal((await pending(tag)).status, 304);
  assert.equal(downloads, reads);
  const form = new FormData();
  form.set("mode", "contingencia");
  form.set("shared", "1");
  async function review() {
    const res = await previewImport(form);
    assert.ok(res.ok, res.error);
    form.set("revision", res.data.revision);
    return res.data;
  }
  assert.equal((await review()).items.length, 0);
  book.getWorksheet("Clientes nuevos").getRow(2).values = ["Cliente 8", "986532143"];
  const code = "PL26-997";
  const jobs = book.getWorksheet("Trabajos nuevos");
  jobs.getCell("A2").value = code;
  jobs.getCell("B2").value = "986532143 · Cliente 8";
  jobs.getCell("C2").value = "Prueba de contingencia";
  jobs.getCell("H2").value = "2026-12-19 15:00";
  jobs.getCell("P2").value = 500;
  book.getWorksheet("Ítems").getRow(2).values = [code, book.getWorksheet("Tarifario").getCell("A2").text, 1];
  const payments = book.getWorksheet("Pagos");
  const payment = [code, "Pago", 10, "2026-12-19", "Yape"];
  payments.getRow(2).values = payment;
  version++;
  assert.deepEqual(await (await pending(tag)).json(), { valid: 3, errors: 0 });
  const before = await review();
  assert.equal(before.valid, 3, JSON.stringify(before.items));
  payments.getRow(3).values = [...payment];
  payments.getCell("C3").value = "inválido";
  const backup = await runBackup();
  assert.equal(backup.referenceWarning, null);
  assert.equal(refreshCount, 2); // La creación también aplica las casillas nativas de Sheets.
  assert.equal(deleted, false);
  assert.deepEqual(await listBackups(), []);
  assert.match((await applyImport(form)).error, /cambiaron/);
  const partial = await review();
  assert.equal(partial.errors, 1);
  version++;
  const mixed = await pending();
  assert.deepEqual(await mixed.json(), { valid: partial.valid, errors: partial.errors });
  const result = await applyImport(form);
  assert.ok(result.ok, result.error);
  assert.equal(result.data.pagos, 1);
  assert.deepEqual(await (await pending(mixed.headers.get("ETag"))).json(), { valid: 0, errors: 1 });
  const retry = await review();
  assert.equal(retry.previous, 4);
  assert.equal(retry.valid, 0);
  assert.equal(retry.errors, 1);
  payments.getCell("C3").value = 15;
  book.getWorksheet("Cambios de estado").getRow(2).values = [code, "En proceso", "2026-12-19 13:00"];
  const second = await review();
  assert.equal(second.valid, 2, JSON.stringify(second.items));
  // Fuerza un fallo después de insertar el recibo y comprueba la reversión.
  const { sql } = require("drizzle-orm");
  await db.execute(sql.raw("ALTER TABLE payments ADD CONSTRAINT reject_test CHECK (amount <> 15) NOT VALID"));
  const original = console.error;
  let failed;
  try {
    console.error = () => {};
    failed = await applyImport(form);
  } finally {
    console.error = original;
  }
  assert.equal(failed.ok, false);
  assert.equal((await db.query.imports.findMany()).length, 1);
  await db.execute(sql.raw("ALTER TABLE payments DROP CONSTRAINT reject_test"));
  const results = await Promise.all([applyImport(form), applyImport(form)]);
  assert.equal(results.filter(r => r.ok).length, 1);
  assert.equal((await review()).items.length, 0);
  assert.equal((await db.query.imports.findMany()).length, 2);
  assert.deepEqual(await (await pending()).json(), { valid: 0, errors: 0 });
  const job = await db.query.jobs.findFirst({ where: (j, { eq }) => eq(j.code, code) });
  const applied = await db.query.payments.findMany({ where: (p, { eq }) => eq(p.jobId, job.id) });
  assert.equal(applied.length, 2);
  assert.equal(applied.reduce((sum, p) => sum + Number(p.amount), 0), 25);
  payments.getCell("C2").value = 90;
  assert.match((await previewImport(form)).error, /Pagos:2/);
  assert.equal((await pending()).status, 409);
  unavailable = true;
  assert.match((await runBackup()).referenceWarning, /Sheets desactivado/);
  assert.equal(uploads.filter(name => name === "Planilla de contingencia").length, 1);

  // Plantilla con el script: si la app no puede leerla, el respaldo sube la hoja y avisa;
  // si puede, la copia (trae el menú Trampil) y no sube nada.
  unavailable = false;
  process.env.SHEETS_TEMPLATE_ID = "plantilla";
  await db.update(settings).set({ driveContingencyFileId: null });
  assert.match((await runBackup()).referenceWarning, /sin el menú Trampil/);
  assert.equal(uploads.filter(name => name === "Planilla de contingencia").length, 2);
  await db.update(settings).set({ driveContingencyFileId: null });
  templateCopy = "copia";
  assert.equal((await runBackup()).referenceWarning, null);
  assert.equal(copies, 1);
  assert.equal(uploads.filter(name => name === "Planilla de contingencia").length, 2);
  assert.equal((await db.query.settings.findFirst()).driveContingencyFileId, "copia");

  // Rehacer la hoja: lo que no se importó se descarta y queda anotado.
  book.getWorksheet("Clientes nuevos").getRow(2).values = ["Cliente rehacer", "912345670"];
  version++;
  templateCopy = "copia-2";
  const remade = await remakeSharedSheet();
  assert.equal(remade.ok, true, JSON.stringify(remade));
  assert.equal(copies, 2);
  assert.deepEqual(trashed, ["copia"]);
  assert.equal((await db.query.settings.findFirst()).driveContingencyFileId, "copia-2");
  const remakeLog = await db.query.auditLog.findFirst({ where: (a, { eq }) => eq(a.action, "rehacer_planilla") });
  assert.equal(remakeLog.before.discarded.valid, 1);
  assert.equal(await db.query.clients.findFirst({ where: (c, { eq }) => eq(c.name, "Cliente rehacer") }), undefined);

  // Un respaldo por día: el del mismo día que ya había va a la papelera (los demás no se tocan).
  const { todayLima } = require("@/lib/dates");
  extraChildren = [{ id: "viejo-hoy", name: `Respaldo ${todayLima()}` }, { id: "ayer", name: "Respaldo 2999-01-01" }];
  const daily = await runBackup();
  assert.deepEqual(trashed, ["copia", "viejo-hoy"]);
  assert.deepEqual(daily.removed, [`Respaldo ${todayLima()}`]);
  extraChildren = [];
  delete process.env.SHEETS_TEMPLATE_ID;
  console.log("OK: respaldo, referencias, cambios simultáneos, pagos, reintentos, bloqueo de conflictos y plantilla con script");
}
test().catch(error => { console.error(error); process.exitCode = 1; }).finally(closeLocalDb);
