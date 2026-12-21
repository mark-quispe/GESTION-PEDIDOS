"use server";

import { revalidatePath } from "next/cache";
import { eq, isNull, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { imports, settings } from "@/db/schema";
import type { ActionResult } from "@/actions/result";
import { assertRealAdmin } from "@/lib/auth-guard";
import { audit } from "@/lib/audit";
import { fail, UserError } from "@/lib/action-utils";
import { sha256 } from "@/lib/crypto";
import { applyPlan, buildPlan, contingencyTemplate, countExport, createSharedSheet, exportToDrive, loadSheetLists, runBackup, sheetTemplateId, type PlanItem } from "@/lib/data-io";
import { confirmedRows, pendingRows, type Receipt } from "@/lib/contingency";
import { driveState, ensureBackupsFolder, getFile, getSettings, exportSheetAsXlsx, SHEET_MIME, TemplateAccessError, trashFile, tryDrive } from "@/lib/drive";
import { readWorkbook } from "@/lib/sheets";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal("")).optional();
const exportSchema = z.object({ from: day, to: day, clientes: z.boolean(), trabajos: z.boolean(), pagos: z.boolean() });

/** RF-27: exportar como Google Sheets en el Drive del admin. */
export async function exportToSheets(input: z.input<typeof exportSchema>): Promise<ActionResult<{ link: string | null; name: string }>> {
  try {
    const user = await assertRealAdmin();
    const v = exportSchema.parse(input);
    if (!v.clientes && !v.trabajos && !v.pagos) throw new UserError("Elige al menos una tabla.");
    const file = await exportToDrive({ from: v.from || null, to: v.to || null }, v);
    await audit({ entity: "configuracion", entityId: "exportacion", action: "exportar", summary: `exportó a Drive «${file.name}»`, after: v, userId: user.id });
    return { ok: true, data: { link: file.webViewLink ?? null, name: file.name } };
  } catch (e) {
    return fail(e);
  }
}

/** Respaldo a pedido, además del diario (RF-32). */
export async function backupNow(): Promise<ActionResult<{ referenceWarning: string | null }>> {
  try {
    const user = await assertRealAdmin();
    const { referenceWarning } = await runBackup(user.id);
    revalidatePath("/", "layout");
    return { ok: true, data: { referenceWarning } };
  } catch (e) {
    return fail(e);
  }
}

/**
 * Crea la hoja compartida copiando la «Planilla base · Trampil», que ya trae el script.
 * Si la app aún no puede leer la plantilla, responde needsTemplate para abrir el Picker.
 */
export async function createSharedSheetNow(): Promise<ActionResult<{ needsTemplate: boolean; warning: string | null }>> {
  try {
    const user = await assertRealAdmin();
    const s = await getSettings();
    if (driveState(s) !== "conectado") throw new UserError("Conecta Drive y elige la carpeta del estudio.");
    if (s.driveContingencyFileId) throw new UserError("La hoja compartida ya existe.");
    if (!sheetTemplateId()) throw new UserError("Falta configurar la plantilla (SHEETS_TEMPLATE_ID). Haz un respaldo para crear la hoja sin el menú.");
    const folderId = await ensureBackupsFolder();
    const template = await contingencyTemplate(null, await loadSheetLists());
    let created;
    try {
      created = await createSharedSheet(folderId, s.driveRootFolderId!, template, true);
    } catch (e) {
      if (e instanceof TemplateAccessError) return { ok: true, data: { needsTemplate: true, warning: null } };
      throw e;
    }
    if (created.id) await audit({
      entity: "configuracion", entityId: "contingencia", action: "crear_planilla", userId: user.id,
      summary: "creó la hoja compartida de contingencia", after: { fileId: created.id, warning: created.warning },
    });
    revalidatePath("/", "layout");
    return { ok: true, data: { needsTemplate: false, warning: created.warning } };
  } catch (e) {
    return fail(e);
  }
}

/**
 * Rehace la hoja compartida desde la plantilla (trae el script al día). Antes exige que no
 * queden cambios sin importar en la hoja actual; esa hoja va a la papelera de Drive (30 días).
 */
