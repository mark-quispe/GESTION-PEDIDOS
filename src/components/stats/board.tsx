"use client";

import { useRef, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Download } from "lucide-react";
import { Segmented } from "@/components/ui/segmented";
import { DesignPage } from "@/components/admin/design-page";
import { useEntryStagger } from "@/lib/use-entry-stagger";
import { useHoverPriority } from "@/lib/use-hover-priority";
import "./stats.css";

export function StatsBoard({
  period,
  labels,
  range,
  children,
  demo,
}: {
  period: string;
  labels: Record<string, string>;
  range: string;
  children: ReactNode;
  demo: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const [pending, start] = useTransition();
  useHoverPriority(root, ".design-card, .stats-kpi");
  useHoverPriority(root, ".stats-row, tbody tr");
  useEntryStagger(root, ".design-card, .stats-kpi, .stats-row, tbody tr", ".design-card");
  return (
    <div className="stats-board" ref={root} aria-busy={pending}>
      <DesignPage
        title="Estadísticas"
        description={range}
        actions={
          <>
            <Segmented
              label="Periodo"
              value={period}
              options={Object.entries(labels).map(([value, label]) => ({ value, label }))}
              onChange={(v) => start(() => router.push("/estadisticas?p=" + v, { scroll: false }))}
            />
            {!demo && (
              <a className="stats-export" href={"/api/estadisticas?p=" + period}>
                <Download size={16} />
                Descargar Excel
              </a>
            )}
          </>
        }
      >
        {children}
      </DesignPage>
    </div>
  );
}
