import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { jobs, settings } from "@/db/schema";
import { decrypt } from "@/lib/crypto";
import { getSettings } from "@/lib/settings";

/**
 * Google Drive con la cuenta del admin y el permiso mínimo `drive.file` (RNF-09).
 * Todo lo que el sistema crea queda dentro de la carpeta raíz elegida con el Picker (RF-22).
 */

export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";
const API = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3";
export const FOLDER_MIME = "application/vnd.google-apps.folder";
export const SHEET_MIME = "application/vnd.google-apps.spreadsheet";
export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export class DriveError extends Error {}
/** RF-30 */
export class DriveDisconnectedError extends DriveError {
  constructor() {
    super("Drive desconectado, vuelve a conectarlo en Configuración.");
  }
}
export class DriveNotConfiguredError extends DriveError {
  constructor() {
    super("Drive no está conectado todavía. El admin debe conectarlo en Configuración.");
  }
}

export { getSettings };

export type DriveState = "sin_conectar" | "sin_carpeta" | "conectado" | "desconectado";

export function driveState(s: Awaited<ReturnType<typeof getSettings>>): DriveState {
  if (!s.driveRefreshTokenEnc) return "sin_conectar";
  if (s.driveDisconnectedAt) return "desconectado";
  if (!s.driveRootFolderId) return "sin_carpeta";
  return "conectado";
}

/* ---------- OAuth ---------- */

let cachedToken: { value: string; expires: number } | null = null;

export function forgetAccessToken() {
  cachedToken = null;
}

async function markDisconnected() {
  cachedToken = null;
  await db.update(settings).set({ driveDisconnectedAt: new Date() }).where(eq(settings.id, 1));
}

export async function exchangeCode(code: string, redirectUri: string) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.AUTH_GOOGLE_ID!,
      client_secret: process.env.AUTH_GOOGLE_SECRET!,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });
  if (!res.ok) throw new DriveError("Google no aceptó la conexión. Inténtalo otra vez.");
  return (await res.json()) as { access_token: string; refresh_token?: string; expires_in: number; id_token?: string; scope: string };
}

/** Access token de corta duración a partir del refresh token cifrado. */
export async function getAccessToken(): Promise<string> {
  if (cachedToken && cachedToken.expires > Date.now() + 60_000) return cachedToken.value;
  const s = await getSettings();
  if (!s.driveRefreshTokenEnc) throw new DriveNotConfiguredError();
  if (s.driveDisconnectedAt) throw new DriveDisconnectedError();
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.AUTH_GOOGLE_ID!,
      client_secret: process.env.AUTH_GOOGLE_SECRET!,
      refresh_token: decrypt(s.driveRefreshTokenEnc),
      grant_type: "refresh_token",
    }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    if (body.error === "invalid_grant" || res.status === 400 || res.status === 401) {
      await markDisconnected();
      throw new DriveDisconnectedError();
    }
    throw new DriveError("No se pudo hablar con Google Drive. Inténtalo en unos minutos.");
  }
  const json = (await res.json()) as { access_token: string; expires_in: number };
  cachedToken = { value: json.access_token, expires: Date.now() + json.expires_in * 1000 };
  return json.access_token;
}

/* ---------- Llamadas a la API ---------- */

