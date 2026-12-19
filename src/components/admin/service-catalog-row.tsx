"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Calculator, Check, CirclePause, Pencil, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { deactivateServiceItem, resumeServiceItems, updateServiceItem } from "@/actions/services";
import type { ServiceCategory, ServiceRow } from "@/lib/queries/services";
import { useCancelConfirm } from "@/lib/use-cancel-confirm";
import { cn } from "@/lib/utils";
import { Dropdown } from "@/components/ui/date-picker";
import { ServiceNumberField } from "./service-number-field";

type Item = ServiceRow & { cat: ServiceCategory };
type Save = (fn: () => Promise<{ ok: boolean; error?: string }>, message?: string) => void;
const valuesOf = (item: Item) => ({ name: item.name, includes: item.includes ?? "", unit: item.unit, hours: item.hours ?? 0, pricingMode: item.pricingMode, basePrice: item.basePrice });
const hoursLabel = (hours: number | null) => hours === null ? "—" : `${new Intl.NumberFormat("es-PE", { maximumFractionDigits: 1 }).format(hours)} h`;
const priceLabel = (price: number) => new Intl.NumberFormat("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(price);

/** Consulta por defecto. El lápiz abre un borrador y se guarda toda la fila junta. */
export function ServiceCatalogRow({ item, admin, onEstimate, tone, units, selected, onToggle, save }: {
  item: Item; admin: boolean; onEstimate: () => void; tone: string; units: string[]; selected: boolean; onToggle: () => void; save: Save;
}) {
  const router = useRouter();
  const pencil = useRef<HTMLButtonElement>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(() => valuesOf(item));
  const [customUnit, setCustomUnit] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [confirmDel, setConfirmDel] = useState(false);
  useCancelConfirm(confirmDel, () => setConfirmDel(false));
  const finish = () => {
    setEditing(false); setError("");
    requestAnimationFrame(() => pencil.current?.focus());
  };
  const begin = () => {
    setDraft(valuesOf(item)); setCustomUnit(false); setError(""); setConfirmDel(false); setEditing(true);
  };
  const field = "service-item-input h-9 w-full min-w-0 rounded-lg border border-border-strong bg-bg px-3 text-[14px] text-fg outline-none focus:border-info";
  return <form aria-label={`Servicio ${item.code}`} data-editing={editing || undefined} onSubmit={(event) => {
    event.preventDefault();
    if (!admin || !editing || pending) return;
    start(async () => {
      const result = await updateServiceItem(item.id, { ...draft, hours: draft.hours || null });
      if (!result.ok) { setError(result.error ?? "No se pudo guardar el servicio."); return; }
      toast.success(`${item.code} actualizado.`);
      finish(); router.refresh();
    });
  }} onKeyDown={(event) => {
    if (event.key === "Escape" && editing && !pending && !event.defaultPrevented) { event.preventDefault(); finish(); }
  }} onClick={(event) => {
    if (admin && !editing && !confirmDel && !(event.target as Element).closest("input, button, a") && !window.getSelection()?.toString()) onToggle();
  }} className="row service-grid border-b border-line">
    {admin && <input type="checkbox" aria-label={`Elegir ${item.code}`} checked={selected} onChange={onToggle} className="size-4 accent-[var(--warning)]" />}
    <span title={item.cat.name} className={cn("service-code w-fit rounded-md px-2 py-1 font-mono text-[12px] font-semibold", tone)}>
      {item.code}<span className="sr-only"> · {item.cat.name}</span>
    </span>
    <div className="service-name min-w-0">
      {editing ? <fieldset disabled={pending} className="flex min-w-0 flex-col gap-2 disabled:opacity-60">
        <input autoFocus required minLength={3} maxLength={160} aria-label={`Nombre ${item.code}`} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} className={cn(field, "font-medium")} />
        <input maxLength={300} aria-label={`Qué incluye ${item.code}`} placeholder="Qué incluye (opcional)" value={draft.includes} onChange={(event) => setDraft({ ...draft, includes: event.target.value })} className={field} />
      </fieldset> : <>
        <span className="block break-words text-[15px] font-medium" title={item.name}>{item.name}</span>
        {item.includes && <span className="mt-1 block break-words text-[13px] text-muted" title={item.includes}>{item.includes}</span>}
      </>}
      {item.paused && <span className="mt-1 flex flex-wrap items-center gap-2 text-[12.5px] !opacity-100" title={item.paused.reason ?? undefined}>
        <span className="inline-flex items-center gap-1 rounded-md bg-warning/15 px-1.5 py-0.5 text-warning"><CirclePause className="size-3.5" />Detenido{item.paused.until ? ` hasta ${item.paused.until.slice(8, 10)}/${item.paused.until.slice(5, 7)}` : ""}</span>
        {item.paused.reason && <span className="truncate text-muted">{item.paused.reason}</span>}
        {admin && !editing && <button type="button" onClick={() => save(() => resumeServiceItems([item.id]), `${item.code} reanudado.`)} className="press rounded-md px-1.5 py-0.5 font-medium text-success">Reanudar</button>}
      </span>}
      {error && <p role="alert" className="mt-2 text-[13px] text-danger">{error}</p>}
    </div>
    <div className="service-charge flex min-w-0 flex-col gap-1">
      {editing ? <fieldset disabled={pending} className="min-w-0">
        {customUnit ? <span className="flex items-center gap-1">
          <input required minLength={2} maxLength={40} autoFocus aria-label={`Se cobra ${item.code}`} value={draft.unit} onChange={(event) => setDraft({ ...draft, unit: event.target.value })} placeholder="Cómo se cobra" className={field} />
          <button type="button" aria-label="Volver a tipos de cobro" onClick={() => { setCustomUnit(false); setDraft((current) => ({ ...current, unit: item.unit })); }} className="grid size-8 shrink-0 place-items-center rounded-md border"><X className="size-4" /></button>
        </span> : <Dropdown escapeClipping className="service-unit-select [&>button]:h-9 [&>button]:px-3 [&>button]:text-[13.5px]" label={`Se cobra ${item.code}`} value={draft.unit} onChange={(unit) => {
          if (unit === "__other__") { setCustomUnit(true); setDraft((current) => ({ ...current, unit: "" })); }
          else setDraft((current) => ({ ...current, unit }));
        }} placeholder={draft.unit} options={[...[...new Set([...units, item.unit])].map((unit) => ({ value: unit, label: unit })), { value: "__other__", label: "Otro…" }]} />}
      </fieldset> : <span className="text-[13.5px] text-fg-2">{item.unit}</span>}
      {editing ? <fieldset disabled={pending} className="min-w-0"><Dropdown escapeClipping className="service-cycle-select [&>button]:h-9 [&>button]:px-3 [&>button]:text-[13.5px]" label={`Ciclo ${item.code}`} value={draft.pricingMode} onChange={(pricingMode) => setDraft((current) => ({ ...current, pricingMode: pricingMode as "ciclo" | "fijo" }))} placeholder="" options={[{ value: "ciclo", label: "×C", hint: "sube con el ciclo" }, { value: "fijo", label: "Fijo", hint: "mismo precio" }]} /></fieldset> : <span className="text-[13px] text-muted">{item.pricingMode === "ciclo" ? "Por ciclo" : "Precio fijo"}</span>}
    </div>
    <div className="service-hours">
      {editing ? <ServiceNumberField compact disabled={pending} label={`Horas ${item.code}`} value={draft.hours} step={0.5} max={1000} unit="h" decimals={1} onCommit={() => {}} onValueChange={(hours) => setDraft((current) => ({ ...current, hours: hours ?? 0 }))} /> : <span className="text-[14px] font-medium text-fg tabular-nums">{hoursLabel(item.hours)}</span>}
    </div>
    <div className="service-price">
      {editing ? <ServiceNumberField compact money decimals={2} disabled={pending} max={100000} label={`Precio base en soles ${item.code}`} value={draft.basePrice} onCommit={() => {}} onValueChange={(basePrice) => setDraft((current) => ({ ...current, basePrice: basePrice ?? 0 }))} /> : (
        <button type="button" aria-label={`Cotizar ${item.code}, precio base S/ ${priceLabel(item.basePrice)}`} title="Calcular cotización" onClick={onEstimate} className="service-readonly-price inline-flex h-9 items-center justify-center gap-2 rounded-full border border-success-line bg-success-soft px-3 text-[14px] font-semibold whitespace-nowrap text-success tabular-nums">
          <Calculator className="size-3.5" /> S/ {priceLabel(item.basePrice)}
        </button>
      )}
    </div>
    {admin && <span className="service-commands flex justify-end gap-1">
      {editing ? <>
        <button key="save" type="submit" disabled={pending} aria-label={`Guardar ${item.code}`} title="Guardar cambios" className="press grid size-8 place-items-center rounded-md border text-success disabled:opacity-40"><Check className="size-4" /></button>
        <button key="cancel" type="button" disabled={pending} onClick={finish} aria-label={`Cancelar edición ${item.code}`} title="Cancelar edición" className="press grid size-8 place-items-center rounded-md border text-muted disabled:opacity-40"><X className="size-4" /></button>
      </> : <>
        <button key="edit" hidden={confirmDel} ref={pencil} type="button" onClick={begin} aria-label={`Editar ${item.code}`} title="Editar servicio en la fila" className="press grid size-8 place-items-center rounded-md text-muted hover-fine:hover:bg-line hover-fine:hover:text-fg"><Pencil className="size-4" /></button>
        {confirmDel ? <button key="confirm-delete" type="button" data-confirm onClick={() => { setConfirmDel(false); save(() => deactivateServiceItem(item.id), `${item.code} salió del tarifario.`); }} className="press h-8 rounded-md bg-danger/15 px-1 text-[12px] font-medium text-danger">¿Quitar?</button> : <button key="delete" type="button" onClick={() => setConfirmDel(true)} aria-label={`Quitar ${item.code}`} title="Quitar del tarifario" className="press grid size-8 place-items-center rounded-md text-danger/80 hover-fine:hover:bg-danger/10"><Trash2 className="size-4" /></button>}
      </>}
    </span>}
  </form>;
}
