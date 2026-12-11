/**
 * Siembra una base de Neon a mano (nunca corre sola, ni en el build ni en Vercel).
 *
 *   pnpm db:seed:admin -- --confirmar   configuración, tarifario y el primer admin (ADMIN_EMAIL).
 *                                       Si la base ya tiene datos, solo crea o reactiva al admin.
 *   pnpm db:seed:demo  -- --confirmar   lo mismo + el estudio ficticio de la demo (RF-53).
 *                                       Solo en una base vacía: la rama "demo" de Neon.
 *
 * Lee DATABASE_URL de la terminal, de .env o de .env.local (en ese orden).
 * Primero hay que migrar esa misma base: pnpm db:migrate.
 */
import { config } from "dotenv";
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { sql } from "drizzle-orm";
import * as schema from "../src/db/schema";
import { seedIfEmpty } from "../src/db/seed";
import type { DB } from "../src/db";

config({ path: ".env", quiet: true });
config({ path: ".env.local", quiet: true });

const mode = process.argv[2];
if (mode !== "admin" && mode !== "demo") {
  console.error("Uso: tsx scripts/db-seed.mts admin|demo --confirmar");
  process.exit(1);
}

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("Falta DATABASE_URL (la cadena de la rama de Neon que quieres sembrar).");
  process.exit(1);
}
const host = new URL(url).host;

if (!process.argv.includes("--confirmar")) {
  console.error(`Vas a sembrar «${mode}» en ${host}. Revisa que sea la rama correcta y repite con --confirmar.`);
  process.exit(1);
}

const db = drizzle(neon(url), { schema, casing: "snake_case" }) as unknown as DB;

const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.settings);
const empty = !n;

if (mode === "demo") {
  if (!empty) {
    console.error(`${host} ya tiene datos: la demo solo se siembra en una base vacía.`);
    process.exit(1);
  }
  // La demo es pública: ningún correo real entra a su base.
  delete process.env.ADMIN_EMAIL;
  await seedIfEmpty(db, { demo: true });
  const [{ jobs }] = await db.select({ jobs: sql<number>`count(*)::int` }).from(schema.jobs);
  console.log(`Demo lista en ${host}: ${jobs} trabajos de prueba.`);
} else {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  if (!email) {
    console.error("Falta ADMIN_EMAIL (el correo de Google del primer administrador).");
    process.exit(1);
  }
  // En una base vacía crea configuración, tarifario y admin; si ya tiene datos, no toca nada más.
  if (empty) await seedIfEmpty(db, { demo: false });
  await db
    .insert(schema.users)
    .values({ email, name: "Administrador", roles: ["admin"] })
    .onConflictDoUpdate({ target: schema.users.email, set: { roles: ["admin"], active: true } });
  console.log(`${empty ? "Base sembrada y admin" : "Admin"} listo en ${host}: ${email}.`);
}
