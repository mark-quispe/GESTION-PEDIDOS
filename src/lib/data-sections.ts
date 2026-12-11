export const DATA_SECTIONS = [
  { value: "resumen", label: "Resumen" },
  { value: "drive", label: "Google Drive" },
  { value: "estudio", label: "Estudio" },
  { value: "respaldo", label: "Respaldos" },
  { value: "avisos", label: "Avisos" },
] as const;
export type DataSection = (typeof DATA_SECTIONS)[number]["value"];
export const CONFIG_SECTIONS = ["drive", "estudio", "respaldo", "avisos"] as const;

export function configurationDestination(search: Record<string, string | string[] | undefined>, section?: string) {
  const requested = section ?? search.tab;
  const tab = CONFIG_SECTIONS.find((value) => value === requested) ?? "drive";
  const query = new URLSearchParams({ tab });
  if (typeof search.drive === "string") query.set("drive", search.drive);
  return `/datos?${query}`;
}
