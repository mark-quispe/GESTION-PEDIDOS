"use client";

import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { DialogContent, DialogRoot } from "@/components/ui/dialog";

export function DataSettingsDialog({ tab, children }: { tab: "estudio" | "respaldo"; children: ReactNode }) {
  const router = useRouter();
  const studio = tab === "estudio";
  // La ventana se desmonta al cambiar la URL. Hasta entonces mantiene el foco dentro.
  useEffect(() => {
    return () => {
      requestAnimationFrame(() => {
        if (document.activeElement === document.body) {
          document.getElementById(studio ? "studio-settings" : "backup-settings")?.focus({ preventScroll: true });
        }
      });
    };
  }, [studio]);
  return (
    <DialogRoot open onOpenChange={(open) => {
      if (open) return;
      router.replace("/datos", { scroll: false });
    }}>
      <DialogContent
        className={"design-page dt-modal dt-settings-modal " + (studio ? "dt-studio" : "")}
        title={studio ? "Ajustes del estudio" : "Configurar respaldos"}
      >
        {children}
      </DialogContent>
    </DialogRoot>
  );
}