async function driveFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const token = await getAccessToken();
  const res = await fetch(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token}` } });
  if (res.status === 401) {
    await markDisconnected();
    throw new DriveDisconnectedError();
  }
  return res;
}

async function json<T>(res: Response, what: string): Promise<T> {
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    console.error(`Drive: ${what} falló`, res.status, text);
    // Solo mensajes controlados de la aplicación llegan al historial del estudio.
    if (/"reason"\s*:\s*"storageQuotaExceeded"/.test(text)) {
      throw new DriveError("Drive se quedó sin espacio. Libera espacio y vuelve a intentarlo.");
    }
    if (res.status === 429 || /"reason"\s*:\s*"(userRateLimitExceeded|rateLimitExceeded)"/.test(text)) {
      throw new DriveError("Drive limitó las solicitudes. Espera unos minutos y vuelve a intentarlo.");
    }
    if (/"reason"\s*:\s*"(insufficientFilePermissions|insufficientPermissions)"/.test(text)) {
      throw new DriveError(`Faltan permisos para ${what}. Revisa el acceso a la carpeta en Drive.`);
    }
    if (res.status >= 500) throw new DriveError("Drive tuvo un error temporal. Vuelve a intentarlo en unos minutos.");
    throw new DriveError(`Drive no pudo ${what}.`);
  }
  return (await res.json()) as T;
}

export type DriveFile = {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  webViewLink?: string;
  parents?: string[];
  trashed?: boolean;
  version?: string;
  createdTime?: string;
};

const FILE_FIELDS = "id,name,mimeType,size,webViewLink,parents,trashed,createdTime";

export async function getFile(id: string): Promise<DriveFile | null> {
  const res = await driveFetch(`${API}/files/${encodeURIComponent(id)}?fields=${FILE_FIELDS},version&supportsAllDrives=true`);
  if (res.status === 404) return null;
  return json<DriveFile>(res, "leer el archivo");
}

/** Transmite el contenido al visor sin exponer la sesión de Drive al navegador. */
export function readDriveFile(id: string, signal: AbortSignal) {
  return driveFetch(`${API}/files/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`, {
    cache: "no-store", signal,
  });
}

/** RF-31: la carpeta existe y no está en la papelera. */
export async function folderExists(id: string | null | undefined) {
  if (!id) return false;
  const f = await getFile(id);
  return !!f && !f.trashed;
}

export async function createFolder(name: string, parentId: string): Promise<string> {
  const res = await driveFetch(`${API}/files?fields=id&supportsAllDrives=true`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, mimeType: FOLDER_MIME, parents: [parentId] }),
  });
  return (await json<{ id: string }>(res, "crear la carpeta")).id;
}

export async function listChildren(parentId: string, extraQuery = ""): Promise<DriveFile[]> {
  const q = `'${parentId}' in parents and trashed = false${extraQuery ? ` and ${extraQuery}` : ""}`;
  const out: DriveFile[] = [];
  let pageToken = "";
  do {
    const params = new URLSearchParams({ q, fields: `nextPageToken,files(${FILE_FIELDS})`, pageSize: "200", orderBy: "createdTime" });
    if (pageToken) params.set("pageToken", pageToken);
    const res = await driveFetch(`${API}/files?${params}`);
    const page = await json<{ files: DriveFile[]; nextPageToken?: string }>(res, "listar la carpeta");
    out.push(...page.files);
    pageToken = page.nextPageToken ?? "";
  } while (pageToken);
  return out;
}

export async function trashFile(id: string) {
  const res = await driveFetch(`${API}/files/${encodeURIComponent(id)}?supportsAllDrives=true`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ trashed: true }),
  });
  if (res.status !== 404) await json(res, "mover el archivo a la papelera");
}

export async function deleteFile(id: string) {
  const res = await driveFetch(`${API}/files/${encodeURIComponent(id)}`, { method: "DELETE" });
  if (!res.ok && res.status !== 404) throw new DriveError("Drive no pudo borrar el archivo.");
}

/**
 * RNF-08: el servidor solo abre la sesión de subida reanudable; el navegador
 * envía el archivo directo a Google (Vercel no acepta más de 4.5 MB).
 */
export async function startResumableUpload(opts: { name: string; mimeType: string; size: number; parentId: string; origin: string }) {
  const res = await driveFetch(`${UPLOAD}/files?uploadType=resumable&fields=${FILE_FIELDS}&supportsAllDrives=true`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Type": opts.mimeType || "application/octet-stream",
      "X-Upload-Content-Length": String(opts.size),
      // Necesario para que Google acepte la subida desde el navegador (CORS).
      Origin: opts.origin,
    },
    body: JSON.stringify({ name: opts.name, parents: [opts.parentId] }),
  });
  if (!res.ok) await json(res, "preparar la subida");
  const location = res.headers.get("location");
  if (!location) throw new DriveError("Drive no devolvió la dirección de subida.");
  return location;
}

/** Solo creación. Un respaldo nunca debe reemplazar una hoja en uso. */
export async function uploadSpreadsheet(opts: { name: string; parentId: string; data: Buffer }): Promise<DriveFile> {
  const boundary = `gp${crypto.randomUUID().replace(/-/g, "")}`;
  const metadata = { name: opts.name, mimeType: SHEET_MIME, parents: [opts.parentId] };
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n`),
    Buffer.from(`--${boundary}\r\nContent-Type: ${XLSX_MIME}\r\n\r\n`),
    opts.data,
    Buffer.from(`\r\n--${boundary}--`),
  ]);
  const url = `${UPLOAD}/files?uploadType=multipart&fields=${FILE_FIELDS}`;
  const res = await driveFetch(url, {
    method: "POST",
    headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
    body: new Uint8Array(body),
  });
  return json<DriveFile>(res, "guardar la planilla");
}

