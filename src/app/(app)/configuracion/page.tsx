import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth-guard";
import { configurationDestination } from "@/lib/data-sections";

/** Compatibilidad para enlaces de la antigua pestaña Configuración. */
export default async function ConfigPage({ searchParams }: PageProps<"/configuracion">) {
  await requireUser("admin");
  redirect(configurationDestination(await searchParams));
}
