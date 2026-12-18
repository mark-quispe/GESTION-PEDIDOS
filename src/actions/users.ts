"use server";

import { revalidatePath } from "next/cache";
import { and, eq, isNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db, batch } from "@/db";
import { externos, users, type Role } from "@/db/schema";
import type { ActionResult } from "@/actions/result";
import { assertRealAdmin, assertRole } from "@/lib/auth-guard";
import { assertId, fail, invalid, UserError } from "@/lib/action-utils";
import { audit } from "@/lib/audit";
import { formatPhone, normalizePhone, rolesLabel } from "@/lib/domain";
import { shareRoot, tryDrive, unshareRoot } from "@/lib/drive";

const done = () => revalidatePath("/", "layout");

const rolesSchema = z.array(z.enum(["admin", "empleado", "produccion"])).min(1, "Elige al menos un rol");

/** Admin ya incluye todo: se guarda solo "admin". */
function normalize(roles: Role[]): Role[] {
  return roles.includes("admin") ? ["admin"] : [...new Set(roles)];
}

async function otherActiveAdmins(exceptId: string) {
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(users)
    .where(and(eq(users.active, true), ne(users.id, exceptId), sql`'admin' = any(${users.roles})`));
  return n;
}

const grantSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Escribe un correo válido"),
  name: z.string().trim().max(120).optional(),
  phone: z.string().trim().max(20).optional(),
  roles: rolesSchema,
});

