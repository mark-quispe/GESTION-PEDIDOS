export const DATA_SECTIONS = [
  { value: "resumen", label: "Resumen" },
  { value: "drive", label: "Google Drive" },
  { value: "estudio", label: "Estudio" },
  { value: "respaldo", label: "Respaldos" },
] as const;
export type DataSection = (typeof DATA_SECTIONS)[number]["value"];
/** Rutas antiguas de Configuración, incluidas las que ahora llevan al resumen. */
export const CONFIG_SECTIONS = ["drive", "estudio", "respaldo", "avisos"] as const;

export function configurationDestination(search: Record<string, string | string[] | undefined>, section?: string) {
  const requested = section ?? search.tab;
  if (requested === "avisos") return "/datos";
  const tab = CONFIG_SECTIONS.find((value) => value === requested) ?? "drive";
  const query = new URLSearchParams({ tab });
  if (typeof search.drive === "string") query.set("drive", search.drive);
  return `/datos?${query}`;
}
