// node --require tsx/cjs scripts/test-payment-receipts.cjs
/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const { and, eq, isNull } = require("drizzle-orm");
delete process.env.DATABASE_URL;
process.env.PGLITE_DIR = "memory://";
process.env.DRIVE_ENCRYPTION_KEY = "test".repeat(10);
const stub = (id, exports) => { require.cache[require.resolve(id)] = { loaded: true, exports }; };
stub("server-only", {});
stub("next/cache", { revalidatePath() {} });
stub("next/headers", { headers: async () => new Headers({ origin: "https://example.test" }) });
const { db, dbReady, closeLocalDb } = require("@/db");
const { settings, payments, auditLog, jobFiles } = require("@/db/schema");
const { encrypt } = require("@/lib/crypto");
class AuthError extends Error {}
let admin;
stub("@/lib/auth-guard", { AuthError, getCurrentUser: () => admin, assertRealAdmin() {
  if (!admin) throw new AuthError("Solo admin");
  return admin;
} });
const { beginReceipt, finishReceipt } = require("@/actions/payment-receipts");
const { GET } = require("@/app/api/pagos/[id]/comprobante/route");
const files = new Map();
global.fetch = async (url, init) => {
  if (url.includes("oauth2.googleapis.com")) return Response.json({ access_token: "test", expires_in: 3600 });
  const id = "drive-" + files.size;
  if (init.method === "POST") {
    const meta = JSON.parse(init.body);
    if (url.includes("uploadType=resumable")) {
      assert.equal(init.headers.Origin, "https://example.test");
      files.set(id, { ...meta, id, size: init.headers["X-Upload-Content-Length"], mimeType: init.headers["X-Upload-Content-Type"] });
      return new Response(null, { headers: { location: "https://example.test/" + id } });
    }
    files.set(id, { ...meta, id });
    return Response.json({ id });
  }
  const u = new URL(url);
  // Listados (Trabajos / año): «'padre' in parents», con nombre y tipo opcionales.
  if (u.pathname.endsWith("/files") && u.searchParams.get("q")) {
    const q = u.searchParams.get("q");
    const parent = /'([^']+)' in parents/.exec(q)[1];
    const name = /name = '([^']+)'/.exec(q)?.[1];
    const mime = /mimeType = '([^']+)'/.exec(q)?.[1];
    return Response.json({ files: [...files.values()].filter(f => f.parents?.includes(parent) && (!name || f.name === name) && (!mime || f.mimeType === mime)) });
  }
  const file = files.get(u.pathname.split("/").pop());
  if (file && new URL(url).searchParams.get("alt") === "media") {
    return new Response(new Uint8Array(Number(file.size)), { headers: { "Content-Type": file.mimeType } });
  }
  return file ? Response.json(file) : new Response(null, { status: 404 });
};

async function run() {
  await dbReady();
  const p = await db.query.payments.findFirst({ where: and(isNull(payments.voidedAt), isNull(payments.deletedAt)) });
  const begin = () => beginReceipt(p.id, "image/png", 2048);
  assert.equal((await begin()).error, "Solo admin");
  admin = await db.query.users.findFirst();
  assert.equal((await begin()).ok, false);
  await db.update(settings).set({ driveRootFolderId: "root", driveRefreshTokenEnc: encrypt("test") });
  assert.equal((await beginReceipt(p.id, "text/html", 2)).ok, false);
  assert.equal((await beginReceipt(p.id, "image/png", 11000000)).ok, false);
  const a = await begin(), b = await begin();
  assert.equal(a.ok, true, a.error);
  assert.equal(b.ok, true, b.error);
  const fileId = a.data.url.split("/").pop();
  const otherId = b.data.url.split("/").pop();
  const save = () => finishReceipt(a.data.ticket, fileId);
  assert.equal((await finishReceipt(a.data.ticket, otherId)).ok, false);
  const file = files.get(fileId);
  assert.equal(files.get(file.parents[0]).name, "Pagos");
  // RF-23: la carpeta del trabajo queda en Trabajos / año, dentro de la raíz.
  const jobFolder = files.get(files.get(file.parents[0]).parents[0]);
  const yearFolder = files.get(jobFolder.parents[0]);
  assert.match(yearFolder.name, /^\d{4}$/);
  assert.equal(files.get(yearFolder.parents[0]).name, "Trabajos");
  assert.deepEqual(files.get(yearFolder.parents[0]).parents, ["root"]);
  assert.equal([...files.values()].filter(f => f.name === "Trabajos").length, 1);
  file.size = "7";
  assert.equal((await save()).ok, false);
  file.size = "2048";
  const saved = await save();
  assert.equal(saved.ok, true, saved.error);
  assert.equal((await save()).ok, true);
  assert.equal((await finishReceipt(b.data.ticket, otherId)).ok, false);
  assert.equal((await begin()).ok, false);
  const after = await db.query.payments.findFirst({ where: eq(payments.id, p.id) });
  assert.equal(after.receiptLink, saved.data.link);
  assert.equal(after.receiptFileId, fileId);
  assert.deepEqual(after.reviewedAt, p.reviewedAt);
  assert.equal(after.amount, p.amount);
  assert.equal((await db.select().from(jobFiles).where(eq(jobFiles.paymentId, p.id))).length, 1);
  assert.equal((await db.select().from(auditLog).where(eq(auditLog.entityId, p.id))).filter(h => h.summary.includes("comprobante")).length, 1);
  const read = (id = p.id) => GET(new Request("https://example.test"), { params: Promise.resolve({ id }) });
  assert.equal((await read()).status, 403);
  admin = { ...admin, isAdmin: true, demo: true };
  assert.equal((await read()).status, 403);
  admin = { ...admin, demo: false, viewAsEmployee: true };
  assert.equal((await read()).status, 403);
  admin.viewAsEmployee = false;
  assert.equal((await read(fileId)).status, 404);
  assert.equal((await read(crypto.randomUUID())).status, 404);
  const image = await read();
  assert.equal(image.status, 200);
  assert.equal(image.headers.get("content-type"), "image/png");
  assert.match(image.headers.get("cache-control"), /no-store/);
  assert.equal((await image.arrayBuffer()).byteLength, 2048);
  file.mimeType = "text/html";
  assert.equal((await read()).status, 415);
  file.mimeType = "application/pdf";
  assert.equal((await read()).headers.get("content-type"), "application/pdf");
  file.trashed = true;
  assert.equal((await read()).status, 404);
  file.trashed = false;
  await db.update(jobFiles).set({ deletedAt: new Date() }).where(eq(jobFiles.paymentId, p.id));
  assert.equal((await read()).status, 404);
  console.log("OK: visor privado, PDF, permisos, Drive simulado, comprobante, validación, historial y reintentos.");
}
run().catch(e => { console.error(e); process.exitCode = 1; }).finally(closeLocalDb);
