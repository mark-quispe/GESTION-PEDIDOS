"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { db, batch } from "@/db";
import { auditLog, jobExtras, jobItems, jobs, payments } from "@/db/schema";
import type { ActionResult } from "@/actions/result";
import { assertRole } from "@/lib/auth-guard";
import { assertId, fail, invalid, UserError } from "@/lib/action-utils";
import { audit } from "@/lib/audit";
import { limaInstant, todayLima } from "@/lib/dates";
import { isClosed, paidNet, round2 } from "@/lib/domain";
import { formatMoney } from "@/lib/utils";
import { REFUND_REASON, paymentSchema, refundReasonText, refundSchema, type PaymentInput, type RefundInput } from "@/lib/validation/jobs";

const done = () => revalidatePath("/", "layout");

/** Instante del pago: hoy con la hora actual, otro día al mediodía. */
function paidInstant(day: string) {
  return day === todayLima() ? new Date() : limaInstant(day, "12:00");
}

/** RF-14 y RF-15: el pago queda confirmado al momento; el admin lo revisa después. */
export async function registerPayment(input: PaymentInput): Promise<ActionResult<{ paymentId: string; pending: number; confirmed: boolean }>> {
  try {
    const user = await assertRole();
    const parsed = paymentSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const v = parsed.data;
    const paymentId = crypto.randomUUID();
    const job = await db.query.jobs.findFirst({ where: and(eq(jobs.id, v.jobId), isNull(jobs.deletedAt)) });
    if (!job) throw new UserError("Ese trabajo ya no existe.");
    // RF-48: en un trabajo cerrado (finalizado o cancelado) solo el admin registra pagos.
    if (isClosed(job.status) && !user.isAdmin) throw new UserError("Este trabajo está cerrado: solo el admin registra pagos.");
    const pays = await db.select().from(payments).where(and(eq(payments.jobId, job.id), isNull(payments.deletedAt)));
    const extras = await db.select().from(jobExtras).where(and(eq(jobExtras.jobId, job.id), isNull(jobExtras.deletedAt)));
    const total = round2(job.price + extras.reduce((a, e) => a + e.amount, 0));
    const paid = paidNet(pays);
    if (round2(total - paid) <= 0) throw new UserError("Este trabajo ya está pagado. No tiene saldo pendiente para registrar otro pago.");
    const label = paid <= 0 && job.status !== "finalizado" ? "Adelanto" : "Pago";
    await batch([
      db.insert(payments).values({
        id: paymentId,
        jobId: job.id,
        amount: v.amount,
        method: v.method,
        paidAt: paidInstant(v.paidDate),
        operationNumber: v.operationNumber,
        reason: v.note,
        label,
        createdById: user.id,
      }),
      audit({ entity: "pago", entityId: job.id, jobId: job.id, action: "pago", summary: `registró un pago de ${formatMoney(v.amount)}`, after: v, userId: user.id }),
      // Cotización que llega al 50 % con este pago: pasa sola a Confirmado (Mark, 28/11).
      ...(job.status === "cotizacion" && paid + v.amount + 0.004 >= total / 2
        ? [
            db.update(jobs).set({ status: "confirmado" as const, statusChangedAt: new Date() }).where(eq(jobs.id, job.id)),
            audit({ entity: "trabajo", entityId: job.id, jobId: job.id, action: "estado", summary: "confirmó la cotización al registrar el adelanto", before: { status: "cotizacion" }, after: { status: "confirmado" }, userId: user.id }),
          ]
        : []),
    ] as unknown as Parameters<typeof batch>[0]);
    done();
    return { ok: true, data: { paymentId, pending: round2(Math.max(0, total - paid - v.amount)), confirmed: job.status === "cotizacion" && paid + v.amount + 0.004 >= total / 2 } };
  } catch (e) {
    return fail(e);
  }
}

