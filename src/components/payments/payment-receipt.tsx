"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Expand, FileText, ImagePlus, LoaderCircle, ReceiptText, X, ZoomIn, ZoomOut } from "lucide-react";
import { toast } from "sonner";
import { DialogContent, DialogRoot, DialogTrigger } from "@/components/ui/dialog";
import { METHOD_LABEL } from "@/lib/domain";
import { formatMoney } from "@/lib/utils";
import { useJobDialogs } from "@/components/jobs/job-dialogs";
import { receiptAccept, receiptError } from "@/lib/payment-receipt";
import type { PaymentRow } from "@/lib/queries/payments";
import { uploadReceipt, type ReceiptUpload } from "./upload-receipt";

export function ReceiptViewer({ payment, compact = false }: { payment: PaymentRow; compact?: boolean }) {
  return (
    <DialogRoot>
      {compact ? (
        <DialogTrigger className="pay-proof-open" title="Ver comprobante"
          aria-label={`Ver comprobante · ${payment.client} · ${payment.code} · ${formatMoney(payment.amount)}`}>
          <ReceiptText size={17} strokeWidth={1.8} />
        </DialogTrigger>
      ) : (
        <DialogTrigger className="pay-receipt pay-attach">
          <ReceiptText size={18} /> Ver comprobante <Expand className="ml-auto" size={16} />
        </DialogTrigger>
      )}
      <DialogContent
        className="pay-viewer"
        title={payment.kind === "devolucion" ? "Comprobante de devolución" : "Comprobante de pago"}
        description={`${METHOD_LABEL[payment.method]} · ${formatMoney(payment.amount)} · ${payment.code}`}
      >
        <ReceiptPreview paymentId={payment.id} />
      </DialogContent>
    </DialogRoot>
  );
}

export function PaymentReceipt({ payment }: { payment: PaymentRow }) {
  const { driveReady } = useJobDialogs();
  const [saved, setSaved] = useState("");
  const link = payment.receiptLink || saved;
  if (link && driveReady !== null) return <ReceiptViewer payment={payment} />;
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

const previewErrors: Record<number, string> = {
  403: "Necesitas una sesión de administrador para ver este comprobante.",
  404: "El comprobante ya no está disponible en la carpeta del trabajo.",
  409: "Revisa la conexión con Google Drive en Datos.",
  415: "El archivo debe ser una imagen o un PDF de hasta 10 MB.",
};

function ReceiptPreview({ paymentId }: { paymentId: string }) {
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<{ url: string; pdf: boolean }>();
  const [zoomWidth, setZoomWidth] = useState<number>();
  const zoom = !!zoomWidth;
  const viewport = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    let url: string | undefined;
    async function load() {
      const response = await fetch(`/api/pagos/${paymentId}/comprobante`, {
        signal: controller.signal, cache: "no-store",
      });
      if (!response.ok) {
        setError(previewErrors[response.status] ?? "No se pudo leer el comprobante en Drive.");
        return;
      }
      const file = await response.blob();
      if (controller.signal.aborted) return;
      const message = receiptError(file.type, file.size);
      if (message) return setError(message);
      url = URL.createObjectURL(file);
      setPreview({ url, pdf: file.type === "application/pdf" });
    }
    const initial = window.setTimeout(() => {
      load().catch(() => {
        if (!controller.signal.aborted) setError("No se pudo cargar el comprobante. Revisa tu conexión.");
      }).finally(() => window.clearTimeout(timeout));
    }, 0);
    const timeout = window.setTimeout(() => {
      controller.abort();
      setError("Drive tardó demasiado en responder.");
    }, 30000);
    return () => {
      window.clearTimeout(initial);
      window.clearTimeout(timeout);
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [paymentId, attempt]);

  if (error) return (
    <div className="pay-preview-status" role="alert">
      <p>{error}</p>
      <button type="button" className="pay-control" onClick={() => {
        setError(""); setPreview(undefined); setZoomWidth(undefined); setAttempt(n => n + 1);
      }}>Reintentar</button>
    </div>
  );
  if (!preview) return (
    <div className="pay-preview-status" role="status">
      <LoaderCircle className="motion-safe:animate-spin" size={24} /> Cargando comprobante…
    </div>
  );
  if (preview.pdf) return (
    <>
      <iframe className="pay-preview-pdf" title="Comprobante en PDF" src={preview.url} />
      <a className="block py-3 text-center text-sm text-info" href={preview.url} download="comprobante.pdf">Descargar PDF</a>
    </>
  );

  function toggleZoom() {
    viewport.current?.scrollTo(0, 0);
    const image = viewport.current?.querySelector("img");
    setZoomWidth(!zoom && image ? image.clientWidth * 2 : undefined);
  }

  return (
    <div className="pay-preview">
      <div className="pay-preview-scroll scroll-thin" ref={viewport}>
        <button className="pay-preview-image" style={{ width: zoomWidth }} type="button" onClick={toggleZoom} aria-pressed={zoom}
          aria-label={zoom ? "Ajustar captura" : "Ampliar captura"}>
          {/* eslint-disable-next-line @next/next/no-img-element -- Archivo privado, URL temporal del navegador. */}
          <img src={preview.url} alt="Captura del comprobante" onError={() => setError("No se pudo mostrar esta imagen.")} />
        </button>
      </div>
      <button type="button" onClick={toggleZoom} className="pay-preview-zoom">
        {zoom ? <ZoomOut size={17} /> : <ZoomIn size={17} />} {zoom ? "Ajustar" : "Ampliar"}
      </button>
    </div>
  );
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
