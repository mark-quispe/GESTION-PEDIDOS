import "server-only";
import { and, asc, desc, eq, gte, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { db, batch } from "@/db";
import {
  auditLog,
  clientObservations,
  clients,
  externos,
  imports,
  jobCounters,
  jobItems,
  jobNotes,
  jobs,
  payments,
  serviceCategories,
  serviceItems,
  settings,
  users,
  type JobStatus,
  type PaymentMethod,
  type Urgency,
} from "@/db/schema";
import { audit } from "@/lib/audit";
import { addDays, limaInstant, todayLima, yearLima } from "@/lib/dates";
import { METHODS, METHOD_LABEL, STATUS_LABEL, URGENCIES, URGENCY_LABEL, academicTermFor, cycleFactor, formatPhone, jobCode, lineAmount, normalizePhone, normalizeText, round2 } from "@/lib/domain";
import { copySpreadsheet, deleteFile, DriveDisconnectedError, DriveError, ensureBackupsFolder, ensureChildFolder, ensureRootFolder, FOLDER_MIME, getFile, isInsideRoot, listChildFolders, listChildren, moveFile, renameFile, ROOT_FOLDERS, refreshReferences, setPeruFormat, SHEET_MIME, trashFile, uploadSpreadsheet, type DriveFile } from "@/lib/drive";
import { getSettings } from "@/lib/settings";
import { CONTINGENCY, PAYMENT_TYPES, buildContingencyTemplate, referenceRequests, buildDataWorkbook, type ContingencySnapshot, type ExportData, type SheetLists, type SheetRow } from "@/lib/sheets";
import { listJobs } from "@/lib/queries/jobs";

/* ---------- Exportar (RF-27) y respaldo (RF-32) ---------- */

export type ExportTables = { clientes: boolean; trabajos: boolean; pagos: boolean };
export type ExportRange = { from?: string | null; to?: string | null };

const STATUSES = Object.keys(STATUS_LABEL) as JobStatus[];
const KIND_LABEL = { pago: "Pago", devolucion: "Devolución" } as const;
const day = (d: Date | null | undefined) => (d ? new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(d) : null);
const dayTime = (d: Date | null | undefined) =>
  d ? `${day(d)} ${new Intl.DateTimeFormat("es-PE", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/Lima" }).format(d)}` : null;

export async function countExport(range: ExportRange = {}) {
  const [c, j, p] = await Promise.all([
    db.select({ n: sql<number>`count(*)::int` }).from(clients).where(and(isNull(clients.deletedAt), inDays(clients.createdAt, range))),
    db.select({ n: sql<number>`count(*)::int` }).from(jobs).where(and(isNull(jobs.deletedAt), inDays(jobs.createdAt, range))),
    db.select({ n: sql<number>`count(*)::int` }).from(payments).where(and(isNull(payments.deletedAt), isNull(payments.voidedAt), inDays(payments.paidAt, range))),
  ]);
  return { clientes: c[0].n, trabajos: j[0].n, pagos: p[0].n };
}

function inDays(col: typeof clients.createdAt | typeof jobs.createdAt | typeof payments.paidAt, r: ExportRange) {
  return and(r.from ? gte(col, limaInstant(r.from)) : undefined, r.to ? lt(col, limaInstant(addDays(r.to, 1))) : undefined);
}

export async function loadExportData(range: ExportRange = {}, tables: ExportTables = { clientes: true, trabajos: true, pagos: true }): Promise<Partial<ExportData>> {
  const [clientRows, jobRows, paymentRows, people, exts, items, obs] = await Promise.all([
    tables.clientes ? db.select().from(clients).where(and(isNull(clients.deletedAt), inDays(clients.createdAt, range))).orderBy(asc(clients.name)) : [],
    tables.trabajos
      ? db
          .select({ job: jobs, whatsapp: clients.whatsapp, clientName: clients.name })
          .from(jobs)
          .innerJoin(clients, eq(clients.id, jobs.clientId))
          .where(and(isNull(jobs.deletedAt), inDays(jobs.createdAt, range)))
          .orderBy(asc(jobs.year), asc(jobs.seq))
      : [],
    tables.pagos
      ? db
          .select({ p: payments, code: jobs.code, who: users.name })
          .from(payments)
          .innerJoin(jobs, eq(jobs.id, payments.jobId))
          .leftJoin(users, eq(users.id, payments.createdById))
          .where(and(isNull(payments.deletedAt), isNull(payments.voidedAt), inDays(payments.paidAt, range)))
          .orderBy(asc(payments.paidAt))
      : [],
    db.select({ id: users.id, name: users.name }).from(users),
    db.select({ id: externos.id, name: externos.name }).from(externos),
    tables.trabajos ? db.select({ jobId: jobItems.jobId, code: jobItems.code, quantity: jobItems.quantity, detail: jobItems.detail, doneAt: jobItems.doneAt, doneById: jobItems.doneById, doneByExternoId: jobItems.doneByExternoId }).from(jobItems).orderBy(asc(jobItems.sortOrder)) : [],
    tables.clientes ? db.select({ clientId: clientObservations.clientId, body: clientObservations.body }).from(clientObservations).orderBy(asc(clientObservations.createdAt)) : [],
  ]);
  const codeById = new Map((await db.select({ id: jobs.id, code: jobs.code }).from(jobs)).map((j) => [j.id, j.code]));
  const notes = tables.trabajos ? await db.select({ jobId: jobNotes.jobId, body: jobNotes.body }).from(jobNotes).orderBy(asc(jobNotes.createdAt)) : [];
  const name = new Map([...people, ...exts].map((p) => [p.id, p.name]));

  return {
    clients: !tables.clientes ? undefined : clientRows.map((c) => [
      c.name,
      formatPhone(c.whatsapp),
      c.university,
      c.career,
      c.cycle == null ? null : String(c.cycle),
      c.source,
      c.software,
      c.softwareVersion,
      c.usualFormat,
      obs.filter((o) => o.clientId === c.id).map((o) => o.body.replace(/\s*\|\s*/g, " / ")).join(" | ") || null,
    ]),
    jobs: !tables.trabajos ? undefined : jobRows.map(({ job: j, whatsapp, clientName }) => [
      j.code,
      formatPhone(whatsapp),
      clientName,
      items
        .filter((i) => i.jobId === j.id)
        .map((i) => `${i.code}${i.quantity > 1 ? ` x${i.quantity}` : ""}`)
        .join(", "),
      j.cycle,
      j.course,
      j.professor,
      j.section,
      j.academicTerm,
      j.title,
      dayTime(j.dueAt),
      URGENCY_LABEL[j.urgency],
      j.price,
      j.externoId ? (name.get(j.externoId) ?? null) : j.responsibleId ? (name.get(j.responsibleId) ?? null) : null,
      STATUS_LABEL[j.status],
      j.parentJobId ? (codeById.get(j.parentJobId) ?? null) : null,
      j.correctionRounds,
      items
        .filter((i) => i.jobId === j.id && i.doneAt)
        .map((i) => {
          const by = i.doneById ?? i.doneByExternoId;
          return by && name.get(by) ? `${i.code} · ${name.get(by)}` : i.code;
        })
        .join("; ") || null,
      j.university,
      j.cancelReason,
      notes.filter((n) => n.jobId === j.id).map((n) => n.body.replace(/\s*\|\s*/g, " / ")).join(" | ") || null,
    ]),
    payments: !tables.pagos ? undefined : paymentRows.map(({ p, code, who }) => [code, p.label && PAYMENT_TYPES.includes(p.label as never) ? p.label : KIND_LABEL[p.kind], p.amount, day(p.paidAt), METHOD_LABEL[p.method], p.operationNumber, p.reason, who]),
  };
}

/** Tarifario, equipo, clientes y trabajos abiertos para los desplegables de las planillas. */
export async function loadSheetLists(): Promise<SheetLists> {
  const [catalog, people, exts, cs, open, s] = await Promise.all([
    db
      .select({ item: serviceItems, cat: serviceCategories })
      .from(serviceItems)
      .innerJoin(serviceCategories, eq(serviceCategories.id, serviceItems.categoryId))
      .where(and(eq(serviceItems.active, true), eq(serviceCategories.isCustom, false)))
      .orderBy(asc(serviceCategories.sortOrder), asc(serviceItems.code)),
    db.select({ name: users.name, roles: users.roles }).from(users).where(and(eq(users.active, true), isNull(users.deletedAt))).orderBy(asc(users.name)),
    db.select({ name: externos.name }).from(externos).where(eq(externos.active, true)).orderBy(asc(externos.name)),
    db.select({ name: clients.name, whatsapp: clients.whatsapp, university: clients.university, career: clients.career }).from(clients).where(isNull(clients.deletedAt)).orderBy(asc(clients.name)),
    db.select({ code: jobs.code }).from(jobs).where(and(isNull(jobs.deletedAt), sql`${jobs.status} not in ('finalizado', 'cancelado')`)).orderBy(asc(jobs.year), asc(jobs.seq)),
    getSettings(),
  ]);
  return {
    catalog: catalog.map(({ item, cat }) => ({ code: item.code, name: item.name, category: cat.name, unit: item.unit, price: item.basePrice, perCycle: item.pricingMode === "ciclo", hours: item.hours })),
    factors: Array.from({ length: 10 }, (_, i) => ({ cycle: i + 1, factor: cycleFactor(s.cycleFactors, i + 1) })),
    urgency: URGENCIES.map((u) => ({ label: URGENCY_LABEL[u], pct: s.urgency[u].pct, hours: s.urgency[u].hours })),
    people: [...new Set([...people.filter((p) => p.roles.some((r) => r === "produccion" || r === "admin")).map((p) => p.name), ...exts.map((e) => e.name)])],
    clients: cs.map((c) => ({ ...c, whatsapp: formatPhone(c.whatsapp) })),
    openJobs: open.map((j) => j.code),
  };
}

/**
 * Copia para la planilla de contingencia: trabajos abiertos o finalizados con saldo,
 * sus ítems, sus pagos y los cobros de la última semana. Con ella el Panel y la Ficha
 * funcionan solos si el sistema se cae.
 */
export async function loadContingencySnapshot(contingencyFileId: string | null): Promise<ContingencySnapshot> {
  const all = await listJobs({ includeClosed: true });
  const kept = all.filter((j) => (j.status !== "finalizado" && j.status !== "cancelado") || (j.status === "finalizado" && j.pending > 0));
  const ids = kept.map((j) => j.id);
  const since = limaInstant(addDays(todayLima(), -7));
  const [notes, items, pays, people, exts, history] = await Promise.all([
    ids.length ? db.select({ jobId: jobNotes.jobId, body: jobNotes.body, pinned: jobNotes.pinned }).from(jobNotes).where(inArray(jobNotes.jobId, ids)).orderBy(desc(jobNotes.pinned), desc(jobNotes.createdAt)) : [],
    ids.length ? db.select({ jobId: jobItems.jobId, code: jobItems.code, name: jobItems.name, quantity: jobItems.quantity, amount: jobItems.amount, doneAt: jobItems.doneAt, doneById: jobItems.doneById, doneByExternoId: jobItems.doneByExternoId }).from(jobItems).where(inArray(jobItems.jobId, ids)).orderBy(asc(jobItems.sortOrder)) : [],
    db
      .select({ p: payments, code: jobs.code })
      .from(payments)
      .innerJoin(jobs, eq(jobs.id, payments.jobId))
      .where(and(isNull(payments.deletedAt), isNull(payments.voidedAt), isNull(jobs.deletedAt), ids.length ? or(inArray(payments.jobId, ids), gte(payments.paidAt, since)) : gte(payments.paidAt, since)))
      .orderBy(asc(payments.paidAt)),
    db.select({ id: users.id, name: users.name }).from(users),
    db.select({ id: externos.id, name: externos.name }).from(externos),
    contingencyFileId ? db.select({ summary: imports.summary }).from(imports).where(eq(imports.driveFileId, contingencyFileId)) : [],
  ]);
  const name = new Map([...people, ...exts].map((p) => [p.id, p.name]));
  const codeOf = new Map(kept.map((j) => [j.id, j.code]));
  return {
    jobs: kept.map((j) => ({
      code: j.code,
      client: j.clientName,
      whatsapp: formatPhone(j.clientPhone),
      title: j.title,
      due: dayTime(new Date(j.dueAt)),
      urgency: URGENCY_LABEL[j.urgency],
      responsible: j.externoName ?? j.responsibleName,
      status: STATUS_LABEL[j.status],
      total: j.total,
      paid: j.paid,
      pending: j.pending,
      corrections: j.correctionRounds,
      notes: notes.filter((n) => n.jobId === j.id).slice(0, 3).map((n) => n.body.replace(/\s+/g, " ").trim()).join(" | ") || null,
    })),
    items: items.map((x) => ({
      code: codeOf.get(x.jobId) ?? "",
      item: `${x.code} · ${x.name}`,
      quantity: x.quantity,
      amount: x.amount,
      done: x.doneAt !== null,
      who: (x.doneById && name.get(x.doneById)) || (x.doneByExternoId && name.get(x.doneByExternoId)) || null,
    })),
    payments: pays.map(({ p, code }) => ({
      code,
      type: p.label && PAYMENT_TYPES.includes(p.label as never) ? p.label : KIND_LABEL[p.kind],
      amount: p.amount,
      date: day(p.paidAt)!,
      method: METHOD_LABEL[p.method],
      operation: p.operationNumber,
    })),
    imported: history.flatMap((h) => Object.keys((h.summary as { receipt?: Record<string, string> } | null)?.receipt ?? {})),
  };
}

/** Historial (RF-21) para la descarga desde la pestaña Historial. */
export async function loadHistoryRows(from: string) {
  const rows = await db
    .select({ at: auditLog.createdAt, who: users.name, entity: auditLog.entity, action: auditLog.action, summary: auditLog.summary, code: jobs.code })
    .from(auditLog)
    .leftJoin(users, eq(users.id, auditLog.userId))
    .leftJoin(jobs, eq(jobs.id, auditLog.jobId))
    .where(gte(auditLog.createdAt, limaInstant(from)))
    .orderBy(desc(auditLog.createdAt));
  return rows.map((r) => [dayTime(r.at), r.who ?? "Sistema", r.code, r.entity, r.action, r.summary]);
}

/** RF-27: exporta como Google Sheets en la carpeta «Exportaciones», dentro de la raíz. */
export async function exportToDrive(range: ExportRange, tables: ExportTables) {
  const folderId = await ensureRootFolder(ROOT_FOLDERS.exports);
  const data = await buildDataWorkbook(await loadExportData(range, tables), { lists: await loadSheetLists() });
  const suffix = range.from || range.to ? ` (${range.from ?? "inicio"} a ${range.to ?? "hoy"})` : "";
  return uploadSpreadsheet({ name: `Exportación ${todayLima()}${suffix}`, parentId: folderId, data });
}

/** Una misma plantilla para el respaldo, las actualizaciones de diseño y la vista local. */
export async function contingencyTemplate(fileId: string | null, lists: SheetLists) {
  return buildContingencyTemplate({
    ...(await lastCodes()), lists, snapshot: await loadContingencySnapshot(fileId),
    updatedAt: new Intl.DateTimeFormat("es-PE", { dateStyle: "long", timeStyle: "short", timeZone: "America/Lima" }).format(new Date()),
  });
}

/** Solo desarrollo: la planilla de contingencia tal como saldría hoy, para revisarla sin Drive (ruta /api/dev/planilla). */
export async function contingencyPreview() {
  const wb = await contingencyTemplate(null, await loadSheetLists());
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** Último código por prefijo, para la primera hoja de la contingencia (RF-33). */
async function lastCodes() {
  const year = yearLima();
  const s = await getSettings();
  const counter = await db.query.jobCounters.findFirst({ where: eq(jobCounters.year, year) });
  const lastSeq = counter?.last ?? s.codeStart - 1;
  const cats = await db.select().from(serviceCategories).orderBy(asc(serviceCategories.sortOrder));
  const rows = await db.select({ code: jobs.code, seq: jobs.seq }).from(jobs).where(eq(jobs.year, year));
  const prefixes = [...new Map(cats.map((c) => [c.prefix, c.name])).entries()];
  return {
    year,
    lastSeq,
    types: prefixes.map(([prefix, name]) => {
      const mine = rows.filter((r) => r.code.startsWith(prefix)).sort((a, b) => b.seq - a.seq)[0];
      return { name, prefix, lastCode: mine?.code ?? null, nextCode: jobCode(prefix, year, lastSeq + 1) };
    }),
  };
}

/** RF-32 y RF-33: respaldo diario en «Respaldos» (30 días) y la única planilla de contingencia, en «Contingencia». */
export async function runBackup(userId: string | null = null) {
  try {
    return await createBackup(userId);
  } catch (error) {
    // lastBackupAt conserva la fecha de la última copia correcta.
    const reason = error instanceof DriveError ? error.message
      : error instanceof Error && error.name === "TimeoutError" ? "Se agotó el tiempo de espera. Vuelve a intentarlo."
      : error instanceof TypeError && error.message === "fetch failed" ? "No se pudo establecer la conexión. Revisa la red y vuelve a intentarlo."
      : "El sistema no identificó la causa. Revisa el registro del servidor antes de reintentar.";
    await audit({
      entity: "configuracion", entityId: "respaldo", action: "respaldo_fallido",
      after: { reason },
      summary: userId ? "falló el respaldo manual" : "falló el respaldo automático", userId,
    }).catch((e) => console.error("No se pudo registrar el intento de respaldo", e));
    throw error;
  }
}

async function createBackup(userId: string | null) {
  const today = todayLima();
  // Primero ordena lo que ya hay: así el respaldo cae en la carpeta que queda.
  const organized = await organizeDrive().catch((e) => {
    console.error("No se pudo ordenar la carpeta de Drive", e);
    return [] as string[];
  });
  const folderId = await ensureBackupsFolder();
  const s = await getSettings();
  const lists = await loadSheetLists();
  const backup = await uploadSpreadsheet({ name: `Respaldo ${today}`, parentId: folderId, data: await buildDataWorkbook(await loadExportData(), {
    lists,
    intro: {
      title: `Respaldo del ${today}`,
      lines: [
        "Copia de clientes, trabajos y pagos tal como estaban al hacer el respaldo. Sirve para consultar: busca con los filtros de cada encabezado.",
        "En «Trabajos», lo pagado y lo pendiente se calculan desde «Pagos». En rojo suave, los atrasados; en gris, los finalizados y cancelados.",
        "Si el sistema está caído, lo nuevo se anota en la «Planilla de contingencia» de la carpeta Contingencia, no aquí.",
      ],
    },
  }) });
  // El respaldo es solo Google Sheets (no se guardan .xlsx en Drive). El formato peruano
  // es un detalle de lectura: si falla, la copia ya está guardada.
  await setPeruFormat(backup.id).catch((e) => console.error("Respaldo sin formato peruano", e));

  const cutoff = addDays(today, -30);
  const removed: string[] = [];
  for (const f of await listChildren(folderId, "name contains 'Respaldo '")) {
    if (f.id === s.driveContingencyFileId) continue;
    const m = /^Respaldo (\d{4}-\d{2}-\d{2})$/.exec(f.name);
    if (m && m[1] < cutoff) {
      await deleteFile(f.id);
      removed.push(f.name);
    } else if (m && m[1] === today && f.id !== backup.id) {
      // Un respaldo por día: el nuevo reemplaza al anterior del mismo día (queda en la papelera).
      await trashFile(f.id);
      removed.push(f.name);
    }
  }

  let referenceWarning: string | null = null;
  try {
    const template = await contingencyTemplate(s.driveContingencyFileId, lists);
    if (s.driveContingencyFileId) {
      const existing = await getFile(s.driveContingencyFileId);
      if (!existing || existing.trashed || existing.mimeType !== SHEET_MIME || !(await isInsideRoot(existing, s.driveRootFolderId!))) {
        throw new DriveError("Revisa la hoja original y sus permisos en la carpeta Contingencia.");
      }
      await refreshReferences(existing.id, grids => referenceRequests(template, grids));
    } else {
      referenceWarning = (await createSharedSheet(await ensureRootFolder(ROOT_FOLDERS.contingency), s.driveRootFolderId!, template, false)).warning;
    }
  } catch (error) {
    // La copia de los datos ya se guardó. Nunca sustituir la hoja como alternativa.
    referenceWarning = (s.driveContingencyFileId ? "No se actualizaron las listas de consulta. " : "No se pudo crear la hoja compartida. ") +
      (error instanceof DriveError ? error.message : "Revisa las pestañas y vuelve a hacer un respaldo.");
  }
  await batch([
    db.update(settings).set({ lastBackupAt: new Date(), lastBackupOk: true }).where(eq(settings.id, 1)),
    audit({
      entity: "configuracion", entityId: "respaldo", action: "respaldo", userId,
      summary: userId ? "hizo un respaldo a mano" : "se completó el respaldo automático",
      after: { backupId: backup.id, referenceWarning, ...(organized.length ? { organized } : {}) },
    }),
  ]);
  return { backupId: backup.id, removed, referenceWarning, organized };
}

/**
 * Deja la carpeta raíz como manda RF-23 y RF-33. Es idempotente y solo toca lo que la app
 * puede ver (drive.file: lo que ella creó o el admin eligió):
 * - une las carpetas fijas repetidas en la más antigua (la vacía se renombra, no se borra:
 *   la app no ve los archivos que otra persona haya puesto ahí);
 * - lleva la hoja compartida a Contingencia, las exportaciones sueltas a Exportaciones y
 *   las carpetas de trabajos que están en la raíz a Trabajos / año.
 * Mover conserva ids y enlaces, así que nada guardado en la base se rompe.
 */
export async function organizeDrive(): Promise<string[]> {
  const s = await getSettings();
  const root = s.driveRootFolderId;
  if (!root) return [];
  const done: string[] = [];

  for (const name of Object.values(ROOT_FOLDERS)) {
    const same = await listChildFolders(root, name);
    if (same.length < 2) continue;
    const keep = (name === ROOT_FOLDERS.backups && same.find((f) => f.id === s.driveBackupsFolderId)) || same[0];
    for (const other of same) {
      if (other.id === keep.id) continue;
      const children = await listChildren(other.id);
      for (const child of children) await moveFile(child.id, keep.id);
      await renameFile(other.id, `${name} (repetida, ya vacía)`);
      done.push(`unió ${children.length} ${children.length === 1 ? "archivo" : "archivos"} de una carpeta «${name}» repetida`);
    }
    if (name === ROOT_FOLDERS.backups && keep.id !== s.driveBackupsFolderId) {
      await db.update(settings).set({ driveBackupsFolderId: keep.id }).where(eq(settings.id, 1));
    }
  }

  if (s.driveContingencyFileId) {
    const sheet = await getFile(s.driveContingencyFileId);
    if (sheet && !sheet.trashed) {
      const target = await ensureChildFolder(root, ROOT_FOLDERS.contingency);
      if (!sheet.parents?.includes(target)) {
        await moveFile(sheet.id, target);
        done.push("llevó la hoja compartida a Contingencia");
      }
    }
  }

  const exports = (await listChildren(root, `mimeType = '${SHEET_MIME}' and name contains 'Exportación '`)).filter((f) => f.name.startsWith("Exportación "));
  if (exports.length) {
    const target = await ensureChildFolder(root, ROOT_FOLDERS.exports);
    for (const f of exports) await moveFile(f.id, target);
    done.push(`llevó ${exports.length} ${exports.length === 1 ? "exportación" : "exportaciones"} a Exportaciones`);
  }

  const loose = new Set((await listChildren(root, `mimeType = '${FOLDER_MIME}'`)).map((f) => f.id));
  const jobFolders = (await db.select({ folder: jobs.driveFolderId, year: jobs.year }).from(jobs))
    .filter((j): j is { folder: string; year: number } => !!j.folder && loose.has(j.folder));
  if (jobFolders.length) {
    const jobsRoot = await ensureChildFolder(root, ROOT_FOLDERS.jobs);
    const years = new Map<number, string>();
    for (const j of jobFolders) {
      if (!years.has(j.year)) years.set(j.year, await ensureChildFolder(jobsRoot, String(j.year)));
      await moveFile(j.folder, years.get(j.year)!);
    }
    done.push(`llevó ${jobFolders.length} ${jobFolders.length === 1 ? "carpeta de trabajo" : "carpetas de trabajos"} a Trabajos`);
  }
  return done;
}

/** La «Planilla base · Trampil»: una planilla vacía con el script pegado (scripts/planilla/LEEME.md). */
export function sheetTemplateId() {
  return process.env.SHEETS_TEMPLATE_ID?.trim() || null;
}

export const NO_SCRIPT_WARNING = "La hoja compartida se creó sin el menú Trampil. Pega el script siguiendo los pasos.";

/**
 * Crea la hoja compartida una sola vez. Primero copia la plantilla, que trae el script;
 * si la app aún no puede leerla, sube la planilla como antes y avisa que falta el script.
 * Con `strict`, un problema de acceso a la plantilla se devuelve para pedir el Picker.
 */
export async function createSharedSheet(folderId: string, rootId: string, template: Awaited<ReturnType<typeof contingencyTemplate>>, strict: boolean) {
  const name = "Planilla de contingencia";
  const templateId = sheetTemplateId();
  let created: DriveFile | null = null;
  let warning: string | null = null;
  if (templateId) {
    try {
      created = await copySpreadsheet(templateId, { name, parentId: folderId });
    } catch (error) {
      if (strict || !(error instanceof DriveError) || error instanceof DriveDisconnectedError) throw error;
      console.error("No se pudo copiar la plantilla", error);
    }
  }
  if (!created) {
    created = await uploadSpreadsheet({ name, parentId: folderId, data: Buffer.from(await template.xlsx.writeBuffer()) });
    if (templateId) warning = NO_SCRIPT_WARNING;
  }
  await setPeruFormat(created.id).catch((e) => console.error("Contingencia sin formato peruano", e));
  // Si coincidieron el cron y un respaldo manual, se publica un único enlace.
  const saved = await db.update(settings).set({ driveContingencyFileId: created.id }).where(and(
    eq(settings.id, 1), isNull(settings.driveContingencyFileId), eq(settings.driveRootFolderId, rootId),
  )).returning({ id: settings.id });
  if (!saved.length) {
    await trashFile(created.id);
    return { id: null, warning: null };
  }
  // La copia y el Excel se completan con la misma actualización de cada respaldo:
  // pestañas, casillas, protecciones, formato condicional y listas de consulta.
  await refreshReferences(created.id, grids => referenceRequests(template, grids)).catch((e) => {
    console.error("Contingencia nueva sin botones", e);
    warning = "La hoja compartida se creó, pero sin las casillas-botón. Vuelve a hacer un respaldo.";
  });
  return { id: created.id, warning };
}

/** Los respaldos que hay en Drive, del más reciente al más antiguo. */
export async function listBackups() {
  const folderId = await ensureBackupsFolder();
  const files = await listChildren(folderId, "name contains 'Respaldo '");
  const { driveContingencyFileId } = await getSettings();
  return files
    .filter(f => f.id !== driveContingencyFileId)
    .map((f) => ({ id: f.id, name: f.name, day: /(\d{4}-\d{2}-\d{2})/.exec(f.name)?.[1] ?? null, link: f.webViewLink ?? `https://docs.google.com/spreadsheets/d/${f.id}`, createdAt: f.createdTime ?? null }))
    .filter((f) => f.day)
    .sort((a, b) => b.day!.localeCompare(a.day!) || (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
}

/** Incluye los fallos aunque no se haya creado el archivo en Drive. */
export async function backupActivity() {
  const events = await db.select({
    at: auditLog.createdAt, action: auditLog.action, after: auditLog.after, userId: auditLog.userId,
  }).from(auditLog).where(and(
    eq(auditLog.entity, "configuracion"), eq(auditLog.entityId, "respaldo"),
    inArray(auditLog.action, ["respaldo", "respaldo_fallido"]),
    gte(auditLog.createdAt, limaInstant(addDays(todayLima(), -30))),
  )).orderBy(desc(auditLog.createdAt));
  return events.map((event) => ({
    at: event.at.toISOString(),
    manual: !!event.userId,
    failed: event.action === "respaldo_fallido",
    referenceWarning: (event.after as { referenceWarning?: string } | null)?.referenceWarning ?? null,
    reason: (event.after as { reason?: string } | null)?.reason ?? null,
    fileId: (event.after as { backupId?: string } | null)?.backupId ?? null,
  })).filter((event) => event.failed || event.fileId);
}

/* ---------- Lectura de lo escrito a mano ---------- */

function lookup<T extends string>(keys: readonly T[], labels: Record<T, string>) {
  const m = new Map<string, T>();
  for (const k of keys) {
    m.set(normalizeText(k), k);
    m.set(normalizeText(k.replace(/_/g, " ")), k);
    m.set(normalizeText(labels[k]), k);
  }
  return (v: string) => m.get(normalizeText(v));
}
const parseStatus = lookup<JobStatus>(STATUSES, STATUS_LABEL);
const parseUrgency = lookup<Urgency>(URGENCIES, URGENCY_LABEL);
const parseMethod = lookup<PaymentMethod>(METHODS, METHOD_LABEL);

function parseDay(v: string): string | null | undefined {
  if (!v) return null;
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(v);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/.exec(v);
  if (m) return `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return undefined;
}
function parseDateTime(v: string, defaultTime = "18:00"): Date | undefined {
  const d = parseDay(v);
  if (!d) return undefined;
  const t = /(\d{1,2}):(\d{2})/.exec(v.slice(8));
  return limaInstant(d, t ? `${t[1].padStart(2, "0")}:${t[2]}` : defaultTime);
}
function parseMoney(v: string): number | null | undefined {
  if (!v) return null;
  const clean = v.replace(/s\/|pen|\s/gi, "").replace(/,(?=\d{3}(\D|$))/g, "").replace(",", ".");
  return /^\d+(\.\d{1,2})?$/.test(clean) ? Number(clean) : undefined;
}
const get = (r: SheetRow, ...keys: string[]) => {
  for (const k of keys) if (r[k]?.trim()) return r[k].trim();
  return "";
};
const CODE_RE = /^([A-Z]{2})(\d{2})-(\d{1,6})$/;
/** «PL26-014» o lo que deja un desplegable («PL26-014 · …»): se queda con el código. */
const codeOf = (v: string) => {
  const t = v.toUpperCase().replace(/\s/g, "");
  const code = t.split("·")[0];
  const parts = CODE_RE.exec(code);
  return parts ? jobCode(parts[1], 2000 + Number(parts[2]), Number(parts[3])) : code;
};
const yes = (v: string) => ["si", "sí", "s", "x", "hecho"].includes(normalizeText(v));

/* ---------- Plan de importación (RF-28 y RF-34) ---------- */

export type PlanItem = { sheet: string; line: number; label: string; action: string; error?: string; itemLines?: number[] };
type Line = { doneBy?: { user: string | null; externo: string | null }; serviceItemId: string; code: string; categoryCode: string; prefix: string; name: string; detail: string | null; unit: string; pricingMode: "fijo" | "ciclo"; basePrice: number; factor: number; quantity: number; hours: number; amount: number };
type ClientOp = { kind: "client"; whatsapp: string; data: Omit<typeof clients.$inferInsert, "id">; notes: string[] };
type JobOp = {
  kind: "job";
  whatsapp: string;
  code: string | null;
  prefix: string;
  parentCode: string | null;
  lines: Line[];
  /** El respaldo dice qué ítems están hechos y por quién: no se deducen del estado. */
  explicitDone: boolean;
  notes: string[];
  data: { university: string | null; cancelReason: string | null; title: string; complexityExtra: number; cycle: number; course: string | null; professor: string | null; section: string | null; academicTerm: string | null; dueAt: Date; urgency: Urgency; urgencyPct: number; price: number; estimatedHours: number; status: JobStatus; responsibleId: string | null; externoId: string | null; correctionRounds: number };
};
/** release: «Soltó el pedido» en Motivo (RF-61). Trae la nota para quien lo tome, o "". */
type StatusOp = { kind: "status"; code: string; status: JobStatus; at: Date; who: string; release?: string };
/** Ítem terminado durante la caída («Ítems hechos»), de un trabajo del sistema o de uno nuevo. */
type DoneOp = { kind: "done"; code: string; itemCode: string; at: Date; who: string };
type PaymentOp = { kind: "payment"; code: string; amount: number; paidAt: Date; method: PaymentMethod; operationNumber: string | null; payKind: "pago" | "devolucion"; label: string; reason: string | null; who: string };
type Op = ClientOp | JobOp | StatusOp | DoneOp | PaymentOp;

export type ImportPlan = { items: PlanItem[]; ops: Op[]; errors: number };
type Sheets = Record<string, { rows: { line: number; values: SheetRow }[] }>;

async function context() {
  const [catalog, people, exts, cs, js, s] = await Promise.all([
    db.select({ item: serviceItems, cat: serviceCategories }).from(serviceItems).innerJoin(serviceCategories, eq(serviceCategories.id, serviceItems.categoryId)),
    db.select({ id: users.id, name: users.name, roles: users.roles }).from(users),
    db.select({ id: externos.id, name: externos.name }).from(externos),
    db.select({ id: clients.id, whatsapp: clients.whatsapp }).from(clients),
    db.select({ id: jobs.id, code: jobs.code, clientId: jobs.clientId, year: jobs.year, seq: jobs.seq }).from(jobs),
    getSettings(),
  ]);
  return {
    s,
    itemByCode: new Map(catalog.map((c) => [c.item.code.toUpperCase(), c])),
    custom: catalog.find((c) => c.cat.isCustom),
    person: (n: string) => people.find((p) => normalizeText(p.name) === normalizeText(n) || normalizeText(p.name.split(" ")[0]) === normalizeText(n)),
    externo: (n: string) => exts.find((e) => normalizeText(e.name) === normalizeText(n)),
    clientByWhatsapp: new Map(cs.map((c) => [c.whatsapp, c])),
    jobByCode: new Map(js.map((j) => [j.code, j])),
    seqTaken: new Set(js.map((j) => `${j.year}-${j.seq}`)),
  };
}

/** Arma el plan sin tocar la base. «planilla» lee Clientes, Trabajos y Pagos; «contingencia» las hojas de la sección 7.3. */
export async function buildPlan(sheets: Sheets, mode: "planilla" | "contingencia"): Promise<ImportPlan> {
  const ctx = await context();
  const items: PlanItem[] = [];
  const ops: Op[] = [];
  const newClients = new Set<string>();
  const newJobs = new Map<string, string>();
  const clientSheet = mode === "planilla" ? "Clientes" : CONTINGENCY.clients;
  const jobSheet = mode === "planilla" ? "Trabajos" : CONTINGENCY.jobs;
  const paySheet = mode === "planilla" ? "Pagos" : CONTINGENCY.payments;
  if (!sheets[clientSheet] && !sheets[jobSheet]) {
    return { items: [{ sheet: "—", line: 0, label: "Archivo", action: "", error: `No tiene las hojas «${clientSheet}» ni «${jobSheet}». Usa la plantilla del sistema.` }], ops: [], errors: 1 };
  }

  for (const { line, values: r } of sheets[clientSheet]?.rows ?? []) {
    const name = get(r, "Nombre");
    const whatsapp = normalizePhone(get(r, "WhatsApp"));
    const it: PlanItem = { sheet: clientSheet, line, label: name || "(sin nombre)", action: "Crear cliente" };
    items.push(it);
    const cycle = Number(get(r, "Ciclo"));
    if (name.length < 2) it.error = "Falta el nombre";
    else if (whatsapp.length !== 9) it.error = "WhatsApp no válido (9 dígitos)";
    else if (newClients.has(whatsapp)) it.error = "WhatsApp repetido en el archivo";
    else if (ctx.clientByWhatsapp.has(whatsapp)) {
      it.action = "Cliente existente · Se conserva su ficha";
      continue;
    }
    if (it.error) continue;
    newClients.add(whatsapp);
    ops.push({
      kind: "client",
      whatsapp,
      notes: get(r, "Observaciones").split(" | ").map((x) => x.trim()).filter(Boolean),
      data: {
        name,
        whatsapp,
        university: get(r, "Universidad") || null,
        career: get(r, "Carrera") || null,
        cycle: cycle >= 1 && cycle <= 10 ? Math.round(cycle) : null,
        source: get(r, "Cómo llegó") || null,
        software: get(r, "Software") || null,
        softwareVersion: get(r, "Versión") || null,
        usualFormat: get(r, "Formato habitual") || null,
        origin: mode === "planilla" ? "importacion" : "contingencia",
      },
    });
  }

  // Contingencia: los ítems van en su propia hoja, una fila por ítem, con el código del trabajo.
  const itemRows = new Map<string, { line: number; values: SheetRow }[]>();
  if (mode === "contingencia") {
    for (const row of sheets[CONTINGENCY.items]?.rows ?? []) {
      const code = codeOf(get(row.values, "Código del trabajo"));
      if (!get(row.values, "Ítem") && !code) continue;
      itemRows.set(code, [...(itemRows.get(code) ?? []), row]);
    }
  }

  const pendingCodes = new Map<string, number>();
  if (mode === "contingencia") {
    for (const { values } of sheets[jobSheet]?.rows ?? []) {
      const code = codeOf(get(values, "Código"));
      pendingCodes.set(code, (pendingCodes.get(code) ?? 0) + 1);
    }
  }
  for (const { line, values: r } of sheets[jobSheet]?.rows ?? []) {
    const rawCode = codeOf(get(r, "Código"));
    const whatsapp = normalizePhone(get(r, "WhatsApp del cliente").split("·").find((x) => /\d{6}/.test(x.replace(/\D/g, ""))) ?? "");
    const title = get(r, "Descripción");
    const it: PlanItem = { sheet: jobSheet, line, label: rawCode || title.slice(0, 40) || "(sin datos)", action: rawCode ? `Crear ${rawCode}` : "Crear trabajo con código nuevo" };
    items.push(it);
    const m = rawCode ? CODE_RE.exec(rawCode) : null;
    const code = m ? rawCode : null;
    const cycleRaw = Number(get(r, "Ciclo", "Ciclo de la carrera") || 5);
    const cycle = cycleRaw >= 1 && cycleRaw <= 10 ? Math.round(cycleRaw) : NaN;
    const due = parseDateTime(get(r, "Fecha de entrega"));
    const price = parseMoney(get(r, "Precio final", "Precio"));
    const extra = parseMoney(get(r, "Adicional"));
    const urgencyRaw = get(r, "Urgencia");
    const urgency = urgencyRaw ? parseUrgency(urgencyRaw) : "normal";
    const statusRaw = mode === "planilla" ? get(r, "Estado") : "";
    const status = statusRaw ? parseStatus(statusRaw) : "confirmado";
    const who = get(r, "Responsable");
    const person = who ? ctx.person(who) : null;
    const ext = who && !person ? ctx.externo(who) : null;
    const parentCode = codeOf(get(r, "Relacionado con")) || null;
    const rounds = Number(get(r, "Correcciones") || 0);

    // Ítems: «PL-02 x2, PL-06». Sin ítems, va como Personalizado con la descripción y el precio.
    const factor = Number.isFinite(cycle) ? cycleFactor(ctx.s.cycleFactors, cycle) : 1;
    const lines: Line[] = [];
    let itemError: string | null = null;
    for (const part of get(r, "Ítems", "Items").split(/[,;]/).map((x) => x.trim()).filter(Boolean)) {
      const pm = /^([A-Za-z]{2,3}-\d{1,2})\s*(?:[x×*]\s*(\d+))?$/.exec(part);
      const c = pm ? ctx.itemByCode.get(pm[1].toUpperCase()) : undefined;
      if (!c || c.cat.isCustom) {
        itemError = `El ítem «${part}» no está en el tarifario`;
        break;
      }
      const q = Number(pm![2] ?? 1);
      lines.push({ serviceItemId: c.item.id, code: c.item.code, categoryCode: c.cat.code, prefix: c.cat.prefix, name: c.item.name, detail: null, unit: c.item.unit, pricingMode: c.item.pricingMode, basePrice: c.item.basePrice, factor: c.item.pricingMode === "ciclo" ? factor : 1, quantity: q, hours: round2((c.item.hours ?? 0) * q), amount: lineAmount({ basePrice: c.item.basePrice, quantity: q, pricingMode: c.item.pricingMode }, factor) });
    }
    for (const { line: itemLine, values: x } of (code && itemRows.get(code)) || []) {
      const raw = get(x, "Ítem");
      const c = ctx.itemByCode.get(/^[A-Za-z]{2,3}-\d{1,2}/.exec(raw)?.[0].toUpperCase() ?? "");
      const q = Number(get(x, "Cantidad") || 1);
      if (!c || c.cat.isCustom) {
        itemError ??= `Ítems, fila ${itemLine}: «${raw || "(vacío)"}» no está en el tarifario`;
        continue;
      }
      if (!Number.isInteger(q) || q < 1) {
        itemError ??= `Ítems, fila ${itemLine}: cantidad no válida`;
        continue;
      }
      const who = get(x, "Quién");
      const doneBy = yes(get(x, "Hecho")) ? { user: (who && ctx.person(who)?.id) || null, externo: (who && !ctx.person(who) && ctx.externo(who)?.id) || null } : undefined;
      lines.push({ doneBy, serviceItemId: c.item.id, code: c.item.code, categoryCode: c.cat.code, prefix: c.cat.prefix, name: c.item.name, detail: null, unit: c.item.unit, pricingMode: c.item.pricingMode, basePrice: c.item.basePrice, factor: c.item.pricingMode === "ciclo" ? factor : 1, quantity: q, hours: round2((c.item.hours ?? 0) * q), amount: lineAmount({ basePrice: c.item.basePrice, quantity: q, pricingMode: c.item.pricingMode }, factor) });
    }
    // Respaldo: «PL-02 · Ana Torres; PL-06». Se marca el primer ítem de ese código aún sin marcar.
    const doneList = get(r, "Ítems hechos");
    const explicitDone = mode === "planilla" && "Ítems hechos" in r;
    for (const part of doneList.split(";").map((x) => x.trim()).filter(Boolean)) {
      const [rawItem, ...rest] = part.split("·");
      const itemCode = rawItem.trim().toUpperCase();
      const who = rest.join("·").trim();
      const line = lines.find((l) => l.code === itemCode && !l.doneBy);
      if (!line) {
        itemError ??= `En «Ítems hechos», ${itemCode} no está entre los ítems del trabajo`;
        continue;
      }
      const user = who ? ctx.person(who) : null;
      const ext = who && !user ? ctx.externo(who) : null;
      line.doneBy = { user: user?.id ?? null, externo: ext?.id ?? null };
    }
    if (code) {
      it.itemLines = itemRows.get(code)?.map(row => row.line);
      itemRows.delete(code);
    }
    const pct = urgency ? ctx.s.urgency[urgency].pct : 0;
    const computed = round2(lines.reduce((a, l) => a + l.amount, 0) * (1 + pct / 100) + (extra ?? 0));
    const finalPrice = price ?? (lines.length ? computed : null);
    if (!lines.length && ctx.custom && finalPrice != null) {
      lines.push({ serviceItemId: ctx.custom.item.id, code: ctx.custom.item.code, categoryCode: ctx.custom.cat.code, prefix: ctx.custom.cat.prefix, name: ctx.custom.item.name, detail: title, unit: ctx.custom.item.unit, pricingMode: "fijo", basePrice: round2(finalPrice / (1 + pct / 100)), factor: 1, quantity: 1, hours: 0, amount: round2(finalPrice / (1 + pct / 100)) });
    }
    const prefix = m?.[1] ?? (lines.find((l) => l.categoryCode !== "OT")?.prefix ?? "OT");

    if (mode === "contingencia" && !rawCode) it.error = "Falta el código del trabajo";
    else if ((pendingCodes.get(rawCode) ?? 0) > 1) it.error = "Código repetido en la hoja. Revisa también sus ítems y pagos";
    else if (rawCode && !m) it.error = "Código no válido (formato PL26-014)";
    else if (code && (ctx.jobByCode.has(code) || newJobs.has(code))) it.error = `El código ${code} ya existe`;
    else if (code && ctx.seqTaken.has(`${2000 + Number(m![2])}-${Number(m![3])}`)) it.error = `El número ${Number(m![3])} de 20${m![2]} ya lo usa otro trabajo`;
    else if (whatsapp.length !== 9) it.error = "Falta el WhatsApp del cliente";
    else if (!ctx.clientByWhatsapp.has(whatsapp) && !newClients.has(whatsapp)) it.error = "El cliente no existe: agrégalo en la hoja de clientes";
    else if (title.length < 3) it.error = "Falta la descripción";
    else if (!Number.isFinite(cycle)) it.error = "Ciclo no válido (1 a 10)";
    else if (itemError) it.error = itemError;
    else if (!due) it.error = "Fecha de entrega no válida";
    else if (price === undefined) it.error = "Precio no válido";
    else if (extra === undefined) it.error = "Adicional no válido";
    else if (finalPrice == null) it.error = "Falta el precio o los ítems";
    else if (!urgency) it.error = `Urgencia «${urgencyRaw}» no válida`;
    else if (!status) it.error = `Estado «${statusRaw}» no válido`;
    else if (who && !person && !ext) it.error = `«${who}» no está en Producción ni es un externo`;
    else if (parentCode && !ctx.jobByCode.has(parentCode) && !newJobs.has(parentCode)) it.error = `No existe el trabajo ${parentCode} para relacionarlo`;
    if (it.error || !due || !urgency || !status || finalPrice == null) continue;
    if (code && m) {
      newJobs.set(code, whatsapp);
      ctx.seqTaken.add(`${2000 + Number(m[2])}-${Number(m[3])}`);
    }
    ops.push({
      kind: "job",
      whatsapp,
      code,
      prefix,
      parentCode,
      lines,
      explicitDone,
      notes: get(r, "Notas").split(" | ").map((x) => x.trim()).filter(Boolean),
      data: {
        university: get(r, "Universidad") || null,
        cancelReason: status === "cancelado" ? get(r, "Motivo de cancelación") || null : null,
        title,
        complexityExtra: price == null ? (extra ?? 0) : 0,
        cycle,
        course: get(r, "Curso") || null,
        professor: get(r, "Profesor") || null,
        section: get(r, "Sección") || null,
        academicTerm: get(r, "Ciclo académico") || academicTermFor(due),
        dueAt: due,
        urgency,
        urgencyPct: pct,
        price: finalPrice,
        estimatedHours: round2(lines.reduce((a, l) => a + l.hours, 0)),
        status,
        responsibleId: person?.id ?? null,
        externoId: ext?.id ?? null,
        correctionRounds: Number.isFinite(rounds) && rounds > 0 ? Math.floor(rounds) : 0,
      },
    });
  }

  for (const [code, rows] of itemRows) {
    for (const { line } of rows) items.push({ sheet: CONTINGENCY.items, line, label: code || "(sin código)", action: "", error: code ? `${code} no está en «${CONTINGENCY.jobs}»` : "Falta el código del trabajo" });
  }

  const known = (code: string) => newJobs.has(code) || (!pendingCodes.has(code) && ctx.jobByCode.has(code));
  if (mode === "contingencia") {
    const rows = (sheets[CONTINGENCY.statuses]?.rows ?? []).map((x) => ({ ...x, at: parseDateTime(get(x.values, "Fecha y hora")) })).sort((a, b) => (a.at?.getTime() ?? 0) - (b.at?.getTime() ?? 0));
    for (const { line, values: r, at } of rows) {
      const code = codeOf(get(r, "Código"));
      const raw = get(r, "Nuevo estado");
      const status = parseStatus(raw);
      const motive = get(r, "Motivo");
      const release = /^solt[oó]/i.test(motive) ? motive.replace(/^solt[oó] el pedido\s*[·:-]?\s*/i, "").trim() : undefined;
      const it: PlanItem = { sheet: CONTINGENCY.statuses, line, label: code, action: release !== undefined ? "Soltar el pedido" : `Cambiar a ${status ? STATUS_LABEL[status] : raw}` };
      items.push(it);
      if (!known(code)) it.error = `No existe el trabajo ${code}`;
      else if (!status) it.error = `Estado «${raw}» no válido`;
      else if (!at) it.error = "Fecha y hora no válida";
      if (it.error || !status || !at) continue;
      ops.push({ kind: "status", code, status, at, who: get(r, "Quién"), release });
    }
    for (const { line, values: r } of sheets[CONTINGENCY.done]?.rows ?? []) {
      const code = codeOf(get(r, "Código"));
      const raw = get(r, "Ítem");
      const itemCode = /^[A-Za-z]{2,3}-\d{1,2}/.exec(raw)?.[0].toUpperCase() ?? "";
      const at = parseDateTime(get(r, "Fecha y hora")) ?? new Date();
      const it: PlanItem = { sheet: CONTINGENCY.done, line, label: code, action: `Marcar hecho ${itemCode || raw}` };
      items.push(it);
      if (!known(code)) it.error = `No existe el trabajo ${code}`;
      else if (!itemCode) it.error = `Ítem «${raw || "(vacío)"}» no válido`;
      if (it.error) continue;
      ops.push({ kind: "done", code, itemCode, at, who: get(r, "Quién") });
    }
  }
  for (const { line, values: r } of sheets[paySheet]?.rows ?? []) {
    const code = codeOf(get(r, "Código del trabajo"));
    const amount = parseMoney(get(r, "Monto"));
    const methodRaw = get(r, "Medio");
    const method = parseMethod(methodRaw);
    const paidAt = parseDateTime(get(r, "Fecha"), "12:00");
    const type = normalizeText(get(r, "Tipo"));
    const payKind = type.startsWith("devol") ? "devolucion" : "pago";
    const label = payKind === "devolucion" ? "Devolución" : type.startsWith("adel") ? "Adelanto" : "Pago";
    const it: PlanItem = { sheet: paySheet, line, label: code, action: `Registrar ${payKind === "devolucion" ? "devolución" : "pago"} de S/ ${amount ?? "?"}` };
    items.push(it);
    if (!known(code)) it.error = `No existe el trabajo ${code}`;
    else if (!amount || amount <= 0) it.error = "Monto no válido";
    else if (!paidAt) it.error = "Fecha no válida";
    else if (!method) it.error = `Medio «${methodRaw}» no válido`;
    if (it.error || !amount || !paidAt || !method) continue;
    ops.push({ kind: "payment", code, amount, paidAt, method, operationNumber: get(r, "Número de operación") || null, payKind, label, reason: get(r, "Motivo") || null, who: get(r, "Quién lo registró", "Registrado por") });
  }

  return { items, ops, errors: items.filter((i) => i.error).length };
}

/** Aplica el plan. Todo en un solo batch: o entra todo o no entra nada. */
export async function applyPlan(plan: ImportPlan, meta: { userId: string; mode: "planilla" | "contingencia"; fileName: string; hash: string; fileId: string | null; receipt?: Record<string, string> }) {
  const ctx = await context();
  const origin = meta.mode === "planilla" ? ("importacion" as const) : ("contingencia" as const);
  const q: unknown[] = [];
  const clientId = new Map<string, string>();
  for (const op of plan.ops) {
    if (op.kind !== "client") continue;
    const id = crypto.randomUUID();
    clientId.set(op.whatsapp, id);
    q.push(db.insert(clients).values({ id, ...op.data, createdById: meta.userId }));
    for (const body of op.notes) q.push(db.insert(clientObservations).values({ clientId: id, body, authorId: meta.userId }));
  }

  const year = yearLima();
  const counter = await db.query.jobCounters.findFirst({ where: eq(jobCounters.year, year) });
  let last = counter?.last ?? ctx.s.codeStart - 1;
  for (const op of plan.ops) {
    if (op.kind !== "job" || !op.code) continue;
    const m = CODE_RE.exec(op.code)!;
    ctx.seqTaken.add(`${2000 + Number(m[2])}-${Number(m[3])}`);
  }
  const jobId = new Map<string, string>();
  const created: string[] = [];
  for (const op of plan.ops) {
    if (op.kind !== "job") continue;
    const id = crypto.randomUUID();
    let code = op.code;
    let y = year;
    let seq: number;
    if (code) {
      const m = CODE_RE.exec(code)!;
      y = 2000 + Number(m[2]);
      seq = Number(m[3]);
      if (y === year) last = Math.max(last, seq);
    } else {
      do seq = ++last;
      while (ctx.seqTaken.has(`${year}-${seq}`));
      code = jobCode(op.prefix, year, seq);
    }
    jobId.set(code, id);
    created.push(code);
    const parent = op.parentCode ? (ctx.jobByCode.get(op.parentCode)?.id ?? jobId.get(op.parentCode) ?? null) : null;
    const cId = ctx.clientByWhatsapp.get(op.whatsapp)?.id ?? clientId.get(op.whatsapp)!;
    const taken = op.data.responsibleId || op.data.externoId ? op.data.dueAt : null;
    q.push(
      db.insert(jobs).values({ id, code, year: y, seq, clientId: cId, ...op.data, originalDueAt: op.data.dueAt, takenAt: taken, parentJobId: parent, origin, createdById: meta.userId, finishedAt: op.data.status === "finalizado" ? op.data.dueAt : null }),
    );
    op.lines.forEach(({ doneBy, ...l }, i) => q.push(db.insert(jobItems).values({ jobId: id, ...l, sortOrder: i, ...(!op.explicitDone && ["terminado", "en_revision", "finalizado"].includes(op.data.status) ? { doneAt: op.data.dueAt, doneById: op.data.responsibleId, doneByExternoId: op.data.externoId } : doneBy ? { doneAt: op.explicitDone ? op.data.dueAt : new Date(), doneById: doneBy.user, doneByExternoId: doneBy.externo } : {}) })));
    for (const body of op.notes) q.push(db.insert(jobNotes).values({ jobId: id, body, authorId: meta.userId }));
  }
  if (last !== (counter?.last ?? ctx.s.codeStart - 1)) q.push(db.insert(jobCounters).values({ year, last }).onConflictDoUpdate({ target: jobCounters.year, set: { last: sql`greatest(${jobCounters.last}, ${last})` } }));

  for (const op of plan.ops) {
    if (op.kind === "status") {
      const id = ctx.jobByCode.get(op.code)?.id ?? jobId.get(op.code)!;
      const by = ctx.person(op.who);
      if (op.release !== undefined) {
        // «Soltar» en la planilla, como en la app: nadie lo tiene, lo hecho sigue a nombre de quien lo hizo.
        q.push(db.update(jobs).set({ status: op.status, statusChangedAt: op.at, responsibleId: null, externoId: null, takenAt: null }).where(eq(jobs.id, id)));
        q.push(audit({ entity: "trabajo", entityId: id, jobId: id, action: "soltar", summary: `soltó ${op.code} (contingencia)${op.release ? ` · «${op.release}»` : ""}`, after: { nota: op.release || null }, userId: by?.id ?? meta.userId, source: origin }));
        if (op.release) q.push(db.insert(jobNotes).values({ jobId: id, body: op.release, isHandoff: true, authorId: by?.id ?? meta.userId }));
        continue;
      }
      // «Tomar pedido» en la planilla: pasa a En proceso y, si nadie lo tenía, queda a nombre de quien lo anotó.
      const take = op.status === "en_proceso" && by ? { responsibleId: sql`coalesce(${jobs.responsibleId}, ${by.id})`, takenAt: sql`coalesce(${jobs.takenAt}, ${op.at})` } : {};
      q.push(db.update(jobs).set({ status: op.status, statusChangedAt: op.at, ...take, ...(op.status === "finalizado" ? { finishedAt: op.at } : {}) }).where(eq(jobs.id, id)));
      q.push(audit({ entity: "trabajo", entityId: id, jobId: id, action: "estado", summary: `pasó ${op.code} a ${STATUS_LABEL[op.status]} (contingencia)`, after: { status: op.status }, userId: by?.id ?? meta.userId, source: origin }));
    }
    if (op.kind === "done") {
      const id = ctx.jobByCode.get(op.code)?.id ?? jobId.get(op.code)!;
      const by = ctx.person(op.who);
      const ext = by ? undefined : ctx.externo(op.who);
      q.push(db.update(jobItems).set({ doneAt: op.at, doneById: by?.id ?? null, doneByExternoId: ext?.id ?? null }).where(and(eq(jobItems.jobId, id), eq(jobItems.code, op.itemCode), isNull(jobItems.doneAt))));
      q.push(audit({ entity: "trabajo", entityId: id, jobId: id, action: "item", summary: `marcó hecho ${op.itemCode} en ${op.code} (contingencia)`, userId: by?.id ?? meta.userId, source: origin }));
    }
    if (op.kind === "payment") {
      const id = ctx.jobByCode.get(op.code)?.id ?? jobId.get(op.code)!;
      const by = ctx.person(op.who);
      q.push(db.insert(payments).values({ jobId: id, kind: op.payKind, amount: op.amount, paidAt: op.paidAt, method: op.method, operationNumber: op.operationNumber, reason: op.reason, label: op.label, origin, createdById: by?.id ?? meta.userId }));
    }
  }
  const counts = { clientes: clientId.size, trabajos: created.length, pagos: plan.ops.filter((o) => o.kind === "payment").length, estados: plan.ops.filter((o) => o.kind === "status").length, items: plan.ops.filter((o) => o.kind === "done").length };
  // La restricción única de contentHash reserva el lote en la misma transacción
  // que los pagos. Si falla una escritura, se puede volver a intentar.
  q.unshift(db.insert(imports).values({
    kind: meta.mode, driveFileId: meta.fileId, fileName: meta.fileName, contentHash: meta.hash, importedById: meta.userId,
    summary: { ...counts, codes: created, omitidas: plan.errors, receipt: meta.receipt },
  }));
  q.push(audit({ entity: "importacion", entityId: meta.hash.slice(0, 16), action: "importar", summary: `importó ${meta.fileName}: ${counts.clientes} clientes, ${counts.trabajos} trabajos, ${counts.pagos} pagos`, after: counts, userId: meta.userId, source: origin }));
  await batch(q as never);
  return { ...counts, codes: created };
}
