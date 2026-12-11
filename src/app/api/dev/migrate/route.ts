import { migrateLocalNow } from "@/db";

/** Solo desarrollo: aplica migraciones a la base local sin reiniciar el servidor. */
export async function POST() {
  if (process.env.NODE_ENV === "production") return new Response("No disponible", { status: 404 });
  const ok = await migrateLocalNow();
  return Response.json({ ok });
}
