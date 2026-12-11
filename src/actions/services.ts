"use server";

import { revalidatePath } from "next/cache";
import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db, batch } from "@/db";
import { serviceCategories, serviceItems, settings, type Urgency } from "@/db/schema";
import type { ActionResult } from "@/actions/result";
import { assertRole } from "@/lib/auth-guard";
import { assertId, fail, invalid, UserError } from "@/lib/action-utils";
import { audit } from "@/lib/audit";
import { getSettings } from "@/lib/settings";
import { URGENCY_LABEL } from "@/lib/domain";

const done = () => revalidatePath("/", "layout");

/** RF-57: plazo (horas) y recargo (%) de un nivel. Normal siempre 0 %. Solo admin. */
export async function setUrgency(level: Urgency, hours: number, pct: number): Promise<ActionResult> {
  try {
    const me = await assertRole("admin");
    const h = z.number().int().min(1).max(24 * 60).parse(hours);
    const p = level === "normal" ? 0 : z.number().int().min(0).max(500).parse(pct);
    const s = await getSettings();
    const before = s.urgency[level];
    if (before.hours === h && before.pct === p) return { ok: true };
    const urgency = { ...s.urgency, [level]: { hours: h, pct: p } };
    await batch([
      db.update(settings).set({ urgency }).where(eq(settings.id, 1)),
      audit({ entity: "configuracion", entityId: "1", action: "urgencia", summary: `cambió ${URGENCY_LABEL[level]}: ${before.hours} h +${before.pct} % → ${h} h +${p} %`, before, after: { hours: h, pct: p }, userId: me.id }),
    ]);
    done();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** RF-08: factor por ciclo (3 a 10; ciclo 1–2 queda ×1.00). «9–10» se guarda en los dos. */
export async function setCycleFactor(cycle: number, factor: number): Promise<ActionResult> {
  try {
    const me = await assertRole("admin");
    const c = z.number().int().min(3).max(10).parse(cycle);
    const f = Math.round(z.number().min(1).max(5).parse(factor) * 100) / 100;
    const s = await getSettings();
    const keys = c >= 9 ? ["9", "10"] : [String(c)];
    const before = s.cycleFactors[keys[0]];
    if (before === f) return { ok: true };
    const cycleFactors = { ...s.cycleFactors, ...Object.fromEntries(keys.map((k) => [k, f])) };
    await batch([
      db.update(settings).set({ cycleFactors }).where(eq(settings.id, 1)),
      audit({ entity: "configuracion", entityId: "1", action: "factor", summary: `cambió el factor del ciclo ${c >= 9 ? "9–10" : c}: ×${before.toFixed(2)} → ×${f.toFixed(2)}`, before: { factor: before }, after: { factor: f }, userId: me.id }),
    ]);
    done();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Precio base de un ítem del tarifario (casilla con flechas de S/ 1). No toca los trabajos ya registrados. */
export async function setItemPrice(itemId: string, price: number): Promise<ActionResult> {
  try {
    const me = await assertRole("admin");
    const p = z.number().min(0).max(100_000).parse(price);
    const it = await db.query.serviceItems.findFirst({ where: eq(serviceItems.id, itemId) });
    if (!it) throw new UserError("Ese ítem ya no existe.");
    if (it.basePrice === p) return { ok: true };
    await batch([
      db.update(serviceItems).set({ basePrice: p }).where(eq(serviceItems.id, itemId)),
      audit({ entity: "servicio", entityId: itemId, action: "precio", summary: `cambió el precio base de ${it.code} ${it.name}: S/ ${it.basePrice} → S/ ${p}`, before: { basePrice: it.basePrice }, after: { basePrice: p }, userId: me.id }),
    ]);
    done();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

const itemSchema = z.object({
  categoryId: z.string().uuid("Elige la categoría"),
  name: z.string().trim().min(3, "Escribe el nombre").max(160),
  includes: z.string().trim().max(300).optional(),
  unit: z.string().trim().min(2, "Elige cómo se cobra").max(40),
  basePrice: z.number().min(0).max(100_000),
  hours: z.number().min(0).max(1000).nullable(),
  pricingMode: z.enum(["fijo", "ciclo"]),
});

/** Nuevo ítem del tarifario con código automático (PL-16). Solo admin. */
export async function createServiceItem(input: z.input<typeof itemSchema>): Promise<ActionResult<{ code: string }>> {
  try {
    const me = await assertRole("admin");
    const parsed = itemSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const v = parsed.data;
    const cat = await db.query.serviceCategories.findFirst({ where: eq(serviceCategories.id, v.categoryId) });
    if (!cat) throw new UserError("Esa categoría ya no existe.");
    if (cat.isCustom) throw new UserError("Personalizado tiene un solo ítem.");
    const existing = await db.select({ code: serviceItems.code, sortOrder: serviceItems.sortOrder }).from(serviceItems).where(eq(serviceItems.categoryId, cat.id)).orderBy(asc(serviceItems.sortOrder));
    const code = nextItemCode(cat.code, existing.map((e) => e.code));
    const id = crypto.randomUUID();
    await batch([
      db.insert(serviceItems).values({ id, categoryId: cat.id, code, name: v.name, includes: v.includes || null, unit: v.unit, basePrice: v.basePrice, hours: v.hours, pricingMode: v.pricingMode, starred: true, sortOrder: (existing.at(-1)?.sortOrder ?? 0) + 1 }),
      audit({ entity: "servicio", entityId: id, action: "crear", summary: `agregó al tarifario ${code} ${v.name} a S/ ${v.basePrice}`, after: v, userId: me.id }),
    ]);
    done();
    return { ok: true, data: { code } };
  } catch (e) {
    return fail(e);
  }
}

function nextItemCode(prefix: string, codes: string[]) {
  const max = codes.reduce((m, c) => Math.max(m, Number(c.split("-")[1]) || 0), 0);
  return `${prefix}-${String(max + 1).padStart(2, "0")}`;
}

/* ---------- Rediseño de Servicios (Mark, 28/11): editar, quitar y categorías ---------- */

const patchSchema = itemSchema.omit({ categoryId: true }).partial();

/** Editar un ítem del tarifario (nombre, qué incluye, cómo se cobra, horas, ciclo o precio). Solo admin. No toca trabajos ya registrados. */
export async function updateServiceItem(itemId: string, input: z.input<typeof patchSchema>): Promise<ActionResult> {
  try {
    const me = await assertRole("admin");
    const v = patchSchema.parse(input);
    const it = await db.query.serviceItems.findFirst({ where: eq(serviceItems.id, itemId) });
    if (!it) throw new UserError("Ese ítem ya no existe.");
    const set = { ...v, includes: v.includes === undefined ? undefined : v.includes || null };
    const before = Object.fromEntries(Object.keys(v).map((k) => [k, it[k as keyof typeof it]]));
    const changed = Object.keys(v).filter((k) => String(before[k] ?? "") !== String((v as Record<string, unknown>)[k] ?? ""));
    if (!changed.length) return { ok: true };
    await batch([
      db.update(serviceItems).set(set).where(eq(serviceItems.id, itemId)),
      audit({ entity: "servicio", entityId: itemId, action: v.basePrice !== undefined && v.basePrice !== it.basePrice ? "precio" : "editar", summary: `editó ${it.code} ${it.name} (${changed.join(", ")})`, before, after: v, userId: me.id }),
    ]);
    done();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

const pauseSchema = z.object({
  ids: z.array(z.string().uuid()).min(1).max(200),
  reason: z.string().trim().max(200).optional(),
  until: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

/** Detener servicios por un tiempo (Mark, 28/11): siguen en el tarifario pero no salen al registrar pedidos. Motivo y fecha opcionales. */
export async function pauseServiceItems(input: z.input<typeof pauseSchema>): Promise<ActionResult> {
  try {
    const me = await assertRole("admin");
    const v = pauseSchema.parse(input);
    const its = await db.select().from(serviceItems).where(inArray(serviceItems.id, v.ids));
    if (!its.length) throw new UserError("Esos servicios ya no existen.");
    const now = new Date();
    await batch([
      db.update(serviceItems).set({ pausedAt: now, pauseReason: v.reason || null, pausedUntil: v.until ?? null }).where(inArray(serviceItems.id, its.map((i) => i.id))),
      ...its.map((i) =>
        audit({ entity: "servicio", entityId: i.id, action: "editar", summary: `detuvo ${i.code} ${i.name}${v.reason ? ` · «${v.reason}»` : ""}${v.until ? ` · hasta ${v.until}` : ""}`, after: { paused: true, reason: v.reason, until: v.until }, userId: me.id }),
      ),
    ] as unknown as Parameters<typeof batch>[0]);
    done();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function resumeServiceItems(ids: string[]): Promise<ActionResult> {
  try {
    const me = await assertRole("admin");
    const list = z.array(z.string().uuid()).min(1).max(200).parse(ids);
    const its = await db.select().from(serviceItems).where(inArray(serviceItems.id, list));
    const paused = its.filter((i) => i.pausedAt);
    if (!paused.length) return { ok: true };
    await batch([
      db.update(serviceItems).set({ pausedAt: null, pauseReason: null, pausedUntil: null }).where(inArray(serviceItems.id, paused.map((i) => i.id))),
      ...paused.map((i) => audit({ entity: "servicio", entityId: i.id, action: "editar", summary: `reanudó ${i.code} ${i.name}`, after: { paused: false }, userId: me.id })),
    ] as unknown as Parameters<typeof batch>[0]);
    done();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Quitar del tarifario: no se borra, queda inactivo (los trabajos que ya lo usan no cambian). */
export async function deactivateServiceItem(itemId: string): Promise<ActionResult> {
  try {
    const me = await assertRole("admin");
    const it = await db.query.serviceItems.findFirst({ where: eq(serviceItems.id, assertId(itemId, "ítem")) });
    if (!it) throw new UserError("Ese ítem ya no existe.");
    const cat = await db.query.serviceCategories.findFirst({ where: eq(serviceCategories.id, it.categoryId) });
    if (cat?.isCustom) throw new UserError("Personalizado no se puede quitar.");
    await batch([
      db.update(serviceItems).set({ active: false }).where(eq(serviceItems.id, itemId)),
      audit({ entity: "servicio", entityId: itemId, action: "eliminar", summary: `quitó del tarifario ${it.code} ${it.name}`, before: { active: true }, after: { active: false }, userId: me.id }),
    ]);
    done();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

const catSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2,4}$/, "El código va con 2 a 4 letras, como PL o BIM"),
  name: z.string().trim().min(3, "Escribe el nombre").max(60),
});

/** Nueva categoría del tarifario. El prefijo del código de trabajo son sus dos primeras letras. */
export async function createCategory(input: z.input<typeof catSchema>): Promise<ActionResult> {
  try {
    const me = await assertRole("admin");
    const parsed = catSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const v = parsed.data;
    const all = await db.select().from(serviceCategories);
    if (all.some((c) => c.code === v.code)) throw new UserError(`Ya existe la categoría ${v.code}.`);
    const id = crypto.randomUUID();
    const order = all.filter((c) => !c.isCustom).reduce((m, c) => Math.max(m, c.sortOrder), 0) + 1;
    await batch([
      db.insert(serviceCategories).values({ id, code: v.code, prefix: v.code.slice(0, 2), name: v.name, sortOrder: order }),
      audit({ entity: "servicio", entityId: id, action: "crear", summary: `creó la categoría ${v.code} ${v.name}`, after: v, userId: me.id }),
    ]);
    done();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function renameCategory(id: string, name: string): Promise<ActionResult> {
  try {
    const me = await assertRole("admin");
    const n = z.string().trim().min(3, "Escribe el nombre").max(60).parse(name);
    const c = await db.query.serviceCategories.findFirst({ where: eq(serviceCategories.id, id) });
    if (!c) throw new UserError("Esa categoría ya no existe.");
    if (c.name === n) return { ok: true };
    await batch([
      db.update(serviceCategories).set({ name: n }).where(eq(serviceCategories.id, id)),
      audit({ entity: "servicio", entityId: id, action: "editar", summary: `renombró la categoría ${c.code}: ${c.name} → ${n}`, before: { name: c.name }, after: { name: n }, userId: me.id }),
    ]);
    done();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Borra una categoría sin ítems activos. Los trabajos conservan sus datos congelados. */
export async function deleteCategory(id: string): Promise<ActionResult> {
  try {
    const me = await assertRole("admin");
    const c = await db.query.serviceCategories.findFirst({ where: eq(serviceCategories.id, assertId(id, "categoría")) });
    if (!c) throw new UserError("Esa categoría ya no existe.");
    if (c.isCustom) throw new UserError("Personalizado no se puede borrar.");
    const used = await db.select({ id: serviceItems.id }).from(serviceItems).where(and(eq(serviceItems.categoryId, id), eq(serviceItems.active, true))).limit(1);
    if (used.length) throw new UserError("Primero quita los ítems de esta categoría del tarifario. Todavía tiene servicios activos.");
    await batch([
      db.delete(serviceItems).where(and(eq(serviceItems.categoryId, id), eq(serviceItems.active, false))),
      db.delete(serviceCategories).where(eq(serviceCategories.id, id)),
      audit({ entity: "servicio", entityId: id, action: "eliminar", summary: `borró la categoría vacía ${c.code} ${c.name}`, before: { code: c.code, name: c.name }, userId: me.id }),
    ]);
    done();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
