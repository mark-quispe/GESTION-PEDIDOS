"use client";

import { useEffect, useRef, useState } from "react";
import { ImagePlus, ImageUp, Upload, X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Recuadro «Pega o arrastra» para la captura del comprobante (RF-43).
 * Acepta pegar con Ctrl+V mientras la ventana está abierta, arrastrar o elegir.
 */
export function DropZone({
  file,
  onFile,
  title = "Pega o arrastra la imagen del Yape",
  disabledHint,
  accept = "image/*,application/pdf",
  className,
}: {
  file: File | null;
  onFile: (f: File | null) => void;
  title?: string;
  where?: string;
  disabledHint?: string | null;
  accept?: string;
  className?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const disabled = !!disabledHint;

  useEffect(() => {
    if (disabled) return;
    const onPaste = (e: ClipboardEvent) => {
      const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith("image/") || x.type === "application/pdf");
      if (f) onFile(f);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [disabled, onFile]);

  if (file)
    return (
      <div className={cn("flex items-center gap-4 rounded-xl border border-warning-line bg-warning/5 px-5 py-4", className)}>
        <span className="grid size-12 shrink-0 place-items-center rounded-lg bg-warning/15 text-warning">
          <ImageUp className="size-6" strokeWidth={1.6} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-medium">{file.name}</span>
          <span className="block text-[13px] text-muted">{(file.size / 1024 / 1024).toFixed(1)} MB · lista para subir</span>
        </span>
        <button type="button" onClick={() => onFile(null)} className="press inline-flex h-10 items-center gap-2 rounded-lg border bg-bg/60 px-3.5 text-[14px] text-muted hover-fine:hover:text-fg">
          <X className="size-4" /> Quitar
        </button>
      </div>
    );

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => input.current?.click()}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const f = e.dataTransfer.files[0];
        if (f) onFile(f);
      }}
      className={cn(
        "file-drop-zone flex w-full items-center gap-5 rounded-xl border-2 border-dashed px-5 py-4 text-left transition-colors duration-150 disabled:cursor-default",
        over ? "border-warning bg-warning/10" : "border-warning/70 bg-warning/5",
        !disabled && "hover-fine:hover:border-warning hover-fine:hover:bg-warning/10",
        className,
      )}
    >
      <span className="grid size-14 shrink-0 place-items-center border-r border-warning/30 pr-5 text-warning">
        <ImagePlus className="size-8" strokeWidth={1.5} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[16px] font-medium">{title}</span>
        <span className="mt-0.5 block text-[13px] text-muted">PNG, JPG o PDF · Máx. 10 MB</span>
        {disabledHint && <span className="mt-1 block text-[12.5px] text-warning">{disabledHint}</span>}
      </span>
      <span className={cn("inline-flex h-11 shrink-0 items-center gap-2 rounded-lg border bg-bg/60 px-4 text-[14px] font-medium max-sm:hidden", disabled && "opacity-50")}>
        <Upload className="size-4" /> Seleccionar archivo
      </span>
      <input ref={input} type="file" accept={accept} hidden onChange={(e) => onFile(e.target.files?.[0] ?? null)} />
    </button>
  );
}
