import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth-guard";
import { CONFIG_SECTIONS, configurationDestination } from "@/lib/data-sections";

export default async function LegacyConfigSection({ params, searchParams }: PageProps<"/configuracion/[section]">) {
  await requireUser("admin");
  const { section } = await params;
  if (!CONFIG_SECTIONS.some((value) => value === section)) notFound();
  redirect(configurationDestination(await searchParams, section));
}
