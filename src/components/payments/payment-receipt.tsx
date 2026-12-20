"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { FileText, ImagePlus, ReceiptText, X } from "lucide-react";
import { toast } from "sonner";
import { useJobDialogs } from "@/components/jobs/job-dialogs";
import { receiptAccept, receiptError } from "@/lib/payment-receipt";
import type { PaymentRow } from "@/lib/queries/payments";
import { uploadReceipt, type ReceiptUpload } from "./upload-receipt";

export function PaymentReceipt({ payment }: { payment: PaymentRow }) {
  const { driveReady } = useJobDialogs();
  const [saved, setSaved] = useState("");
  const link = payment.receiptLink || saved;
  if (link) return (
    <a className="pay-receipt pay-attach" href={link} target="_blank" rel="noreferrer">
      <ReceiptText size={18} /> Abrir comprobante en Drive ↗
    </a>
  );
  if (payment.voidedAt || driveReady === null) return (
    <div className="pay-receipt"><ReceiptText size={18} /> Sin comprobante</div>
  );
  if (!driveReady) return (
    <Link className="pay-receipt pay-attach" href="/datos?tab=drive">
      <ImagePlus size={19} /><span>Adjuntar comprobante<small>Configura Drive en Datos para subirlo →</small></span>
    </Link>
  );
  return <Attach paymentId={payment.id} onSaved={setSaved} />;
}

function Attach({ paymentId, onSaved }: { paymentId: string; onSaved: (link: string) => void }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [uploaded, setUploaded] = useState<ReceiptUpload>();
  const [expanded, setExpanded] = useState(false);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const thumb = useRef<HTMLImageElement>(null);

  function choose(f: File | undefined) {
    if (!f) return;
    const message = receiptError(f.type, f.size);
    setError(message ?? "");
    if (!message) setFile(f);
  }

  useEffect(() => {
    if (file) return;
    function paste(e: ClipboardEvent) {
      const modal = document.querySelector('[role="dialog"][data-state="open"]');
      if (modal && !modal.contains(area.current)) return;
      if (e.target instanceof Element && e.target.closest("input,textarea,[contenteditable]")) return;
      const f = e.clipboardData?.files[0];
      if (f) { e.preventDefault(); choose(f); }
    }
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  }, [file]);

  useEffect(() => {
    if (!file || !thumb.current) return;
    const url = URL.createObjectURL(file);
    thumb.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  async function save() {
    if (!file || busy) return;
    setBusy(true);
    setError("");
    try {
      const link = await uploadReceipt(paymentId, file, uploaded, setUploaded);
      onSaved(link);
      toast.success("Comprobante guardado en Drive.");
      router.refresh();
    } catch (e) {
      const message = e instanceof Error ? e.message : "No se pudo guardar el comprobante.";
      if (area.current) setError(message);
      else toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div ref={area} className="grid min-w-0 gap-2">
      {file ? (
        <>
          <div className="pay-receipt pay-file">
            {file.type.startsWith("image/") ? (
              <button type="button" aria-label={expanded ? "Reducir captura" : "Ampliar captura"} aria-expanded={expanded}
                className={expanded ? "basis-full cursor-zoom-out" : "shrink-0 cursor-zoom-in"} onClick={() => setExpanded(!expanded)}>
                {/* eslint-disable-next-line @next/next/no-img-element -- Vista previa local, aún sin URL en Drive. */}
                <img ref={thumb} className={expanded ? "max-h-[44dvh] w-full rounded object-contain" : "size-14 rounded object-contain"} alt="Vista previa del comprobante" />
              </button>
            ) : <FileText size={22} />}
            <span className="min-w-0 flex-1 truncate">{file.name}</span>
            <button type="button" className="grid size-10 place-items-center" disabled={busy} aria-label="Quitar archivo"
              onClick={() => { setFile(null); setExpanded(false); setUploaded(undefined); setError(""); }}>
              <X size={17} />
            </button>
          </div>
          <button type="button" className="pay-control fog-button" disabled={busy} onClick={save}>
            {busy ? "Guardando…" : uploaded ? "Reintentar guardado" : "Guardar comprobante"}
          </button>
        </>
      ) : (
        <>
          <input hidden ref={input} type="file" accept={receiptAccept} aria-label="Archivo del comprobante"
            onChange={e => { choose(e.target.files?.[0]); e.target.value = ""; }} />
          <button type="button" className="pay-receipt pay-attach" data-over={over} onClick={() => input.current?.click()}
            onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
            onDrop={e => { e.preventDefault(); setOver(false); choose(e.dataTransfer.files[0]); }}>
            <ImagePlus size={20} />
            <span>Adjuntar comprobante<small>Pega o elige una imagen o PDF · Máx. 10 MB</small></span>
          </button>
        </>
      )}
      {error && <p className="text-[13px] text-danger" role="alert">{error}</p>}
    </div>
  );
}