/** La app todavía no puede leer la plantilla: con drive.file hay que elegirla una vez con el Picker. */
export class TemplateAccessError extends DriveError {
  constructor() {
    super("Elige la «Planilla base · Trampil» en el selector de Google para poder copiarla.");
  }
}

/**
 * Copia la plantilla de la planilla de contingencia. Al copiar una hoja de Google se copia
 * también su script (menú Trampil y casillas-botón), así nadie tiene que pegarlo.
 */
export async function copySpreadsheet(templateId: string, opts: { name: string; parentId: string }): Promise<DriveFile> {
  const res = await driveFetch(`${API}/files/${encodeURIComponent(templateId)}/copy?fields=${FILE_FIELDS}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: opts.name, parents: [opts.parentId], mimeType: SHEET_MIME }),
  });
  if (res.status === 404) throw new TemplateAccessError();
  return json<DriveFile>(res, "copiar la plantilla");
}

export type SheetGrid = {
  sheetId: number; title: string; hidden?: boolean;
  gridProperties: { rowCount: number; columnCount: number };
  merges?: { startRowIndex: number; endRowIndex: number; startColumnIndex: number; endColumnIndex: number }[];
};

export async function refreshReferences(id: string, build: (grids: SheetGrid[]) => unknown[]) {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(id)}`;
  // Panel, Ficha y Cálculos van con fórmulas y formato: la petición es más grande.
  const signal = AbortSignal.timeout(30000);
  const meta = await driveFetch(url + "?fields=properties(locale),sheets(merges,properties(sheetId,title,hidden,gridProperties(rowCount,columnCount)))", { signal });
  if (!meta.ok) throw new DriveError("Revisa los permisos y la activación de Google Sheets API.");
  const { properties, sheets } = await meta.json() as { properties?: { locale?: string }; sheets: { properties: SheetGrid; merges?: SheetGrid["merges"] }[] };
  const requests = build(sheets.map(sheet => ({ ...sheet.properties, merges: sheet.merges })));
  const send = (body: unknown[]) => driveFetch(url + ":batchUpdate", {
    method: "POST", signal, headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ requests: body }),
  });
  // Sheets lee las fórmulas con el idioma de la hoja (en es_ES, «;» y coma decimal).
  // Se escriben en en_US y se devuelve el idioma en la misma petición; el cambio
  // solo rige desde la petición siguiente, por eso va aparte.
  const locale = properties?.locale;
  const restore = locale && locale !== "en_US" ? [{ updateSpreadsheetProperties: { properties: { locale }, fields: "locale" } }] : [];
  if (restore.length) {
    const switched = await send([{ updateSpreadsheetProperties: { properties: { locale: "en_US" }, fields: "locale" } }]);
    if (!switched.ok) throw new DriveError("Revisa el acceso de edición a las pestañas de consulta.");
  }
  // La hora de la planilla es la de Lima: así NOW() y HOY() del Panel cuadran con el estudio.
  const limaTime = { updateSpreadsheetProperties: { properties: { timeZone: "America/Lima" }, fields: "timeZone" } };
  const res = await send([...requests, limaTime, ...restore]).catch((error: unknown) => error);
  if (!(res instanceof Response) || !res.ok) {
    if (restore.length) await send(restore).catch(() => {});
    if (!(res instanceof Response)) throw res;
  }
  if (!res.ok) throw new DriveError("Revisa el acceso de edición a las pestañas de consulta.");
}