export async function remakeSharedSheet(): Promise<ActionResult<{ needsTemplate: boolean; warning: string | null }>> {
  try {
    const user = await assertRealAdmin();
    const s = await getSettings();
    if (driveState(s) !== "conectado") throw new UserError("Conecta Drive y elige la carpeta del estudio.");
    const old = s.driveContingencyFileId;
    if (!old) throw new UserError("Aún no hay hoja compartida: créala primero.");
    if (!sheetTemplateId()) throw new UserError("Falta configurar la plantilla (SHEETS_TEMPLATE_ID).");

    // Lo anotado en la hoja actual se perdería: primero hay que importarlo.
    const file = await getFile(old);
    if (file && !file.trashed && file.mimeType === SHEET_MIME) {
      const form = new FormData();
      form.set("mode", "contingencia");
      form.set("shared", "1");
      const preview = await previewImport(form);
      if (!preview.ok) throw new UserError("No se pudo revisar la hoja actual: " + preview.error);
      const { valid, errors } = preview.data!;
      if (valid + errors > 0) {
        const parts = [valid ? `${valid} ${valid === 1 ? "cambio sin importar" : "cambios sin importar"}` : "", errors ? `${errors} ${errors === 1 ? "fila por corregir" : "filas por corregir"}` : ""].filter(Boolean);
        throw new UserError(`La hoja actual tiene ${parts.join(" y ")}. Impórtalos o corrígelos primero para no perderlos.`);
      }
    }

    const folderId = await ensureBackupsFolder();
    const template = await contingencyTemplate(null, await loadSheetLists());
    const forget = db.update(settings).set({ driveContingencyFileId: null }).where(eq(settings.driveContingencyFileId, old));
    const putBack = () => db.update(settings).set({ driveContingencyFileId: old }).where(isNull(settings.driveContingencyFileId));
    await forget;
    let created;
    try {
      created = await createSharedSheet(folderId, s.driveRootFolderId!, template, true);
    } catch (e) {
      await putBack();
      if (e instanceof TemplateAccessError) return { ok: true, data: { needsTemplate: true, warning: null } };
      throw e;
    }
    if (!created.id) {
      await putBack();
      throw new UserError("La hoja cambió mientras tanto. Recarga y vuelve a intentarlo.");
    }
    await tryDrive(() => trashFile(old));
    await audit({
      entity: "configuracion", entityId: "contingencia", action: "rehacer_planilla", userId: user.id,
      summary: "rehízo la hoja compartida de contingencia desde la plantilla", before: { fileId: old }, after: { fileId: created.id, warning: created.warning },
    });
    revalidatePath("/", "layout");
    return { ok: true, data: { needsTemplate: false, warning: created.warning } };
  } catch (e) {
    return fail(e);
  }
}

type Mode = "planilla" | "contingencia";

async function readSource(formData: FormData) {
  const mode = z.enum(["planilla", "contingencia"]).parse(formData.get("mode")) as Mode;
  const settings = await getSettings();
  const direct = mode === "contingencia" && formData.get("shared") === "1";
  const driveFileId = direct ? settings.driveContingencyFileId : formData.get("driveFileId");
  const shared = !!driveFileId && driveFileId === settings.driveContingencyFileId;
  if (shared && mode !== "contingencia") throw new UserError("Abre Contingencia → Importar cambios para importar esta hoja.");
  if (direct && !shared) throw new UserError("Aún no hay una planilla compartida. Haz un respaldo para crearla.");
  if (shared && driveState(settings) !== "conectado") throw new UserError("Revisa la conexión con Drive.");

  const file = formData.get("file");
  let data: Buffer;
  let fileName: string;
  let fileId: string | null = null;
  if (typeof driveFileId === "string" && driveFileId) {
    // La app creó la hoja compartida. Para otros archivos, el Picker concede la lectura.
    fileId = driveFileId;
    data = await exportSheetAsXlsx(driveFileId);
    fileName = shared ? "Planilla de contingencia" : String(formData.get("fileName") || "Planilla de Google");
  } else if (file instanceof File && file.size > 0) {
    if (file.size > 4 * 1024 * 1024) throw new UserError("El archivo pesa más de 4 MB.");
    if (!/\.xlsx$/i.test(file.name)) throw new UserError("Sube un archivo .xlsx (Excel o Google Sheets descargado).");
    data = Buffer.from(await file.arrayBuffer());
    fileName = file.name;
  } else {
    throw new UserError("Elige un archivo.");
  }
  let sheets;
  try {
    sheets = await readWorkbook(data);
  } catch {
    throw new UserError("No se pudo leer el archivo. ¿Es un .xlsx?");
  }
  return { mode, fileName, fileId, sheets, shared, hash: sha256(data) };
}

