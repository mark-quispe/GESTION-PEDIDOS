"use client";

import { useRouter } from "next/navigation";
import { Segmented } from "@/components/ui/segmented";
import { DATA_SECTIONS, type DataSection } from "@/lib/data-sections";

export function DataTabs({ value }: { value: DataSection }) {
  const router = useRouter();
  return <nav aria-label="Secciones de Datos" className="data-tabs">
    <Segmented<DataSection> label="Sección de Datos" value={value} onChange={(next) => router.push(next === "resumen" ? "/datos" : `/datos?tab=${next}`, { scroll: false })} options={DATA_SECTIONS.filter((section) => section.value !== "drive").map((section) => ({ ...section, controls: "data-section-panel" }))} />
  </nav>;
}