/**
 * Formato peruano y hora de Lima para una planilla recién creada: fechas dd/mm/aaaa,
 * coma decimal y HOY() con la fecha del estudio. Al convertir, Drive usa el idioma
 * de la cuenta conectada, que puede no ser el de Perú. Sheets no acepta es_PE: es_MX
 * escribe igual que Perú (dd/mm/aaaa, punto decimal y coma de miles).
 */
export async function setPeruFormat(id: string) {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(id)}:batchUpdate`;
  const res = await driveFetch(url, {
    method: "POST", signal: AbortSignal.timeout(15000), headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ requests: [{ updateSpreadsheetProperties: { properties: { locale: "es_MX", timeZone: "America/Lima" }, fields: "locale,timeZone" } }] }),
  });
  if (!res.ok) throw new DriveError("No se pudo poner el formato peruano en la planilla.");
}

/** Lee una hoja de Google Sheets como .xlsx (RF-28, RF-34). */
export async function exportSheetAsXlsx(fileId: string): Promise<Buffer> {
  const meta = await getFile(fileId);
  if (!meta || meta.trashed) throw new DriveError("No se encontró la planilla en Drive, o la app no tiene permiso para leerla.");
  const url =
    meta.mimeType === SHEET_MIME
      ? `${API}/files/${encodeURIComponent(fileId)}/export?mimeType=${encodeURIComponent(XLSX_MIME)}`
      : `${API}/files/${encodeURIComponent(fileId)}?alt=media`;
  const res = await driveFetch(url);
  if (!res.ok) throw new DriveError("Drive no pudo leer la planilla.");
  return Buffer.from(await res.arrayBuffer());
}

/* ---------- Carpetas de cada trabajo (RF-23, RF-40, RF-43) ---------- */

function folderName(code: string, client: string, description: string) {
  const short = description.replace(/\s+/g, " ").trim().slice(0, 40).trim();
  return `${code} - ${client} - ${short}`.replace(/[\\/:*?"<>|]/g, "-");
}

type JobForFolder = {
  id: string;
  code: string;
  description: string;
  parentJobId: string | null;
  year: number;
  client: { name: string };
};

/** Crea la carpeta del trabajo con Recibido, Avances y Entrega final, y guarda sus IDs. */
export async function createJobFolders(job: JobForFolder) {
  const s = await getSettings();
  if (driveState(s) === "sin_conectar" || driveState(s) === "sin_carpeta") throw new DriveNotConfiguredError();
  let parentId: string | null = null;
  // RF-40: el relacionado va dentro de la carpeta del original.
  if (job.parentJobId) {
    const parent = await db.query.jobs.findFirst({ where: eq(jobs.id, job.parentJobId), columns: { driveFolderId: true } });
    if (parent?.driveFolderId && (await folderExists(parent.driveFolderId))) parentId = parent.driveFolderId;
  }
  // RF-23: los demás, en Trabajos / año del trabajo.
  parentId ??= await ensureChildFolder(await ensureChildFolder(s.driveRootFolderId!, ROOT_FOLDERS.jobs), String(job.year));
  const folderId = await createFolder(folderName(job.code, job.client.name, job.description), parentId);
  const [recibido, avances, entregaFinal] = await Promise.all([
    createFolder("Recibido", folderId),
    createFolder("Avances", folderId),
    createFolder("Entrega final", folderId),
  ]);
  await db
    .update(jobs)
    .set({ driveFolderId: folderId, driveRecibidoId: recibido, driveAvancesId: avances, driveEntregaFinalId: entregaFinal, drivePagosId: null })
    .where(eq(jobs.id, job.id));
  return { folderId, recibido, avances, entregaFinal };
}

/** RF-43: la subcarpeta "Pagos" se crea al subir la primera captura. */
export async function ensurePagosFolder(jobId: string) {
  const job = await db.query.jobs.findFirst({ where: eq(jobs.id, jobId), columns: { driveFolderId: true, drivePagosId: true } });
  if (!job?.driveFolderId) throw new DriveError("El trabajo no tiene carpeta en Drive. Créala desde su ficha.");
  if (job.drivePagosId && (await folderExists(job.drivePagosId))) return job.drivePagosId;
  const id = await createFolder("Pagos", job.driveFolderId);
  await db.update(jobs).set({ drivePagosId: id }).where(eq(jobs.id, jobId));
  return id;
}

export const folderUrl = (id: string) => `https://drive.google.com/drive/folders/${id}`;