/** RF-42: devolución como movimiento aparte en negativo; puede pasar el trabajo a Cancelado. */
export async function registerRefund(input: RefundInput): Promise<ActionResult<{ paymentId: string }>> {
  try {
    const user = await assertRole();
    const parsed = refundSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const v = parsed.data;
    const paymentId = crypto.randomUUID();
    const job = await db.query.jobs.findFirst({ where: and(eq(jobs.id, v.jobId), isNull(jobs.deletedAt)) });
    if (!job) throw new UserError("Ese trabajo ya no existe.");
    // RF-48: en trabajos cerrados, solo el admin.
    if (isClosed(job.status) && !user.isAdmin) throw new UserError("Este trabajo está cerrado: solo el admin registra devoluciones.");
    const pays = await db.select().from(payments).where(and(eq(payments.jobId, job.id), isNull(payments.deletedAt)));
    const paid = paidNet(pays);
    if (v.amount > paid + 0.004) throw new UserError(`No se puede devolver más de lo pagado (${formatMoney(paid)}).`);
    const reason = `${REFUND_REASON[v.reasonKind]}${v.reasonNote ? ` · ${v.reasonNote}` : ""}`;
    // «Quitó un ítem»: el ítem sale del pedido y el precio baja lo que costaba (con su recargo).
    // Sin esto la devolución dejaría un «pendiente» falso por algo que ya no se cobra.
    const items = v.reasonKind === "quito_item" && v.removeItemIds?.length ? await db.select().from(jobItems).where(eq(jobItems.jobId, job.id)) : [];
    const gone = items.filter((i) => v.removeItemIds!.includes(i.id));
    if (gone.length && gone.length >= items.length) throw new UserError("No se pueden quitar todos los ítems: para eso anula el pedido.");
    const less = round2(gone.reduce((a, i) => a + i.amount, 0) * (1 + job.urgencyPct / 100));
    const newPrice = Math.max(0, round2(job.price - less));
    const q = [
      ...gone.map((i) => db.delete(jobItems).where(eq(jobItems.id, i.id))),
      ...(gone.length
        ? [
            db
              .update(jobs)
              .set({ price: newPrice, estimatedHours: Math.max(0, round2(job.estimatedHours - gone.reduce((a, i) => a + i.hours, 0))) })
              .where(eq(jobs.id, job.id)),
            audit({
              entity: "trabajo",
              entityId: job.id,
              jobId: job.id,
              action: "precio",
              summary: `quitó ${gone.map((i) => i.code).join(", ")} del pedido: ${formatMoney(job.price)} → ${formatMoney(newPrice)}`,
              before: { price: job.price },
              after: { price: newPrice },
              userId: user.id,
            }),
          ]
        : []),
      db.insert(payments).values({
        id: paymentId,
        jobId: job.id,
        kind: "devolucion",
        amount: v.amount,
        method: v.method,
        paidAt: paidInstant(v.paidDate),
        operationNumber: v.operationNumber,
        label: "Devolución",
        reason,
        createdById: user.id,
      }),
      audit({ entity: "pago", entityId: job.id, jobId: job.id, action: "devolucion", summary: `registró una devolución de ${formatMoney(v.amount)} · motivo: ${refundReasonText(reason)}`, userId: user.id }),
    ];
    if (v.cancelJob && job.status !== "cancelado") {
      q.push(
        db
          .update(jobs)
          .set({
            status: "cancelado",
            statusChangedAt: new Date(),
            cancelledAt: new Date(),
            cancelledById: user.id,
            cancelReason: REFUND_REASON[v.reasonKind],
            cancelNote: v.reasonNote,
            cancelledFromStatus: job.status,
          })
          .where(eq(jobs.id, job.id)) as never,
        audit({ entity: "trabajo", entityId: job.id, jobId: job.id, action: "anular", summary: `pasó el trabajo a Cancelado al devolver · ${reason}`, userId: user.id }) as never,
      );
    } else if (job.status === "confirmado" && paid - v.amount <= 0.004) {
      // RF-16 (18/12): un Confirmado que se queda sin nada pagado vuelve a Cotización.
      q.push(
        db.update(jobs).set({ status: "cotizacion", statusChangedAt: new Date() }).where(eq(jobs.id, job.id)) as never,
        audit({ entity: "trabajo", entityId: job.id, jobId: job.id, action: "estado", summary: `volvió el trabajo a Cotización: se devolvió todo lo pagado (motivo: ${refundReasonText(reason)})`, before: { status: "confirmado" }, after: { status: "cotizacion" }, userId: user.id }) as never,
      );
    }
    await batch(q as [(typeof q)[number], ...(typeof q)[number][]]);
    done();
    return { ok: true, data: { paymentId } };
  } catch (e) {
    return fail(e);
  }
}

