"use client";

import * as D from "@radix-ui/react-dialog";
import { useRouter } from "next/navigation";
import { createContext, useState, type ReactNode } from "react";
import { Cloud, X } from "lucide-react";
import { JobDialogSurface } from "@/components/jobs/job-dialog-surface";

/** Libera temporalmente el foco para el selector externo de carpetas de Google. */
export const DrivePickerContext = createContext<((open: boolean) => void) | null>(null);

export function DataDriveDialog({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [pickerOpen, setPickerOpen] = useState(false);
  return <DrivePickerContext.Provider value={setPickerOpen}>
    <D.Root open modal={!pickerOpen} onOpenChange={(open) => { if (!open && !pickerOpen) router.replace("/datos", { scroll: false }); }}>
      <D.Portal>
        <D.Overlay className="overlay fixed inset-0 z-50 bg-scrim backdrop-blur-[3px]" />
        <JobDialogSurface
          className="data-drive-dialog modal fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-24px)] w-[calc(100vw-24px)] max-w-[880px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border bg-side focus:outline-none [&_*]:leading-[normal]"
          onInteractOutside={(event) => { if (pickerOpen) event.preventDefault(); }}
          onEscapeKeyDown={(event) => { if (pickerOpen) event.preventDefault(); }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            requestAnimationFrame(() => {
              if (!document.querySelector(".data-drive-dialog")) {
                document.querySelector<HTMLButtonElement>('[data-node="drive"]')?.focus({ preventScroll: true });
              }
            });
          }}
        >
          <header className="flex shrink-0 items-center justify-between gap-4 border-b border-line px-6 py-5">
            <div className="flex min-w-0 items-center gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl border bg-hover text-fg-2"><Cloud className="size-5" /></span>
              <div><D.Title className="text-[24px] font-semibold tracking-tight">Almacenamiento</D.Title><D.Description className="mt-1 text-[14px] text-muted">Cuenta y carpeta de Google Drive.</D.Description></div>
            </div>
            <D.Close aria-label="Cerrar ajustes de almacenamiento" className="press grid size-10 shrink-0 place-items-center rounded-lg border text-muted"><X className="size-5" /></D.Close>
          </header>
          <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
        </JobDialogSurface>
      </D.Portal>
    </D.Root>
  </DrivePickerContext.Provider>;
}
