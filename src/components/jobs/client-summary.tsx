"use client";
import { JobDialogSurface } from "./job-dialog-surface";

import "./payment-skin.css";
import "./summary-skin.css";

import { useRef, useState } from "react";
import { Check, Copy, Download, FileImage, FileText, MessageCircle, ReceiptText, Settings2, X } from "lucide-react";
import { toast } from "sonner";
import { toBlob } from "html-to-image";
import * as D from "@radix-ui/react-dialog";
import type { Urgency } from "@/db/schema";
import { formatPhone } from "@/lib/domain";
import { cn, formatMoney } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { BrandMark } from "@/components/layout/brand";

export type SummaryData = {
  code: string;
  date: string;
  clientName: string;
  clientPhone?: string | null;
  course: string | null;
  cycle: number | null;
  dueAt: string;
  urgency: Urgency;
  deadlineLabel: string;
  lines: { name: string; quantity: number; unit: string | null; amount: number }[];
  subtotal: number;
  surcharge: number;
  extra: number;
  total: number;
  paid: number;
  studio?: { name: string; whatsapp: string | null; facebook: string | null; instagram: string | null; logoUrl?: string | null };
  isQuote?: boolean;
};

const fDate = (d: string) => new Intl.DateTimeFormat("es-PE", { timeZone: "America/Lima", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(d));
const fDue = (d: string) => new Intl.DateTimeFormat("es-PE", {
  timeZone: "America/Lima", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false,
}).format(new Date(d));
const handle = (v: string | null | undefined) => v ? v.replace(/^https?:\/\/(www\.)?[^/]+\//, "").replace(/\/$/, "") : null;
const unitWord = (unit: string | null, quantity: number) => `${quantity}${unit ? ` × ${unit.replace(/^por\s+/, "")}` : ""}`;

/** Vista previa y exportación del voucher del pedido. No expone datos internos. */
export function ClientSummaryDialog({ data, onClose }: { data: SummaryData | null; onClose: () => void }) {
  const sheet = useRef<HTMLDivElement>(null);
  const [show, setShow] = useState({ detail: true, surcharge: true, advance: true, howToPay: true });
  const [format, setFormat] = useState<"imagen" | "pdf">("imagen");
  const [busy, setBusy] = useState<string | null>(null);
  const draft = !!data && !/\d{2}-\d+$/.test(data.code);

  const render = async () => {
    if (!sheet.current) throw new Error("sin hoja");
    await document.fonts.ready;
    const blob = await toBlob(sheet.current, { pixelRatio: 2, backgroundColor: "#ffffff" });
    if (!blob) throw new Error("no se pudo crear la imagen");
    return blob;
  };
  const fileName = data ? `${data.isQuote ? "Cotizacion" : "Pedido"} ${data.code} - ${data.clientName}` : "Voucher";
  const copy = async () => {
    setBusy("copy");
    try {
      const blob = await render();
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      toast.success("Voucher copiado. Pégalo en el chat.");
      return true;
    } catch {
      toast.error("No se pudo copiar la imagen. Puedes descargarla.");
      return false;
    } finally { setBusy(null); }
  };
  const download = async () => {
    setBusy("download");
    try {
      if (format === "pdf") {
        if (!sheet.current || !printSheet(sheet.current, fileName)) toast.error("Permite abrir la ventana de impresión para guardar el PDF.");
      } else {
        const blob = await render();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${fileName}.png`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
      }
    } catch { toast.error("No se pudo descargar el voucher."); }
    finally { setBusy(null); }
  };
  const whatsapp = async () => {
    if (!data?.clientPhone) return toast.message("El cliente no tiene WhatsApp registrado.");
    const ok = await copy();
    if (ok) window.open(`https://wa.me/51${data.clientPhone}`, "_blank", "noopener");
  };
  const pending = data ? Math.max(0, data.total - data.paid) : 0;
  const half = data ? Math.round(data.total * 50) / 100 : 0;

  return (
    <D.Root open={!!data} onOpenChange={(v) => !v && onClose()}>
      <D.Portal>
        <D.Overlay className="overlay fixed inset-0 z-[60] bg-scrim backdrop-blur-[3px]" />
        <JobDialogSurface className="payment-skin summary-skin modal fixed top-1/2 left-1/2 z-[60] flex max-h-[calc(100dvh-24px)] w-[calc(100vw-24px)] max-w-[1100px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border bg-side focus:outline-none">
          <header className="summary-header flex items-center justify-between gap-4 px-6 py-4">
            <div className="flex min-w-0 items-center gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl border border-info-line bg-info-soft text-info"><ReceiptText className="size-6" /></span>
              <div>
                <D.Title className="text-xl font-semibold tracking-tight">Resumen para el cliente</D.Title>
                <D.Description className="mt-1 text-[13px] text-muted">Prepara el voucher de tu pedido y elige qué compartir.</D.Description>
              </div>
            </div>
            <D.Close aria-label="Cerrar resumen" className="press grid size-10 shrink-0 place-items-center rounded-lg border bg-surface text-muted hover:text-fg"><X className="size-5" /></D.Close>
          </header>

          <div className="summary-layout grid min-h-0 flex-1 md:grid-cols-[minmax(0,1fr)_340px]">
            <div className="summary-preview scroll-thin min-h-0 overflow-y-auto p-5 sm:p-8">
              <div className="summary-preview-caption mb-5 flex items-center justify-between gap-2 text-xs text-muted">
                <span className="flex items-center gap-2"><span className="size-1.5 rounded-full bg-info" />Vista previa</span>
                <span>{draft ? "Pedido por registrar" : "Listo para compartir"}</span>
              </div>
              {data && (
                <div ref={sheet} className="client-voucher" style={{ fontFamily: "var(--font-work-sans), sans-serif" }}>
                  <div className="voucher-topline" />
                  <div className="voucher-body">
                    <div className="voucher-brand">
                      {data.studio?.logoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element -- Marca configurada por el estudio.
                        <img src={data.studio.logoUrl} alt="" className="voucher-logo" />
                      ) : <span className="voucher-logo voucher-brand-mark"><BrandMark size={28} /></span>}
                      <p className="voucher-studio">{data.studio?.name ?? "Estudio"}</p>
                      <p className="voucher-eyebrow">{data.isQuote ? "COTIZACIÓN" : "RESUMEN DE PEDIDO"}</p>
                      <p className="voucher-code">{data.code}</p>
                      {draft && <p className="voucher-small">Código definitivo al guardar</p>}
                    </div>

                    <div className="voucher-divider" />
                    <div className="voucher-meta">
                      <Row label="Emisión" value={fDate(data.date)} />
                      <div className="voucher-client"><span className="voucher-label">CLIENTE</span><p>{data.clientName}</p>
                        {[data.course, data.cycle ? `Ciclo ${data.cycle}` : null].some(Boolean) && <p className="voucher-small">{[data.course, data.cycle ? `Ciclo ${data.cycle}` : null].filter(Boolean).join(" · ")}</p>}
                      </div>
                      <div className="voucher-delivery"><span className="voucher-label">ENTREGA PROGRAMADA</span><p>{fDue(data.dueAt)}</p></div>
                    </div>

                    <div className="voucher-divider" />
                    {show.detail ? (
                      <table className="voucher-items">
                        <thead><tr><th>DETALLE DEL PEDIDO</th><th>IMPORTE</th></tr></thead>
                        <tbody>{data.lines.map((line, i) => <tr key={i}>
                          <td><p className="voucher-item-name">{line.name}</p><p className="voucher-small">{unitWord(line.unit, line.quantity)}</p></td>
                          <td>{formatMoney(line.amount)}</td>
                        </tr>)}</tbody>
                      </table>
                    ) : <p className="voucher-small voucher-item-count">{data.lines.length} {data.lines.length === 1 ? "ítem en el pedido" : "ítems en el pedido"}</p>}

                    <div className="voucher-divider" />
                    <div className="voucher-totals">
                      {show.surcharge && data.surcharge > 0 && <><Row label="Subtotal" value={formatMoney(data.subtotal)} /><Row label={`Recargo · entrega en ${data.deadlineLabel}`} value={formatMoney(data.surcharge)} /></>}
                      {data.extra > 0 && <Row label="Adicional por complejidad" value={formatMoney(data.extra)} />}
                      <div className="voucher-total"><span>TOTAL</span><strong>{formatMoney(data.total)}</strong></div>
                    </div>

                    {show.advance && <div className="voucher-payment">
                      <span className="voucher-label">{data.isQuote ? "CONDICIONES DE PAGO" : draft ? "PAGO PREVISTO" : "ESTADO DE PAGO"}</span>
                      {data.paid > 0 ? <><Row label={draft ? "Adelanto previsto" : "Abonado"} value={formatMoney(data.paid)} /><Row label="Pendiente contra entrega" value={formatMoney(pending)} strong /></> : <><Row label="Adelanto 50 % para empezar" value={formatMoney(half)} /><Row label="Pendiente contra entrega" value={formatMoney(data.total - half)} strong /></>}
                    </div>}

                    <div className="voucher-notes"><p>Incluye 2 rondas de corrección.</p>
                      {show.howToPay && data.studio?.whatsapp && <div className="voucher-pay-instructions"><span className="voucher-label">YAPE / PLIN</span><strong>{formatPhone(data.studio.whatsapp)}</strong></div>}
                    </div>
                    <div className="voucher-divider" />
                    <footer className="voucher-footer"><p>Gracias por confiar en {data.studio?.name ?? "nuestro estudio"}.</p>
                      {data.studio?.whatsapp && <p>WhatsApp {formatPhone(data.studio.whatsapp)}</p>}
                      {(data.studio?.facebook || data.studio?.instagram) && <p>{[handle(data.studio.facebook) && `fb ${handle(data.studio.facebook)}`, handle(data.studio.instagram) && `ig @${handle(data.studio.instagram)}`].filter(Boolean).join(" · ")}</p>}
                    </footer>
                  </div>
                  <div className="voucher-tear" aria-hidden />
                </div>
              )}
            </div>

            <aside className="summary-settings scroll-thin flex min-h-0 flex-col gap-4 overflow-y-auto border-t border-line p-5 md:border-t-0 md:border-l">
              <section className="payment-block p-4">
                <h3 className="mb-3 flex items-center gap-2 text-base font-semibold"><Settings2 className="size-4 text-info" />Personalizar voucher</h3>
                <div className="flex flex-col gap-1.5">
                  {([
                    ["detail", "Detalle de los ítems", "Nombre, cantidad e importe"],
                    ["surcharge", "Recargo por urgencia", "Mostrarlo por separado"],
                    ["advance", "Adelanto y pendiente", "Incluir condiciones de pago"],
                    ["howToPay", "Cómo pagar", "Número de Yape / Plin"],
                  ] as const).map(([key, label, hint]) => <label key={key} className="summary-option flex cursor-pointer items-center gap-3 rounded-lg border border-transparent px-2.5 py-2.5">
                    <input type="checkbox" checked={show[key]} disabled={!!busy} onChange={(event) => setShow((s) => ({ ...s, [key]: event.target.checked }))} className="peer sr-only" />
                    <span className={cn("summary-checkbox grid size-5 shrink-0 place-items-center rounded-md border", show[key] ? "border-info bg-info text-white" : "border-border-strong")} aria-hidden>{show[key] && <Check className="size-3.5" strokeWidth={3} />}</span>
                    <span><span className="block text-[13px] font-medium">{label}</span><span className="mt-0.5 block text-xs text-muted">{hint}</span></span>
                  </label>)}
                </div>
              </section>

              <section className="payment-block p-4">
                <h3 className="mb-3 text-base font-semibold">Formato de descarga</h3>
                <div role="radiogroup" aria-label="Formato de descarga" className="summary-formats flex gap-2">
                  {([ ["imagen", "Imagen", "PNG", FileImage], ["pdf", "PDF", "Imprimir / guardar", FileText] ] as const).map(([value, label, hint, Icon]) => <button key={value} type="button" role="radio" aria-checked={format === value} disabled={!!busy} onClick={() => setFormat(value)} className={cn("summary-format flex min-w-0 flex-1 flex-col items-start gap-2 rounded-xl border p-3 text-left", format === value ? "border-info-line bg-info-soft text-info" : "bg-surface text-fg-2")}>
                    <Icon className="size-5" /><span className="text-sm font-medium">{label}</span><span className="text-[11px] text-muted">{hint}</span>
                  </button>)}
                </div>
              </section>
              <p className="px-1 text-xs leading-relaxed text-muted">Solo se comparte la información del pedido. Los responsables, horas y códigos del tarifario quedan fuera.</p>

              <div className="summary-actions mt-auto flex flex-col gap-2.5 pt-2">
                <Button variant="primary" onClick={whatsapp} disabled={!!busy || !data?.clientPhone}><MessageCircle />Compartir por WhatsApp</Button>
                <div className="grid grid-cols-2 gap-2"><Button size="md" onClick={copy} disabled={!!busy}><Copy />{busy === "copy" ? "Copiando…" : "Copiar imagen"}</Button><Button size="md" onClick={download} disabled={!!busy}><Download />{busy === "download" ? "Preparando…" : format === "pdf" ? "Guardar PDF" : "Descargar"}</Button></div>
                <p className="text-xs leading-relaxed text-muted">{data?.clientPhone ? "WhatsApp abre el chat; pega la imagen copiada y envíala." : "Sin WhatsApp del cliente. Puedes copiar o descargar el voucher."}</p>
              </div>
            </aside>
          </div>
        </JobDialogSurface>
      </D.Portal>
    </D.Root>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return <div className={cn("voucher-row", strong && "voucher-row-strong")}><span>{label}</span><span>{value}</span></div>;
}

/** PDF mediante el diálogo de impresión: mismo contenido y estilos del voucher. */
function printSheet(node: HTMLElement, title: string) {
  const popup = window.open("", "_blank", "width=640,height=850");
  if (!popup) return false;
  const styles = [...document.querySelectorAll('style, link[rel="stylesheet"]')].map((element) => element.outerHTML).join("");
  const paper = node.cloneNode(true) as HTMLElement;
  paper.style.fontFamily = getComputedStyle(node).fontFamily;
  popup.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Voucher</title>${styles}<style>body{margin:0;background:#fff;padding:0}.client-voucher{width:100%!important;max-width:100%!important;margin:0 auto!important;box-shadow:none!important}.voucher-tear{display:none}@page{size:A5 portrait;margin:10mm}thead{display:table-header-group}tr,.voucher-payment,.voucher-total{break-inside:avoid}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}</style></head><body>${paper.outerHTML}</body></html>`);
  popup.document.title = title;
  popup.onload = async () => {
    await popup.document.fonts.ready;
    popup.focus();
    popup.print();
  };
  popup.document.close();
  return true;
}
