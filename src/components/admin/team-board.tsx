"use client";

import { useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Segmented } from "@/components/ui/segmented";
import "../jobs/payment-skin.css";
import "./team-skin.css";

export function TeamBoard({ activity, access }: { activity: ReactNode; access: ReactNode }) {
  const params = useSearchParams();
  const router = useRouter();
  const view = params.get("vista") === "accesos" ? "accesos" : "actividad";
  const [selection, setSelection] = useState({ source: view, value: view });
  if (selection.source !== view) setSelection({ source: view, value: view });
  return <div className="flex min-w-0 flex-col gap-5">
    <Segmented label="Vista de Equipo" value={selection.value} onChange={(next) => {
      setSelection({ source: view, value: next });
      router.replace(next === "accesos" ? "/equipo?vista=accesos" : "/equipo", { scroll: false });
    }} options={[{ value: "actividad", label: "Actividad" }, { value: "accesos", label: "Accesos" }]} className="w-fit" />
    {selection.value === "accesos" ? access : activity}
  </div>;
}
