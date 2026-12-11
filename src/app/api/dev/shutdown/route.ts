import { closeLocalDb } from "@/db";

/** Solo desarrollo: cierra PGlite bien y apaga el servidor, para reiniciar sin dañar .pglite. */
export async function POST() {
  if (process.env.NODE_ENV === "production") return new Response("No disponible", { status: 404 });
  await closeLocalDb();
  setTimeout(() => process.exit(0), 200);
  return Response.json({ ok: true });
}