/** RF-16: anular un pago (solo admin, con motivo). No se borra: queda tachado. */
export async function voidPayment(paymentId: string, reason: string): Promise<ActionResult> {
  try {
    const user = await assertRole("admin");
    assertId(paymentId, "pago");
    const why = typeof reason === "string" ? reason.trim() : "";
    if (why.length < 3) throw new UserError("Escribe el motivo.");
    const p = await db.query.payments.findFirst({ where: eq(payments.id, paymentId) });
    if (!p || p.voidedAt) throw new UserError("Ese pago ya no está vigente.");
    // Confirmado que se queda sin ningún pago: vuelve a Cotización, lo inverso de confirmar con el adelanto (Mark, 18/12).
    const job = await db.query.jobs.findFirst({ where: eq(jobs.id, p.jobId) });
    const others = await db.select().from(payments).where(and(eq(payments.jobId, p.jobId), isNull(payments.deletedAt)));
    const backToQuote = job?.status === "confirmado" && paidNet(others.filter(o => o.id !== p.id)) <= 0.004;
    await batch([
      db.update(payments).set({ voidedAt: new Date(), voidedById: user.id, voidReason: why }).where(eq(payments.id, paymentId)),
      audit({
        entity: "pago",
        entityId: paymentId,
        jobId: p.jobId,
        action: "anular_pago",
        summary: `anuló ${p.kind === "devolucion" ? "la devolución" : "el pago"} de ${formatMoney(p.amount)} · «${why}»`,
        before: { amount: p.amount },
        userId: user.id,
      }),
      ...(backToQuote
        ? [
            db.update(jobs).set({ status: "cotizacion" as const, statusChangedAt: new Date() }).where(eq(jobs.id, p.jobId)),
            audit({ entity: "trabajo", entityId: p.jobId, jobId: p.jobId, action: "estado", summary: `volvió el trabajo a Cotización: se anuló ${p.label === "Adelanto" ? "el adelanto" : "el pago"} («${why}»)`, before: { status: "confirmado" }, after: { status: "cotizacion" }, userId: user.id }),
          ]
        : []),
    ] as unknown as Parameters<typeof batch>[0]);
    done();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** RF-15: una revisión individual o de los pagos visibles en el filtro. */
export async function setReviewed(paymentId: string | string[], reviewed: boolean): Promise<ActionResult> {
  try {
    const user = await assertRole("admin");
    if (user.viewAsEmployee) throw new UserError("Vuelve a la vista de administrador para revisar pagos.");
    const ids = Array.isArray(paymentId) ? paymentId : [paymentId];
    if (!ids.length || typeof reviewed !== "boolean") throw new UserError("Dato no válido.");
    const changes = db.update(payments)
      .set(reviewed ? { reviewedAt: new Date(), reviewedById: user.id } : { reviewedAt: null, reviewedById: null })
      .where(and(
        inArray(payments.id, ids.map(id => assertId(id, "pago"))),
        isNull(payments.deletedAt), isNull(payments.voidedAt),
        reviewed ? isNull(payments.reviewedAt) : isNotNull(payments.reviewedAt),
      ))
      .returning({ id: payments.id, jobId: payments.jobId, amount: payments.amount });

    // El historial y el cambio se guardan juntos, solo para las filas que realmente cambiaron.
    await db.execute(sql`
      WITH changed AS (${changes.getSQL()})
      INSERT INTO ${auditLog} (entity, entity_id, job_id, action, summary, user_id)
      SELECT 'pago', id::text, job_id, 'revisar',
        CASE WHEN ${reviewed} THEN 'marcó revisado el pago de S/ ' || to_char(amount, 'FM9,999,999,990.00')
             ELSE 'quitó «revisado» de un pago' END,
        ${user.id}::uuid
      FROM changed
    `);
    done();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export type JobMoney = {
  id: string;
  code: string;
  title: string;
  clientName: string;
  clientUniversity: string | null;
  dueAt: string;
  status: string;
  price: number;
  extras: number;
  total: number;
  paid: number;
  pending: number;
  advance: number | null;
  payments: { id: string; paidAt: string; method: string; amount: number; kind: "pago" | "devolucion"; voided: boolean }[];
  itemsTotal: number;
  itemsDone: number;
  /** Ítems con lo que costó cada uno ya con el recargo (para «Quitó un ítem»). */
  items: { id: string; code: string; name: string; quantity: number; amount: number; done: boolean }[];
};

/** Resumen de dinero del trabajo para los paneles de pago y devolución. */
export async function getJobMoney(jobId: string): Promise<JobMoney | null> {
  await assertRole();
  const job = await db.query.jobs.findFirst({
    where: and(eq(jobs.id, assertId(jobId, "trabajo")), isNull(jobs.deletedAt)),
    with: { client: { columns: { name: true, university: true } }, items: { columns: { id: true, code: true, name: true, detail: true, categoryCode: true, quantity: true, amount: true, doneAt: true, sortOrder: true } } },
  });
  if (!job) return null;
  const pays = await db.select().from(payments).where(and(eq(payments.jobId, job.id), isNull(payments.deletedAt)));
  const extras = await db.select().from(jobExtras).where(and(eq(jobExtras.jobId, job.id), isNull(jobExtras.deletedAt)));
  const extraSum = round2(extras.reduce((a, e) => a + e.amount, 0));
  const total = round2(job.price + extraSum);
  const paid = paidNet(pays);
  const firstPay = pays.filter((p) => p.kind === "pago" && !p.voidedAt).sort((a, b) => a.paidAt.getTime() - b.paidAt.getTime())[0];
  return {
    id: job.id,
    code: job.code,
    title: job.title,
    clientName: job.client.name,
    clientUniversity: job.client.university,
    dueAt: job.dueAt.toISOString(),
    status: job.status,
    price: job.price,
    extras: extraSum,
    total,
    paid,
    pending: round2(Math.max(0, total - paid)),
    advance: firstPay?.amount ?? null,
    payments: pays
      .sort((a, b) => a.paidAt.getTime() - b.paidAt.getTime())
      .map((p) => ({ id: p.id, paidAt: p.paidAt.toISOString(), method: p.method, amount: p.amount, kind: p.kind, voided: !!p.voidedAt })),
    itemsTotal: job.items.length,
    itemsDone: job.items.filter((i) => i.doneAt).length,
    items: [...job.items]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((i) => ({ id: i.id, code: i.code, name: i.categoryCode === "OT" ? (i.detail ?? i.name) : i.name, quantity: i.quantity, amount: round2(i.amount * (1 + job.urgencyPct / 100)), done: !!i.doneAt })),
  };
}

/** RF-15 y RF-21: el admin corrige un pago; el valor anterior queda en el historial. */
export async function correctPayment(input: { paymentId: string; amount: number; method: "yape" | "plin" | "transferencia" | "efectivo"; paidDate: string; operationNumber?: string; reason: string }): Promise<ActionResult> {
  try {
    const user = await assertRole("admin");
    const why = input.reason?.trim() ?? "";
    if (why.length < 3) throw new UserError("Escribe el motivo de la corrección.");
    if (!(typeof input.amount === "number" && input.amount > 0 && input.amount <= 100000)) throw new UserError("El monto debe ser mayor que 0.");
    if (!["yape", "plin", "transferencia", "efectivo"].includes(input.method)) throw new UserError("Elige el medio de pago.");
    assertId(input.paymentId, "pago");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.paidDate)) throw new UserError("Elige la fecha.");
    const p = await db.query.payments.findFirst({ where: eq(payments.id, input.paymentId) });
    if (!p || p.voidedAt || p.deletedAt) throw new UserError("Ese pago ya no está vigente.");
    const sameDay = p.paidAt.toISOString().slice(0, 10) === limaInstant(input.paidDate, "12:00").toISOString().slice(0, 10);
    const after = {
      amount: round2(input.amount),
      method: input.method,
      operationNumber: input.operationNumber?.trim() || null,
      paidAt: sameDay ? p.paidAt : limaInstant(input.paidDate, "12:00"),
    };
    await batch([
      db.update(payments).set(after).where(eq(payments.id, p.id)),
      audit({
        entity: "pago",
        entityId: p.id,
        jobId: p.jobId,
        action: "corregir",
        summary: `corrigió ${p.kind === "devolucion" ? "la devolución" : "el pago"}: ${formatMoney(p.amount)} → ${formatMoney(after.amount)} · «${why}»`,
        before: { amount: p.amount, method: p.method, operationNumber: p.operationNumber, paidAt: p.paidAt },
        after: { ...after, reason: why },
        userId: user.id,
      }),
    ]);
    done();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