/* ---------- Orden de la carpeta raíz ----------
 * <raíz>/Contingencia   la hoja compartida
 * <raíz>/Respaldos      un respaldo por día
 * <raíz>/Exportaciones  lo exportado a Google Sheets
 * <raíz>/Trabajos/AAAA  una carpeta por trabajo (los relacionados, dentro del original)
 */

const quote = (s: string) => `'${s.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;

/** Subcarpetas con ese nombre que la app puede ver, de la más antigua a la más nueva. */
export function listChildFolders(parentId: string, name: string) {
  return listChildren(parentId, `mimeType = '${FOLDER_MIME}' and name = ${quote(name)}`);
}

/**
 * Subcarpeta con ese nombre: usa la existente y solo la crea si no hay ninguna. Si otro
 * proceso la creó a la vez, se queda con la más antigua y manda a la papelera la recién
 * creada (está vacía: nadie más conoce su id).
 */
export async function ensureChildFolder(parentId: string, name: string) {
  const found = (await listChildFolders(parentId, name))[0]?.id;
  if (found) return found;
  const id = await createFolder(name, parentId);
  const keep = (await listChildFolders(parentId, name))[0]?.id ?? id;
  if (keep !== id) await trashFile(id).catch((e) => console.error("No se pudo quitar la carpeta repetida", e));
  return keep;
}

export const ROOT_FOLDERS = { contingency: "Contingencia", backups: "Respaldos", exports: "Exportaciones", jobs: "Trabajos" } as const;

/** Subcarpeta fija de la raíz (Contingencia, Exportaciones, Trabajos). */
export async function ensureRootFolder(name: string) {
  const s = await getSettings();
  if (!s.driveRootFolderId) throw new DriveNotConfiguredError();
  return ensureChildFolder(s.driveRootFolderId, name);
}

/** Mueve un archivo o carpeta a otra carpeta. Conserva su id, sus enlaces y su contenido. */
export async function moveFile(id: string, to: string) {
  const file = await getFile(id);
  if (!file) throw new DriveError("Drive no encontró el archivo que se iba a mover.");
  if (file.parents?.length === 1 && file.parents[0] === to) return;
  const params = new URLSearchParams({ addParents: to, supportsAllDrives: "true", fields: "id" });
  const from = (file.parents ?? []).filter((p) => p !== to);
  if (from.length) params.set("removeParents", from.join(","));
  const res = await driveFetch(`${API}/files/${encodeURIComponent(id)}?${params}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: "{}" });
  await json(res, "mover el archivo");
}

export async function renameFile(id: string, name: string) {
  const res = await driveFetch(`${API}/files/${encodeURIComponent(id)}?supportsAllDrives=true&fields=id`, {
    method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }),
  });
  await json(res, "renombrar el archivo");
}

