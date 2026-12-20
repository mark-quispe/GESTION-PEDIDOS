// node --require tsx/cjs scripts/test-contingency.cjs
/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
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
let version = 1, downloads = 0;
stub("@/lib/drive", {
  ...drive,
  ensureBackupsFolder: async () => "backups",
  listChildren: async () => sheetId ? [{ id: sheetId, name: "Respaldo 2020-01-01" }] : [],
  deleteFile: async () => { deleted = true; },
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
  refreshReferences: async (id, build) => {
    assert.equal(id, sheetId);
    if (unavailable) throw new drive.DriveError("Sheets desactivado");
    const grids = book.worksheets.map(ws => ({ sheetId: ws.id, title: ws.name, gridProperties: { rowCount: 2, columnCount: 3 } }));
    const names = build(grids).map(request => {
      const update = request.updateCells;
      if (update) assert.equal(update.fields, "userEnteredValue");
      return book.getWorksheet(update?.range.sheetId ?? request.appendDimension.sheetId).name;
    });
    assert.deepEqual([...new Set(names)].sort(), ["Cómo usar", "Listas", "Tarifario", "Clientes registrados"].sort());
    refreshCount++;
  },
  exportSheetAsXlsx: async id => {
    assert.equal(id, sheetId);
    downloads++;
    return Buffer.from(await book.xlsx.writeBuffer());
  },
});
const { runBackup, listBackups } = require("@/lib/data-io");
const { previewImport, applyImport } = require("@/actions/data");
const { GET } = require("@/app/api/contingencia/pendientes/route");
const pending = tag => GET(new Request("http://localhost/api/contingencia/pendientes", {
  headers: tag ? { "If-None-Match": tag } : {},
}));

async function test() {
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
  assert.equal(refreshCount, 1);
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
  console.log("OK: respaldo, referencias, cambios simultáneos, pagos, reintentos y bloqueo de conflictos");
}
test().catch(error => { console.error(error); process.exitCode = 1; }).finally(closeLocalDb);