/** RF-04: dar acceso a un Gmail con uno o varios roles. */
export async function grantAccess(input: z.input<typeof grantSchema>): Promise<ActionResult> {
  try {
    const me = await assertRealAdmin();
    const parsed = grantSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const v = parsed.data;
    const roles = normalize(v.roles);
    const existing = await db.query.users.findFirst({ where: eq(users.email, v.email) });
    const name = v.name || existing?.name || v.email.split("@")[0].replace(/[._]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
    if (existing) {
      if (existing.active) throw new UserError("Ese correo ya tiene acceso.");
      // Si estaba en Eliminados, volver a darle acceso también la restaura.
      await batch([
        db.update(users).set({ active: true, roles, name, phone: v.phone || existing.phone, deletedAt: null, deletedById: null }).where(eq(users.id, existing.id)),
        audit({ entity: "usuario", entityId: existing.id, action: "acceso", summary: `devolvió el acceso a ${v.email} como ${rolesLabel(roles)}${existing.deletedAt ? " (estaba en Eliminados)" : ""}`, userId: me.id }),
      ]);
    } else {
      const id = crypto.randomUUID();
      await batch([
        db.insert(users).values({ id, email: v.email, name, phone: v.phone || null, roles }),
        audit({ entity: "usuario", entityId: id, action: "acceso", summary: `dio acceso a ${v.email} como ${rolesLabel(roles)}`, userId: me.id }),
      ]);
    }
    await tryDrive(() => shareRoot(v.email));
    done();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** RF-04: cambiar roles. Nunca deja la app sin administrador. */
export async function setRoles(userId: string, rolesIn: Role[]): Promise<ActionResult> {
  try {
    const me = await assertRealAdmin();
    const roles = normalize(z.array(z.enum(["admin", "empleado", "produccion"])).parse(rolesIn));
    const u = await db.query.users.findFirst({ where: eq(users.id, userId) });
    if (!u) throw new UserError("Ese usuario ya no existe.");
    if (u.active && u.roles.includes("admin") && !roles.includes("admin") && (await otherActiveAdmins(u.id)) === 0) throw new UserError("Es el último administrador: no se le puede quitar el rol.");
    await batch([
      db.update(users).set({ roles, active: roles.length > 0 }).where(eq(users.id, userId)),
      audit({ entity: "usuario", entityId: userId, action: "roles", summary: `cambió los roles de ${u.name}: ${rolesLabel(u.roles)} → ${rolesLabel(roles)}`, before: { roles: u.roles }, after: { roles }, userId: me.id }),
    ]);
    await tryDrive(() => roles.length ? shareRoot(u.email) : unshareRoot(u.email));
    done();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

const editUserSchema = z.object({
  name: z.string().trim().min(2, "Escribe el nombre").max(120),
  email: z.string().trim().toLowerCase().email("Escribe un correo válido"),
  phone: z
    .string()
    .trim()
    .max(20)
    .transform((s) => normalizePhone(s))
    // Perú: 9 dígitos que empiezan con 9 (el +51 se quita al normalizar).
    .refine((s) => s === "" || /^9\d{8}$/.test(s), "El celular debe tener 9 dígitos y empezar con 9"),
});

/** RF-04: editar nombre, Gmail y celular de una persona del estudio. Solo admin. */
export async function updateUser(userId: string, input: z.input<typeof editUserSchema>): Promise<ActionResult> {
  try {
    const me = await assertRealAdmin();
    const parsed = editUserSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const v = parsed.data;
    const u = await db.query.users.findFirst({ where: eq(users.id, assertId(userId, "usuario")) });
    if (!u) throw new UserError("Ese usuario ya no existe.");
    const emailChanged = v.email !== u.email;
    if (emailChanged) {
      const taken = await db.query.users.findFirst({ where: and(eq(users.email, v.email), ne(users.id, u.id)) });
      if (taken) throw new UserError("Ese correo ya es de otra persona de la lista.");
    }
    const phone = v.phone || null;
    if (!emailChanged && v.name === u.name && phone === u.phone) return { ok: true };
    const changes = [
      v.name !== u.name && `nombre ${u.name} → ${v.name}`,
      emailChanged && `correo ${u.email} → ${v.email}`,
      phone !== u.phone && (phone ? `celular ${formatPhone(phone)}` : "quitó el celular"),
    ].filter(Boolean);
    await batch([
      db.update(users).set({ name: v.name, email: v.email, phone }).where(eq(users.id, u.id)),
      audit({ entity: "usuario", entityId: u.id, action: "editar", summary: `editó a ${v.name}: ${changes.join(", ")}`, before: { name: u.name, email: u.email, phone: u.phone }, after: { name: v.name, email: v.email, phone }, userId: me.id }),
    ]);
    // RF-22: la carpeta del negocio se comparte con el Gmail con el que entra.
    if (emailChanged && u.active) {
      await tryDrive(() => unshareRoot(u.email));
      await tryDrive(() => shareRoot(v.email));
    }
    done();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** RF-04: quitar el acceso (botón que se mantiene 2 s). No borra nada. */
export async function revokeAccess(userId: string): Promise<ActionResult> {
  try {
    const me = await assertRealAdmin();
    const u = await db.query.users.findFirst({ where: eq(users.id, assertId(userId, "usuario")) });
    if (!u || !u.active) throw new UserError("Ese usuario ya no tiene acceso.");
    if (u.roles.includes("admin") && (await otherActiveAdmins(u.id)) === 0) throw new UserError("Es el último administrador: no se le puede quitar el acceso.");
    await batch([
      db.update(users).set({ active: false }).where(eq(users.id, userId)),
      audit({ entity: "usuario", entityId: userId, action: "acceso", summary: `quitó el acceso a ${u.email}`, userId: me.id }),
    ]);
    await tryDrive(() => unshareRoot(u.email));
    done();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** RF-04 (18/12): borrar a una persona que ya no tiene acceso. No se borra de verdad (RF-29):
 *  pasa a Eliminados y lo que registró sigue a su nombre. Primero hay que quitarle el acceso. */
export async function deleteUser(userId: string): Promise<ActionResult> {
  try {
    const me = await assertRealAdmin();
    const id = assertId(userId, "usuario");
    if (id === me.id) throw new UserError("No puedes borrarte a ti mismo.");
    const u = await db.query.users.findFirst({ where: and(eq(users.id, id), isNull(users.deletedAt)) });
    if (!u) throw new UserError("Esa persona ya no está en la lista.");
    if (u.active) throw new UserError("Primero quítale el acceso.");
    if (u.roles.includes("admin") && (await otherActiveAdmins(u.id)) === 0) throw new UserError("Es el último administrador: no se puede borrar.");
    await batch([
      db.update(users).set({ deletedAt: new Date(), deletedById: me.id }).where(eq(users.id, id)),
      audit({ entity: "usuario", entityId: id, action: "eliminar", summary: `borró a ${u.name} (${u.email}) de la lista de accesos`, userId: me.id }),
    ]);
    done();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

const externoSchema = z.object({
  name: z.string().trim().min(2, "Escribe el nombre").max(120),
  phone: z.string().trim().max(20).optional(),
  note: z.string().trim().max(500).optional(),
  skills: z.array(z.string().max(12)).max(40).default([]),
});

/** RF-18: externo sin acceso a la app. Lo puede crear cualquier rol (tabla 2.1). */
export async function createExterno(input: z.input<typeof externoSchema>): Promise<ActionResult> {
  try {
    const me = await assertRole();
    const parsed = externoSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const id = crypto.randomUUID();
    await batch([
      db.insert(externos).values({ id, name: parsed.data.name, phone: parsed.data.phone || null, note: parsed.data.note || null, skills: parsed.data.skills, createdById: me.id }),
      audit({ entity: "externo", entityId: id, action: "crear", summary: `agregó al externo ${parsed.data.name}`, userId: me.id }),
    ]);
    done();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** RF-18: editar un externo (nombre, celular, nota y qué hace). Solo admin. */
export async function updateExterno(id: string, input: z.input<typeof externoSchema>): Promise<ActionResult> {
  try {
    const me = await assertRealAdmin();
    const parsed = externoSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const e = await db.query.externos.findFirst({ where: eq(externos.id, id) });
    if (!e) throw new UserError("Ese externo ya no existe.");
    const v = parsed.data;
    await batch([
      db.update(externos).set({ name: v.name, phone: v.phone || null, note: v.note || null, skills: v.skills }).where(eq(externos.id, id)),
      audit({ entity: "externo", entityId: id, action: "editar", summary: `editó al externo ${v.name}`, before: { name: e.name, phone: e.phone, skills: e.skills }, after: { name: v.name, phone: v.phone, skills: v.skills }, userId: me.id }),
    ]);
    done();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** RF-18: activo = aparece al encargar trabajos. Sus trabajos pasados se quedan con su nombre. */
export async function setExternoActive(id: string, active: boolean): Promise<ActionResult> {
  try {
    const me = await assertRealAdmin();
    if (typeof active !== "boolean") throw new UserError("Dato no válido.");
    const e = await db.query.externos.findFirst({ where: eq(externos.id, assertId(id, "externo")) });
    if (!e) throw new UserError("Ese externo ya no existe.");
    await batch([
      db.update(externos).set({ active }).where(eq(externos.id, id)),
      audit({ entity: "externo", entityId: id, action: active ? "activar" : "desactivar", summary: `${active ? "activó" : "desactivó"} al externo ${e.name}`, userId: me.id }),
    ]);
    done();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