/** El archivo está dentro de la raíz, directo o en subcarpetas (hasta 5 niveles). */
export async function isInsideRoot(file: DriveFile, rootId: string) {
  let parents = file.parents ?? [];
  for (let depth = 0; depth < 5 && parents.length; depth++) {
    if (parents.includes(rootId)) return true;
    const up = await getFile(parents[0]);
    if (!up || up.trashed) return false;
    parents = up.parents ?? [];
  }
  return false;
}

/** Carpeta "Respaldos" dentro de la raíz (RF-32). Si se perdió su id, reusa la que ya está. */
export async function ensureBackupsFolder() {
  const s = await getSettings();
  if (!s.driveRootFolderId) throw new DriveNotConfiguredError();
  if (s.driveBackupsFolderId && (await folderExists(s.driveBackupsFolderId))) return s.driveBackupsFolderId;
  const id = await ensureChildFolder(s.driveRootFolderId, ROOT_FOLDERS.backups);
  const saved = await db.update(settings).set({ driveBackupsFolderId: id }).where(and(
    eq(settings.id, 1), eq(settings.driveRootFolderId, s.driveRootFolderId),
    s.driveBackupsFolderId ? eq(settings.driveBackupsFolderId, s.driveBackupsFolderId) : isNull(settings.driveBackupsFolderId),
  )).returning({ id: settings.id });
  if (saved.length) return id;
  const current = await db.query.settings.findFirst({ where: eq(settings.id, 1) });
  if (!current?.driveBackupsFolderId || current.driveRootFolderId !== s.driveRootFolderId) throw new DriveNotConfiguredError();
  return current.driveBackupsFolderId;
}

/* ---------- RF-22: la carpeta raíz se comparte con cada usuario con acceso ---------- */

type Permission = { id: string; emailAddress?: string; role: string; type: string };

export async function listRootPermissions(): Promise<Permission[]> {
  const s = await getSettings();
  if (!s.driveRootFolderId) return [];
  const res = await driveFetch(`${API}/files/${encodeURIComponent(s.driveRootFolderId)}/permissions?fields=permissions(id,emailAddress,role,type)&supportsAllDrives=true`);
  return (await json<{ permissions: Permission[] }>(res, "leer con quién está compartida la carpeta")).permissions;
}

/** Comparte la raíz como editor, sin mandar correo de Google. */
export async function shareRoot(email: string) {
  const s = await getSettings();
  if (!s.driveRootFolderId) return;
  const res = await driveFetch(`${API}/files/${encodeURIComponent(s.driveRootFolderId)}/permissions?sendNotificationEmail=false&supportsAllDrives=true`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "user", role: "writer", emailAddress: email }),
  });
  await json(res, "compartir la carpeta");
}

/** Deja de compartir la raíz con ese correo (al quitar el acceso). */
export async function unshareRoot(email: string) {
  const s = await getSettings();
  if (!s.driveRootFolderId) return;
  const perm = (await listRootPermissions()).find((p) => p.emailAddress?.toLowerCase() === email.toLowerCase() && p.role !== "owner");
  if (!perm) return;
  const res = await driveFetch(`${API}/files/${encodeURIComponent(s.driveRootFolderId)}/permissions/${perm.id}?supportsAllDrives=true`, { method: "DELETE" });
  if (!res.ok && res.status !== 404) throw new DriveError("Drive no pudo dejar de compartir la carpeta.");
}

/** Espacio usado de la cuenta (RF-56, aviso de Drive lleno). */
export async function storageQuota(): Promise<{ used: number; limit: number | null }> {
  const res = await driveFetch(`${API}/about?fields=storageQuota`);
  const q = (await json<{ storageQuota: { usage: string; limit?: string } }>(res, "leer el espacio")).storageQuota;
  return { used: Number(q.usage), limit: q.limit ? Number(q.limit) : null };
}

/** Lo intenta y no rompe la acción si Drive no está (el acceso a la app no depende de Drive). */
export async function tryDrive<T>(fn: () => Promise<T>): Promise<T | null> {
  try {
    const s = await getSettings();
    if (driveState(s) !== "conectado") return null;
    return await fn();
  } catch (e) {
    console.error("Drive:", e);
    return null;
  }
}
