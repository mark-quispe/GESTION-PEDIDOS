import "server-only";
import { z } from "zod";
import { AuthError } from "@/lib/auth-guard";
import type { ActionResult } from "@/actions/result";

/** Error con un mensaje pensado para el usuario. */
export class UserError extends Error {}

export function fail(e: unknown): { ok: false; error: string } {
  if (e instanceof AuthError || e instanceof UserError || (e instanceof Error && e.name === "DriveError")) return { ok: false, error: e.message };
  console.error(e);
  return { ok: false, error: "Ha ocurrido un error. Inténtalo de nuevo." };
}

/** RNF-17: los ids que llegan del navegador se validan antes de consultar. */
export function assertId(id: unknown, what = "registro"): string {
  const r = z.uuid().safeParse(id);
  if (!r.success) throw new UserError(`Ese ${what} no es válido.`);
  return r.data;
}

export function invalid(error: z.ZodError): ActionResult<never> {
  return {
    ok: false,
    error: error.issues[0]?.message ?? "Revisa los campos",
    fieldErrors: z.flattenError(error).fieldErrors as Record<string, string[] | undefined>,
  };
}