export type ImportPreview = { items: PlanItem[]; errors: number; valid: number; fileName: string; alreadyImported: boolean; revision: string; shared: boolean; previous: number };

async function alreadyImported(hash: string, fileId: string | null) {
  return !!(await db.query.imports.findFirst({ where: fileId ? or(eq(imports.contentHash, hash), eq(imports.driveFileId, fileId)) : eq(imports.contentHash, hash) }));
}

async function prepareImport(formData: FormData) {
  const src = await readSource(formData);
  const { mode, fileId, fileName, shared } = src;
  const imported: Receipt = {};
  let hash = src.hash;
  let sheets = src.sheets;
  let fingerprints: Receipt = {};
  if (shared && fileId) {
    const history = await db.select({ summary: imports.summary }).from(imports).where(eq(imports.driveFileId, fileId));
    for (const entry of history) {
      const receipt = (entry.summary as { receipt?: Receipt } | null)?.receipt;
      if (!receipt) throw new UserError("Esta hoja se importó antes del registro por filas. Revisa el historial para evitar duplicados.");
      Object.assign(imported, receipt);
    }
    const rows = pendingRows(sheets, imported);
    if (rows.conflicts.length) {
      throw new UserError("Se movieron, borraron o editaron filas ya importadas (" + rows.conflicts.slice(0, 4).join(", ") +
        "). Restáuralas en Sheets y agrega los nuevos registros al final. Corrige los ya importados en la aplicación.");
    }
    sheets = rows.pending;
    fingerprints = rows.fingerprints;
    // Dos administradores que lean el mismo historial compiten por una única reserva.
    hash = sha256(JSON.stringify(["contingencia", fileId, history.length]));
  }
  const plan = await buildPlan(sheets, mode);
  const receipt = shared ? confirmedRows(plan, fingerprints) : undefined;
  const revision = sha256(JSON.stringify([mode, fileId, hash, fingerprints, plan]));
  const duplicate = !shared && await alreadyImported(hash, fileId);
  return { mode, fileId, fileName, hash, plan, receipt, shared, revision, duplicate, previous: Object.keys(imported).length };
}

export async function previewImport(formData: FormData): Promise<ActionResult<ImportPreview>> {
  try {
    await assertRealAdmin();
    const { plan, fileName, revision, shared, previous, duplicate } = await prepareImport(formData);
    return { ok: true, data: { items: plan.items, errors: plan.errors, valid: plan.ops.length, fileName, alreadyImported: duplicate, revision, shared, previous } };
  } catch (e) {
    return fail(e);
  }
}

export async function applyImport(formData: FormData): Promise<ActionResult<{ clientes: number; trabajos: number; pagos: number; estados: number }>> {
  try {
    const user = await assertRealAdmin();
    const src = await prepareImport(formData);
    if (src.duplicate) throw new UserError("Este archivo ya fue importado.");
    if (src.shared && src.revision !== formData.get("revision")) {
      throw new UserError("La planilla o los datos del estudio cambiaron. Actualiza la vista previa antes de importar.");
    }
    if (!src.plan.ops.length) throw new UserError("No hay filas válidas para importar.");
    const result = await applyPlan(src.plan, {
      userId: user.id, mode: src.mode, fileName: src.fileName, fileId: src.fileId, hash: src.hash, receipt: src.receipt,
    });
    revalidatePath("/", "layout");
    return { ok: true, data: { clientes: result.clientes, trabajos: result.trabajos, pagos: result.pagos, estados: result.estados } };
  } catch (e) {
    const cause = e instanceof Error && e.cause ? e.cause : e;
    if (cause && typeof cause === "object" && "constraint" in cause && cause.constraint === "imports_contentHash_unique") {
      return { ok: false, error: "Otro usuario ya importó este lote. Actualiza la vista previa." };
    }
    return fail(e);
  }
}

/** Cuántas filas saldrían en la exportación con ese rango (las cifras junto a cada casilla). */
export async function countForExport(input: { from?: string; to?: string }): Promise<ActionResult<{ clientes: number; trabajos: number; pagos: number }>> {
  try {
    await assertRealAdmin();
    const v = z.object({ from: day, to: day }).parse(input);
    return { ok: true, data: await countExport({ from: v.from || null, to: v.to || null }) };
  } catch (e) {
    return fail(e);
  }
}
