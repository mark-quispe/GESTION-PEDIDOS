"use client";
import "../jobs/payment-skin.css";
import "./services-skin.css";
import { JobDialogSurface } from "@/components/jobs/job-dialog-surface";
import { useEntryStagger } from "@/lib/use-entry-stagger";
import { useHoverPriority } from "@/lib/use-hover-priority";
import { ServiceNumberField } from "./service-number-field";
import { ServiceCatalogRow } from "./service-catalog-row";
import { ServicePagination } from "./service-pagination";
import { Segmented } from "@/components/ui/segmented";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type ReactNode } from "react";
import { CirclePause, CirclePlay, ArrowDown, ArrowUp, Box, Check, Info, ChevronDown,  Clock, Coins, Download, LayoutGrid, Layers, Lock, MoreHorizontal, Pencil, Plus, Search, SlidersHorizontal, Tag, Trash2, X, BarChart3 } from "lucide-react";
import { toast } from "sonner";
import { useCancelConfirm } from "@/lib/use-cancel-confirm";
import * as D from "@radix-ui/react-dialog";
import { flashField } from "@/lib/flash-field";
import { pauseServiceItems, resumeServiceItems, createCategory, deleteCategory, createServiceItem, deactivateServiceItem, renameCategory, setCycleFactor, setUrgency } from "@/actions/services";
import type { Urgency } from "@/db/schema";
import type { CustomRequest, ServiceCategory, ServiceRow, ServicesData } from "@/lib/queries/services";
import { jobCode, normalizeText, URGENCY_LABEL } from "@/lib/domain";
import { cn } from "@/lib/utils";
import { StepBox } from "@/components/ui/step-box";
import { DialogContent, DialogRoot } from "@/components/ui/dialog";

import { DatePicker, Dropdown, MultiDropdown } from "@/components/ui/date-picker";

const COLS = "grid-cols-[64px_minmax(0,1fr)_92px_92px_64px_118px]";
const CYCLES: { label: string; key: number }[] = [3, 4, 5, 6, 7, 8].map((c) => ({ label: `ciclo ${c}`, key: c })).concat([{ label: "ciclo 9–10", key: 9 }]);
const money = (n: number) => new Intl.NumberFormat("es-PE", { maximumFractionDigits: 2 }).format(n);
const money2 = (n: number) => new Intl.NumberFormat("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
const hrs = (h: number | null) => (h == null ? "—" : `${new Intl.NumberFormat("es-PE", { maximumFractionDigits: 1 }).format(h)}`);

function useSave() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const save = (fn: () => Promise<{ ok: boolean; error?: string }>, ok?: string) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) toast.error(r.error);
      else if (ok) toast.success(ok);
      router.refresh();
    });
  return { pending, save };
}

/** Color de cada categoría para su etiqueta (como en el rediseño): se reparte por orden. */
const CAT_TONES = [
  "service-category-tone service-category-blue",
  "service-category-tone service-category-gold",
  "service-category-tone service-category-green",
  "service-category-tone service-category-slate",
  "service-category-tone service-category-coral",
  "service-category-tone service-category-lilac",
];

/**
 * Servicios = tarifario (RF-08, RF-57, RF-68). Rediseño de Mark del 28/11: KPIs, recargos y factores arriba,
 * pestañas Catálogo (tabla con filtros y paginado) y Vista por categoría (la vista anterior, con Personalizado),
 * y a la derecha las categorías. Empleado y Producción lo ven en solo lectura.
 */
export function ServicesBoard({ data, admin, n }: { data: ServicesData; admin: boolean; n: string }) {
  const root = useRef<HTMLDivElement>(null);
  useEntryStagger(root, ".services-kpi, section, aside.enter, .row", ".services-kpis, section, aside");
  useHoverPriority(root, ".services-kpi, .row, .service-category, .services-control");
  const { save } = useSave();
  const [catId, setCatId] = useState<string>("todos");
  const [creating, setCreating] = useState<null | { name?: string; price?: number; categoryId?: string }>(null);
  const [actions, setActions] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const regular = data.categories.filter((c) => !c.isCustom);
  const all = regular.flatMap((c) => c.items.map((i) => ({ ...i, cat: c })));
  const tone = (c: ServiceCategory) => CAT_TONES[regular.findIndex((x) => x.id === c.id) % CAT_TONES.length] ?? CAT_TONES[5];
  const withHours = all.filter((i) => i.hours != null);
  const avgHours = withHours.length ? withHours.reduce((a, i) => a + (i.hours ?? 0), 0) / withHours.length : 0;
  const avgPrice = all.length ? all.reduce((a, i) => a + i.basePrice, 0) / all.length : 0;
  const cat = data.categories.find((c) => c.id === catId) ?? data.categories[0];
  const prefix = cat && !cat.isCustom ? cat.prefix : (regular[0]?.prefix ?? "PL");

  const exportCsv = (ids?: string[]) => {
    const rows = all.filter((i) => !ids?.length || ids.includes(i.id));
    const esc = (v: string | number | null) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const csv = [["Código", "Servicio", "Incluye", "Categoría", "Se cobra", "Horas aprox.", "Ciclo", "Precio base"], ...rows.map((i) => [i.code, i.name, i.includes, `${i.cat.code} ${i.cat.name}`, i.unit, i.hours, i.pricingMode === "ciclo" ? "×C" : "Fijo", i.basePrice])]
      .map((r) => r.map(esc).join(","))
      .join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    a.download = `tarifario-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setActions(false);
  };

  const kpis = [
    { label: "Total de servicios", value: String(all.length), icon: <Box />, tile: "bg-line text-fg-2" },
    // Cuántos están detenidos (Mark, 28/11).
    { label: "Detenidos", value: String(all.filter((i) => i.paused).length), icon: <CirclePause />, tile: "bg-warning/15 text-warning" },
    { label: "Categorías", value: String(regular.length), icon: <Tag />, tile: "bg-warning/15 text-warning" },
    { label: "Tiempo prom. (aprox.)", value: `${hrs(avgHours)} h`, icon: <Clock />, tile: "bg-info/15 text-info" },
    { label: "PRECIO PROMEDIO", value: `S/ ${money2(avgPrice)}`, icon: <Coins />, tile: "bg-success/15 text-success" },
  ];

  return (
    <div ref={root} data-role={admin ? "admin" : "empleado"} className="services-board payment-skin flex min-w-0 flex-col gap-5 [&_*]:leading-[normal]">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] text-muted">{n} · Servicios</p>
          <h1 className="mt-2 flex items-center gap-3.5 text-[30px] font-semibold tracking-[-0.025em]">
            <Layers className="size-8 text-fg-2" strokeWidth={1.6} /> Servicios
          </h1>
          <p className="mt-1.5 text-[15px] text-muted">{admin ? "El tarifario del estudio. Cada trabajo se arma con estos ítems; el prefijo del ítem principal da el código." : "El tarifario del estudio, para cotizar."}</p>
        </div>
        {admin ? (
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <button type="button" aria-expanded={actions} onClick={() => setActions((v) => !v)} className="press inline-flex h-11 items-center gap-2 rounded-lg border bg-surface px-4 text-[15px] font-medium">
                <MoreHorizontal className="size-4" /> Acciones <ChevronDown className={cn("size-4 text-muted transition-transform", actions && "rotate-180")} />
              </button>
              {actions && (
                <div role="menu" className="pop-in absolute top-[calc(100%+8px)] right-0 z-30 w-72 origin-top-right rounded-xl border bg-surface p-1.5 shadow-[0_20px_50px_rgba(0,0,0,0.55)]">
                  <p className="px-3 pt-1.5 pb-2 text-[12.5px] text-muted">
                    Siguiente código de trabajo <span className="font-mono text-fg">{jobCode(prefix, data.year, data.nextSeq)}</span>
                  </p>
                  <button type="button" role="menuitem" onClick={() => exportCsv()} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-[14px] hover-fine:hover:bg-line">
                    <Download className="size-4 text-muted" /> Exportar el tarifario (CSV)
                  </button>
                  <button type="button" role="menuitem" disabled={!selected.length} onClick={() => exportCsv(selected)} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-[14px] hover-fine:hover:bg-line disabled:opacity-40">
                    <Download className="size-4 text-muted" /> Exportar seleccionados ({selected.length})
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={!selected.length}
                    onClick={() => {
                      setActions(false);
                      selected.forEach((id) => save(() => deactivateServiceItem(id)));
                      toast.success(`${selected.length} ${selected.length === 1 ? "servicio quitado" : "servicios quitados"} del tarifario.`);
                      setSelected([]);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-[14px] text-danger hover-fine:hover:bg-danger/10 disabled:opacity-40"
                  >
                    <Trash2 className="size-4" /> Quitar seleccionados ({selected.length})
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : (
          <span className="inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-[13.5px] text-muted">
            <Lock className="size-3.5" /> Solo el administrador los cambia
          </span>
        )}
      </header>

      <div className="services-kpis grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-5">
        {kpis.map((k, i) => (
          <div key={k.label} style={{ "--i": i } as React.CSSProperties} className="services-kpi flex min-w-0 items-center gap-4 rounded-xl border bg-surface px-5 py-3.5">
            <span className={cn("grid size-11 shrink-0 place-items-center rounded-full [&>svg]:size-5", k.tile)}>{k.icon}</span>
            <span>
              <span className="block text-[13.5px] text-muted">{k.label}</span>
              <span className="number-pop mt-0.5 block text-[30px] leading-none font-bold tracking-tight tabular-nums">{k.value}</span>
            </span>
          </div>
        ))}
      </div>

      <div id="tarifario-parametros" className="services-parameters grid scroll-mt-4 items-start gap-5">
        <UrgencyRibbon data={data} admin={admin} save={save} />
        <CycleRibbon data={data} admin={admin} save={save} />
      </div>

        <CategoryView
          data={data}
          admin={admin}
          save={save}
          catId={catId}
          setCatId={setCatId}
          tone={tone}
          selected={selected}
          setSelected={setSelected}
          onAdd={(c) => setCreating({ name: c.text, price: c.price, categoryId: regular[0]?.id })}
        />

      {admin && (
        <DialogRoot open={!!creating} onOpenChange={(v) => !v && setCreating(null)}>
          {creating && <NewItemSheet key={JSON.stringify(creating)} init={creating} categories={regular} factor7={data.cycleFactors["7"] ?? 1.4} onDone={() => setCreating(null)} />}
        </DialogRoot>
      )}
    </div>
  );
}

type Save = ReturnType<typeof useSave>["save"];
type Row = ServiceRow & { cat: ServiceCategory };

/** Catálogo: todos los servicios en una tabla con filtros, orden por código y páginas. */
function Catalog({
  rows,
  categories,
  admin,
  save,
  tone,
  selected,
  setSelected,
  onDeleteCategory,
  only,
}: {
  /** Vista por categoría: la tabla muestra solo esa categoría. */
  only?: ServiceCategory;
  rows: Row[];
  categories: ServiceCategory[];
  admin: boolean;
  save: Save;
  tone: (c: ServiceCategory) => string;
  selected: string[];
  setSelected: (v: string[]) => void;
  onDeleteCategory?: (category: ServiceCategory) => void;
}) {
  const [q, setQ] = useState("");
  const [addingItem, setAddingItem] = useState(false);
  const [categoryName, setCategoryName] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  // Filtros con varias opciones a la vez (Mark, 28/11).
  const [fCat, setFCat] = useState<string[]>([]);
  const [fUnit, setFUnit] = useState<string[]>([]);
  const [fMode, setFMode] = useState<string[]>([]);
  const [asc, setAsc] = useState(true);
  const [page, setPage] = useState(1);
  const size = 10;
  const [bulkAsk, setBulkAsk] = useState(false);
  const [pausing, setPausing] = useState<string[] | null>(null);
  const [fState, setFState] = useState<string[]>([]);
  const selPaused = rows.filter((r) => selected.includes(r.id) && r.paused).map((r) => r.id);
  useCancelConfirm(bulkAsk, () => setBulkAsk(false));
  const removeSelected = () => {
    const n = selected.length;
    selected.forEach((id) => save(() => deactivateServiceItem(id)));
    toast.success(`${n} ${n === 1 ? "servicio quitado" : "servicios quitados"} del tarifario.`);
    setSelected([]);
    setBulkAsk(false);
  };
  const units = [...new Set(rows.map((r) => r.unit))].sort();
  const t = normalizeText(q);
  const list = rows
    .filter((r) => (!fState.length || fState.includes(r.paused ? "detenido" : "activo")) && (!fCat.length || fCat.includes(r.cat.id)) && (!fUnit.length || fUnit.includes(r.unit)) && (!fMode.length || fMode.includes(r.pricingMode)) && (!t || normalizeText(`${r.code} ${r.name} ${r.includes ?? ""}`).includes(t)))
    // Orden del tarifario (categoría y código); la flecha lo invierte.
    .sort((a, b) => (asc ? 1 : -1) * (rows.indexOf(a) - rows.indexOf(b)));
  const pages = Math.max(1, Math.ceil(list.length / size));
  const cur = Math.min(page, pages);
  const shown = list.slice((cur - 1) * size, cur * size);
  const active = [fCat, fUnit, fMode, fState].filter((x) => x.length).length;
  // La casilla de arriba marca todo lo filtrado, en todas las páginas (Mark, 28/11).
  const allOn = list.length > 0 && list.every((r) => selected.includes(r.id));
  const toggle = (id: string) => setSelected(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  const reset = () => (setFCat([]), setFUnit([]), setFMode([]), setFState([]), setQ(""), setPage(1));
  const dirty = active > 0 || !!q;
  const cols = admin ? "grid-cols-[28px_64px_minmax(240px,1fr)_72px_130px_132px_112px_136px_76px]" : "grid-cols-[64px_minmax(260px,1fr)_80px_120px_100px_90px_130px]";

  return (
    <div className="flex min-w-0 flex-col gap-3.5">
      <div className="services-toolbar flex items-center gap-2.5">
        
        <button type="button" aria-expanded={filtersOpen} onClick={() => setFiltersOpen((open) => !open)} className={cn("inline-flex h-11 items-center gap-2 rounded-lg border bg-surface px-3.5 text-[15px] font-medium", active && "border-muted")}>
          <SlidersHorizontal className="size-4" /> Filtros
          {active > 0 && <span className="grid size-5 place-items-center rounded-full bg-line text-[12px]">{active}</span>}
        </button>
      <div className="services-inline-filters" data-open={filtersOpen} inert={!filtersOpen} aria-hidden={!filtersOpen} aria-label="Filtros de servicios">
        {!only && <MultiDropdown className="w-full" label="Categoría" values={fCat} onChange={(v) => (setFCat(v), setPage(1))} options={categories.map((c) => ({ value: c.id, label: `${c.code} · ${c.name}` }))} />}
        <MultiDropdown className="w-full" label="Tipo de cobro" values={fUnit} onChange={(v) => (setFUnit(v), setPage(1))} options={units.map((u) => ({ value: u, label: u }))} />
        <MultiDropdown
          className="w-full"
          label="Ciclo"
          values={fMode}
          onChange={(v) => (setFMode(v), setPage(1))}
          options={[
            { value: "ciclo", label: "×C · sube con el ciclo" },
            { value: "fijo", label: "Fijo" },
          ]}
        />
        <MultiDropdown
          className="w-full"
          label="Estado"
          values={fState}
          onChange={(v) => (setFState(v), setPage(1))}
          options={[
            { value: "activo", label: "Activos" },
            { value: "detenido", label: "Detenidos" },
          ]}
        />
        {dirty && <button type="button" onClick={reset} aria-label="Limpiar filtros y búsqueda" title="Limpiar filtros" className="grid size-11 shrink-0 place-items-center rounded-lg border bg-surface text-muted"><X className="size-4" /></button>}
      </div>
        <label className="flex h-11 min-w-[240px] flex-1 items-center gap-2.5 rounded-lg border bg-surface px-3.5 text-muted focus-within:border-muted">
          <Search className="size-4 shrink-0" />
          <input value={q} onChange={(e) => (setQ(e.target.value), setPage(1))} placeholder="Buscar servicio (código, nombre o descripción)…" aria-label="Buscar servicio" className="min-w-0 flex-1 bg-transparent text-[15px] text-fg outline-none placeholder:text-muted" />
        </label>
      </div>


      {/* Al marcar servicios aparece esta barra para quitarlos todos juntos (Mark, 28/11). */}
      {admin && selected.length > 0 && (
        <div className="services-selection-bar enter flex flex-wrap items-center gap-3 rounded-xl border border-warning-line bg-warning/[0.08] px-4 py-2.5">
          <span className="grid h-7 min-w-7 place-items-center rounded-full bg-warning px-2 text-[13px] font-semibold text-bg tabular-nums">{selected.length}</span>
          <span className="flex-1 text-[14.5px]">
            {selected.length === 1 ? "servicio seleccionado" : "servicios seleccionados"}
            {pages > 1 && selected.length > size && <span className="ml-1.5 text-muted">· en todas las páginas</span>}
          </span>
          <button type="button" onClick={() => setSelected([])} className="press h-9 rounded-lg border bg-surface px-3 text-[14px]">
            Deseleccionar
          </button>
          {selPaused.length > 0 && (
            <button type="button" onClick={() => (save(() => resumeServiceItems(selPaused), `${selPaused.length} ${selPaused.length === 1 ? "servicio reanudado" : "servicios reanudados"}.`), setSelected([]))} className="press inline-flex h-9 items-center gap-2 rounded-lg border border-success-line bg-success/10 px-3.5 text-[14px] font-medium text-success">
              <CirclePlay className="size-4" /> Reanudar ({selPaused.length})
            </button>
          )}
          <button type="button" onClick={() => setPausing(selected)} className="press inline-flex h-9 items-center gap-2 rounded-lg border border-warning-line bg-warning/10 px-3.5 text-[14px] font-medium text-warning">
            <CirclePause className="size-4" /> Detener servicio
          </button>
          {bulkAsk ? (
            <button type="button" data-confirm onClick={removeSelected} className="press inline-flex h-9 items-center gap-2 rounded-lg bg-danger px-3.5 text-[14px] font-semibold text-white">
              <Trash2 className="size-4" /> ¿Quitar {selected.length}? Confirmar
            </button>
          ) : (
            <button type="button" onClick={() => setBulkAsk(true)} className="press inline-flex h-9 items-center gap-2 rounded-lg border border-danger-line bg-danger/10 px-3.5 text-[14px] font-medium text-danger">
              <Trash2 className="size-4" /> Quitar seleccionados
            </button>
          )}
        </div>
      )}

      <section className="overflow-hidden rounded-xl border bg-surface">
        <form className="flex items-center justify-between gap-3 px-5 py-3.5" onSubmit={(event) => {
          event.preventDefault();
          if (!admin || !only || categoryName === null) return;
          save(async () => {
            const result = await renameCategory(only.id, categoryName.trim());
            if (result.ok) setCategoryName(null);
            return result;
          }, "Categoría renombrada.");
        }}>
          <h2 className="flex min-w-0 flex-1 flex-wrap items-center gap-3 text-[19px] font-semibold">
            {only ? <>
              <span className={cn("shrink-0 rounded-md px-2 py-0.5 font-mono text-[14px]", tone(only))}>{only.code}</span>
              {admin && categoryName !== null ? <input aria-label="Nombre de la categoría" autoFocus required minLength={3} maxLength={60} value={categoryName} onChange={(e) => setCategoryName(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); setCategoryName(null); } }} style={{ width: `${Math.max(categoryName.length, 12)}ch` }} className="service-category-name-input h-11 min-w-0 max-w-full flex-shrink rounded-lg border border-border-strong bg-bg px-3 text-[19px] font-semibold text-fg outline-none" /> : only.name}
            </> : "Servicios"}
            <span className="shrink-0 rounded-lg bg-info/20 px-2.5 py-0.5 text-[17px] font-bold text-info tabular-nums">{list.length}</span>
          </h2>
          {admin && only && !only.isCustom && <div className="flex shrink-0 items-center gap-2">
            {categoryName !== null ? <>
              <button key="save-category-name" type="submit" aria-label="Guardar nombre" title="Guardar nombre" className="service-category-action service-category-edit press grid size-11 place-items-center rounded-xl border"><Check className="size-5" /></button>
              <button key="cancel-category-name" type="button" aria-label="Cancelar edición" title="Cancelar edición" onClick={() => setCategoryName(null)} className="service-category-action service-category-edit press grid size-11 place-items-center rounded-xl border"><X className="size-5" /></button>
            </> : <>
              <button key="edit-category-name" type="button" onClick={(event) => { event.preventDefault(); setCategoryName(only.name); }} aria-label={`Editar categoría ${only.name}`} title="Renombrar categoría" className="service-category-action service-category-edit press grid size-11 place-items-center rounded-xl border"><Pencil className="size-5" strokeWidth={2} /></button>
              {onDeleteCategory && <button key="delete-category" type="button" onClick={() => onDeleteCategory(only)} aria-label={`Borrar categoría ${only.name}`} title="Borrar categoría" className="service-category-action service-category-delete press grid size-11 place-items-center rounded-xl border"><Trash2 className="size-5" strokeWidth={2} /></button>}
            </>}
          </div>}
        </form>
        <div className="overflow-x-auto">
          <div className="min-w-[980px]">
            <div className={cn("grid h-10 items-center gap-3 border-y border-line px-5 text-[13px] text-muted", cols)}>
              {admin && <input type="checkbox" aria-label="Elegir todos" title={`Elegir los ${list.length} servicios`} checked={allOn} onChange={() => setSelected(allOn ? selected.filter((id) => !list.some((r) => r.id === id)) : [...new Set([...selected, ...list.map((r) => r.id)])])} className="size-4 accent-[var(--warning)]" />}
              <button type="button" onClick={() => setAsc((v) => !v)} className="inline-flex items-center gap-1 text-left hover-fine:hover:text-fg">
                Código {asc ? <ArrowUp className="size-3.5" /> : <ArrowDown className="size-3.5" />}
              </button>
              <span>Servicio</span>
              <span>Categoría</span>
              <span>Se cobra</span>
              <span>Horas (aprox.)</span>
              <span>Ciclo</span>
              <span>Precio base</span>
              {admin && <span />}
            </div>
            {shown.length === 0 && <p className="px-5 py-10 text-center text-[14px] text-muted">{q ? `Nada en el tarifario con «${q}». Si se pide, va como Personalizado.` : "No hay servicios con estos filtros."}</p>}
            {admin && only && addingItem && <InlineServiceItem category={only} cols={cols} onCancel={() => setAddingItem(false)} />}
            {shown.map((r) => <ServiceCatalogRow key={r.id} item={r} admin={admin} cols={cols} tone={tone(r.cat)} units={[...new Set([...UNITS, ...units])]} selected={selected.includes(r.id)} onToggle={() => toggle(r.id)} save={save} />)}
          </div>
        </div>
        {admin && only && !addingItem && <button type="button" onClick={() => setAddingItem(true)} className="press m-4 inline-flex h-10 items-center gap-2 rounded-lg border px-4 text-[14px] font-medium"><Plus className="size-4" /> Agregar ítem</button>}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-[14px] text-muted">
          <span>
            Mostrando {list.length ? (cur - 1) * size + 1 : 0} – {Math.min(cur * size, list.length)} de {list.length} servicios
          </span>
          <ServicePagination count={pages} page={cur} onPageChange={setPage} />

        </div>
      </section>
      <DialogRoot open={!!pausing} onOpenChange={(v) => !v && setPausing(null)}>
        {pausing && (
          <PauseDialog
            items={rows.filter((r) => pausing.includes(r.id))}
            onCancel={() => setPausing(null)}
            onConfirm={(reason, until) => {
              const ids = pausing;
              setPausing(null);
              setSelected([]);
              save(() => pauseServiceItems({ ids, reason: reason || undefined, until: until || undefined }), `${ids.length} ${ids.length === 1 ? "servicio detenido" : "servicios detenidos"}. Ya no salen al registrar pedidos.`);
            }}
          />
        )}
      </DialogRoot>
    </div>
  );
}

/** Detener servicios (Mark, 28/11): motivo y fecha opcionales; siguen en el tarifario pero no salen al registrar pedidos. */
function PauseDialog({ items, onCancel, onConfirm }: { items: Row[]; onCancel: () => void; onConfirm: (reason: string, until: string) => void }) {
  const REASONS = ["Sin personal para hacerlo", "Falta equipo o material", "Temporada baja", "Precio en revisión"];
  // Varios motivos a la vez (Mark, 28/11).
  const [pick, setPick] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [withDate, setWithDate] = useState(false);
  const [today] = useState(() => new Date(Date.now() - 5 * 3_600_000).toISOString().slice(0, 10));
  const [until, setUntil] = useState(() => new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10));
  const reason = [...pick, note.trim()].filter(Boolean).join(" · ");
  return (
    <D.Portal>
      <D.Overlay className="overlay fixed inset-0 z-50 bg-scrim backdrop-blur-[3px]" />
      <JobDialogSurface
        aria-describedby={undefined}
        className="services-dialog modal fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-24px)] w-[calc(100vw-24px)] max-w-[640px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border bg-side shadow-[0_30px_80px_rgba(0,0,0,0.5)] focus:outline-none [&_*]:leading-[normal]"
      >
        <header className="flex items-center justify-between gap-4 border-b border-line px-6 py-5">
          <div className="flex items-center gap-4">
            <span className="grid size-[52px] shrink-0 place-items-center rounded-xl border bg-warning/10 text-warning">
              <CirclePause className="size-6" strokeWidth={1.7} />
            </span>
            <div>
              <D.Title className="text-[24px] font-semibold tracking-[-0.02em]">Detener {items.length === 1 ? "servicio" : `${items.length} servicios`}</D.Title>
              <p className="mt-1 text-[15px] text-muted">Siguen en el tarifario, pero no salen al registrar pedidos.</p>
            </div>
          </div>
          <D.Close aria-label="Cerrar" className="press grid size-10 place-items-center rounded-lg text-muted hover-fine:hover:text-fg">
            <X className="size-5" />
          </D.Close>
        </header>
        <div className="scroll-thin flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-6 py-5 [&>*]:shrink-0">
          <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
            {items.map((i) => (
              <span key={i.id} className="inline-flex items-center gap-1.5 rounded-md border bg-bg/40 px-2 py-1 text-[13px]">
                <b className="font-mono font-medium text-muted">{i.code}</b> <span className="max-w-56 truncate">{i.name}</span>
              </span>
            ))}
          </div>
          <div>
            <p className="mb-2.5 flex items-center justify-between text-[15px] font-medium">
              ¿Por qué? <span className="text-[13px] font-normal text-muted">opcional · puedes marcar varios</span>
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {REASONS.map((r) => (
                <button key={r} type="button" aria-pressed={pick.includes(r)} onClick={() => setPick(pick.includes(r) ? pick.filter((x) => x !== r) : [...pick, r])} className={cn("press h-11 rounded-lg border px-3.5 text-left text-[14.5px] transition-colors", pick.includes(r) ? "border-warning bg-warning/10 font-medium text-fg" : "bg-bg/40 text-fg-2 hover-fine:hover:border-border-strong")}>
                  {r}
                </button>
              ))}
            </div>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={160} placeholder="Nota: por ejemplo, la impresora 3D está en mantenimiento." className="mt-2.5 w-full resize-y rounded-lg border bg-bg/60 px-3.5 py-2.5 text-[14.5px] outline-none placeholder:text-faint focus:border-muted" />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" role="switch" aria-checked={withDate} onClick={() => setWithDate((v) => !v)} className="press flex items-center gap-3 text-[15px]">
              <span className={cn("relative h-6 w-10 rounded-full transition-colors", withDate ? "bg-warning" : "bg-line")}>
                <span className={cn("absolute top-0.5 left-0.5 size-5 rounded-full bg-fg transition-transform duration-200", withDate && "translate-x-4")} />
              </span>
              Hasta una fecha <span className="text-[13px] text-muted">opcional</span>
            </button>
            {withDate && <DatePicker value={until} onChange={setUntil} min={today} today={today} label="Hasta" />}
          </div>
          <p className="flex items-start gap-2.5 rounded-xl border bg-bg/30 px-4 py-3 text-[13.5px] text-fg-2">
            <Info className="mt-0.5 size-4 shrink-0 text-muted" />
            Los trabajos que ya los tienen no cambian. Los reanudas cuando quieras desde la tabla (filtro Estado · Detenidos).
          </p>
        </div>
        <footer className="flex justify-end gap-3 border-t border-line px-6 py-4">
          <button type="button" onClick={onCancel} className="press h-12 rounded-lg border bg-surface px-6 text-[16px] font-medium">
            Cancelar
          </button>
          <button type="button" onClick={() => onConfirm(reason, withDate ? until : "")} className="press inline-flex h-12 items-center gap-2.5 rounded-lg bg-warning px-6 text-[16px] font-semibold text-bg">
            <CirclePause className="size-5" /> Detener
          </button>
        </footer>
      </JobDialogSurface>
    </D.Portal>
  );
}

/** Panel de categorías del lado derecho: cuántos ítems, renombrar, borrar (si está vacía) y crear. */
/** Nueva categoría como ventana flotante (Mark, 28/11). */
function NewCategoryDialog({ taken, onCancel, onCreate }: { taken: string[]; onCancel: () => void; onCreate: (v: { code: string; name: string }) => void }) {
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const clean = code.replace(/[^A-Za-z]/g, "").toUpperCase().slice(0, 4);
  const dup = taken.includes(clean);
  const submit = () => {
    if (clean.length < 2) return flashField("catCode", "El código va con 2 a 4 letras, como PL o BIM");
    if (dup) return flashField("catCode", `Ya existe la categoría ${clean}`);
    if (name.trim().length < 3) return flashField("catName", "Escribe el nombre de la categoría");
    onCreate({ code: clean, name: name.trim() });
  };
  const field = "h-12 w-full rounded-lg border bg-bg/60 px-4 text-[16px] outline-none placeholder:text-faint focus:border-muted category-input";
  return (
    <D.Portal>
      <D.Overlay className="overlay fixed inset-0 z-50 bg-scrim backdrop-blur-[3px]" />
      <JobDialogSurface
        aria-describedby={undefined}
        className="services-dialog category-dialog modal fixed top-1/2 left-1/2 z-50 flex w-[calc(100vw-24px)] max-w-[600px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border bg-side shadow-[0_30px_80px_rgba(0,0,0,0.5)] focus:outline-none [&_*]:leading-[normal]"
      >
        <header className="flex items-center justify-between gap-4 border-b border-line px-6 py-5">
          <div className="flex items-center gap-4">
            <span className="grid size-[52px] shrink-0 place-items-center rounded-xl border bg-hover text-fg-2">
              <Layers className="size-6" strokeWidth={1.7} />
            </span>
            <div>
              <D.Title className="text-[24px] font-semibold tracking-[-0.02em]">Nueva categoría</D.Title>
              <p className="mt-1 text-[15px] text-muted">Agrupa servicios del tarifario.</p>
            </div>
          </div>
          <D.Close aria-label="Cerrar" className="press grid size-10 place-items-center rounded-lg text-muted hover-fine:hover:text-fg">
            <X className="size-5" />
          </D.Close>
        </header>
        <form onSubmit={(e) => (e.preventDefault(), submit())} className="flex flex-col gap-5 px-6 py-5">
          <div className="grid gap-4 sm:grid-cols-[150px_minmax(0,1fr)]">
            <label className="block min-w-0">
              <span className="mb-2 flex items-center gap-2.5 text-[15px] font-medium">
                <Tag className="size-[18px] text-warning" strokeWidth={1.8} /> Código
              </span>
              <input data-field="catCode" autoFocus value={clean} onChange={(e) => setCode(e.target.value)} maxLength={4} placeholder="BIM" className={cn(field, "font-mono uppercase", dup && "border-danger")} />
            </label>
            <label className="block min-w-0">
              <span className="mb-2 flex items-center gap-2.5 text-[15px] font-medium">
                <Pencil className="size-[18px] text-warning" strokeWidth={1.8} /> Nombre
              </span>
              <input data-field="catName" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="BIM (Revit)" className={field} />
            </label>
          </div>
          <p className="flex items-start gap-3 text-[13px] text-muted">
            <Info className="mt-0.5 size-5 shrink-0 text-muted" strokeWidth={1.7} />
            <span>
              {clean.length >= 2 ? (
                <>
                  Sus servicios se llamarán <b className="font-mono font-semibold text-fg">{clean}-01</b>, <b className="font-mono font-semibold text-fg">{clean}-02</b>… y un trabajo que empiece con ellos tendrá el código <b className="font-mono font-semibold text-fg">{clean.slice(0, 2)}{String(new Date().getFullYear()).slice(2)}-···</b>.
                </>
              ) : (
                "El código va con 2 a 4 letras. Sus dos primeras letras dan el código de los trabajos."
              )}
              {dup && <span className="mt-1 block text-danger">Ya existe una categoría {clean}.</span>}
            </span>
          </p>
          <button type="submit" hidden />
        </form>
        <footer className="flex justify-end gap-3 border-t border-line px-6 py-4">
          <button type="button" onClick={onCancel} className="press h-12 rounded-lg border bg-surface px-6 text-[16px] font-medium">
            Cancelar
          </button>
          <button type="button" onClick={submit} className="fog-button press inline-flex h-12 items-center gap-2.5 rounded-lg border px-6 text-[16px] font-semibold">
            <Check className="size-5" strokeWidth={2.4} /> Crear categoría
          </button>
        </footer>
      </JobDialogSurface>
    </D.Portal>
  );
}

/** Vista por categoría (rediseño 28/11): las categorías a la izquierda y, a la derecha, la misma tabla del Catálogo solo con esa categoría. Personalizado muestra sus pedidos recientes. */
function CategoryView({ data, admin, save, catId, setCatId, onAdd, tone, selected, setSelected }: { data: ServicesData; admin: boolean; save: Save; catId: string | undefined; setCatId: (v: string) => void; onAdd: (c: CustomRequest) => void; tone: (c: ServiceCategory) => string; selected: string[]; setSelected: (v: string[]) => void }) {
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<ServiceCategory | null>(null);
  const [deletingPending, startDeleting] = useTransition();
  const router = useRouter();
  const showAll = catId === "todos";
  const cat = data.categories.find((c) => c.id === catId) ?? data.categories[0];
  const regular = data.categories.filter((c) => !c.isCustom);
  return (
    <div className="grid gap-4 xl:grid-cols-[300px_minmax(0,1fr)]">
      <aside className="enter flex flex-col self-start overflow-hidden rounded-xl border bg-surface">
        <h2 className="flex items-center justify-between border-b border-line px-5 py-3.5 text-[17px] font-semibold">
          Categorías <span className="text-[13px] font-normal text-muted">{regular.reduce((a, c) => a + c.items.length, 0)} ítems</span>
        </h2>
        {admin && <div className="flex items-center gap-2 border-b border-line px-4 py-3">
          <button type="button" onClick={() => setAdding(true)} className="press inline-flex h-9 items-center gap-1.5 rounded-lg border bg-surface px-3 text-sm font-medium"><Plus className="size-4" /> Nueva categoría</button>
        </div>}
        <DialogRoot open={adding} onOpenChange={setAdding}>
          {adding && <NewCategoryDialog taken={regular.map((c) => c.code)} onCancel={() => setAdding(false)} onCreate={(v) => { save(() => createCategory(v), `Categoría ${v.code} creada.`); setAdding(false); }} />}
        </DialogRoot>
        <div className="flex flex-col gap-0.5 p-2">
          <button type="button" onClick={() => { setCatId("todos"); }} aria-current={showAll ? "true" : undefined} className={cn("service-category press flex min-w-0 items-center gap-3 rounded-lg border border-transparent px-2.5 py-2 text-left", showAll ? "border-muted bg-line/60" : "hover-fine:hover:bg-line/40")}>
            <span className="grid h-7 w-11 shrink-0 place-items-center rounded-md bg-line text-fg-2"><LayoutGrid className="size-4" /></span>
            <span className="min-w-0 flex-1 text-[14.5px] font-medium">TODOS</span>
            <span className="text-[13px] text-muted tabular-nums">{regular.reduce((sum, c) => sum + c.items.length, 0)}</span>
          </button>
          {data.categories.map((c) => {
            const on = !showAll && c.id === cat?.id;
            return (
              <button key={c.id} type="button" onClick={() => { setCatId(c.id); }} aria-current={on ? "true" : undefined} className={cn("service-category press flex min-w-0 items-center gap-3 rounded-lg border border-transparent px-2.5 py-2 text-left transition-colors", on ? "border-muted bg-line/60" : "hover-fine:hover:bg-line/40", c.isCustom && "mt-2")}>
                <span className={cn("grid h-7 w-11 shrink-0 place-items-center rounded-md font-mono text-[12px] font-semibold", c.isCustom ? "border border-dashed text-muted" : tone(c))}>{c.code}</span>
                <span className={cn("min-w-0 flex-1 truncate text-[14.5px]", on ? "font-medium text-fg" : "text-fg-2")}>{c.name}</span>
                <span className="text-[13px] text-muted tabular-nums">{c.items.length}</span>
              </button>
            );
          })}
        </div>
      </aside>
      <DialogRoot open={!!deleting} onOpenChange={(open) => { if (!open && !deletingPending) setDeleting(null); }}>
        {deleting && <DialogContent title="¿Seguro que quieres borrar esta categoría?" className="payment-skin services-dialog rounded-2xl" footer={<>
          <button type="button" autoFocus disabled={deletingPending} onClick={() => setDeleting(null)} className="press h-11 rounded-lg border bg-surface px-5 disabled:opacity-50">Cancelar</button>
          <button type="button" disabled={deletingPending} onClick={() => startDeleting(async () => {
            const result = await deleteCategory(deleting.id);
            if (!result.ok) { toast.error(result.error); return; }
            setDeleting(null);
           
            setSelected([]);
            setCatId("todos");
            toast.success("Categoría borrada.");
            router.refresh();
          })} className="service-delete-confirm press inline-flex h-11 items-center gap-2 rounded-lg bg-danger px-5 font-medium text-white disabled:opacity-50"><Trash2 className="size-4" />{deletingPending ? "Borrando…" : "Borrar categoría"}</button>
        </>}>
          <p className="text-[15px] text-fg">{deleting.code} · {deleting.name}</p>
          <p className="mt-3 text-[14px] text-muted">La categoría debe estar vacía. También se borrarán del catálogo sus ítems retirados. Los trabajos ya registrados conservan sus datos y precios. Esta acción no se puede deshacer.</p>
        </DialogContent>}
      </DialogRoot>
      <div className="flex min-w-0 flex-col gap-3">
      {showAll ? (
        <Catalog key="todos" rows={regular.flatMap((c) => c.items.map((i) => ({ ...i, cat: c })))} categories={regular} admin={admin} save={save} tone={tone} selected={selected} setSelected={setSelected} />
      ) : cat?.isCustom ? (
        <section className="enter overflow-hidden rounded-xl border bg-surface">
          <CustomPanel cat={cat} customs={data.customs} admin={admin} onAdd={onAdd} />
        </section>
      ) : (
        <Catalog key={cat.id} only={cat} rows={cat.items.map((i) => ({ ...i, cat }))} categories={regular} admin={admin} save={save} tone={tone} selected={selected} setSelected={setSelected} onDeleteCategory={setDeleting} />
      )}
      </div>
    </div>
  );
}


function UrgencyRibbon({ data, admin, save }: { data: ServicesData; admin: boolean; save: Save }) {
  const levels: Urgency[] = ["normal", "alta", "urgente"];
  const [level, setLevel] = useState<Urgency>("alta");
  const urgency = data.urgency[level];
  const days = level === "normal";
  return (
    <section data-urgency={level} className="services-urgency enter flex flex-col gap-5 rounded-xl border bg-surface p-5">
      <h3 className="text-lg font-semibold">Recargo por urgencia</h3>
      <Segmented<Urgency> label="Nivel de urgencia" value={level} onChange={setLevel} className="urgency-selector w-full" options={levels.map((value) => ({ value, label: URGENCY_LABEL[value] }))} />
      <div key={level} className="grid max-w-[720px] gap-5 sm:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-2">
          <span className="text-sm font-medium text-fg-2">Plazo de entrega</span>
          {admin ? <ServiceNumberField label={`Plazo ${URGENCY_LABEL[level]}`} value={days ? Math.round(urgency.hours / 24) : urgency.hours} min={1} max={days ? 60 : 240} unit={days ? "días" : "horas"} onCommit={(value) => save(() => setUrgency(level, days ? value * 24 : value, urgency.pct), "Plazo guardado.")} /> : <p className="service-readonly-parameter flex h-11 items-center justify-center rounded-full border bg-hover px-4 text-lg font-semibold tabular-nums">{days ? Math.round(urgency.hours / 24) : urgency.hours} {days ? "días" : "horas"}</p>}
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <span className="text-sm font-medium text-fg-2">Recargo</span>
          {admin ? <ServiceNumberField disabled={level === "normal"} label={`Recargo ${URGENCY_LABEL[level]}`} value={level === "normal" ? 0 : urgency.pct} max={500} unit="%" onCommit={(value) => save(() => setUrgency(level, urgency.hours, value), "Recargo guardado.")} /> : <p className="service-readonly-parameter flex h-11 items-center justify-center rounded-full border bg-hover px-4 text-lg font-semibold tabular-nums">{level === "normal" ? "0 %" : `${urgency.pct} %`}</p>}
        </div>
      </div>
      <div className="flex flex-wrap gap-x-8 gap-y-3 border-t border-line pt-4">
        {levels.filter((value) => value !== level).map((value) => {
          const item = data.urgency[value];
          return <p key={value} className="flex items-center gap-2 text-[13px] text-muted">
            <span className={cn("size-1.5 rounded-full", value === "urgente" ? "bg-danger" : value === "alta" ? "bg-warning" : "bg-muted")} />
            {URGENCY_LABEL[value]} · {value === "normal" ? `${Math.round(item.hours / 24)} días` : `${item.hours} horas`} · {item.pct ? `+${item.pct}%` : "Sin recargo"}
          </p>;
        })}
      </div>
    </section>
  );
}
function CycleRibbon({ data, admin, save }: { data: ServicesData; admin: boolean; save: Save }) {
  return (
    <section className="enter flex flex-wrap items-end gap-x-3 gap-y-3 overflow-x-auto rounded-xl border bg-surface px-5 py-3.5" style={{ "--i": 1 } as React.CSSProperties}>
      <p className="flex w-full items-center gap-2.5 text-[15px] font-semibold">
        <BarChart3 className="size-[18px] text-fg-2" strokeWidth={2} /> Factor por ciclo
        <span className="text-[12.5px] font-normal text-muted">solo ítems ×C</span>
      </p>
      <div className="flex shrink-0 flex-col items-start gap-[5px]">
        <span className="font-mono text-[11px] text-muted">CICLO 1–2</span>
        {admin ? (
          <ServiceNumberField compact disabled label="Factor ciclo 1–2 fijo" value={1} min={1} max={1} decimals={2} onCommit={() => {}} />
        ) : (
          <span className="service-readonly-factor inline-flex h-[34px] min-w-[112px] items-center justify-center rounded-full border bg-hover px-4 text-[15px] font-semibold tabular-nums">×1.00</span>
        )}
      </div>
      {CYCLES.map((c) => {
        const f = data.cycleFactors[String(c.key)] ?? 1;
        return (
          <div key={c.key} className="flex shrink-0 flex-col items-start gap-[5px]">
            <span className="font-mono text-[11px] text-muted">{c.label.toUpperCase()}</span>
            {admin ? (
              <ServiceNumberField compact label={`Factor ${c.label}`} value={f} step={0.05} min={1} max={5} decimals={2} onCommit={(v) => save(() => setCycleFactor(c.key, v), `Factor del ${c.label} guardado.`)} />
            ) : (
              <span className="service-readonly-factor inline-flex h-[34px] min-w-[112px] items-center justify-center rounded-full border bg-hover px-4 text-[15px] font-semibold tabular-nums">×{f.toFixed(2)}</span>
            )}
          </div>
        );
      })}
    </section>
  );
}

function CycleChip({ mode }: { mode: "fijo" | "ciclo" }) {
  return mode === "ciclo" ? (
    <span className="service-cycle-chip inline-flex h-8 w-fit items-center rounded-lg border border-border-strong bg-line px-3 text-[15px] font-bold text-fg">×C</span>
  ) : (
    <span className="service-cycle-chip inline-flex h-8 w-fit items-center rounded-lg border border-border-strong px-3 text-[14px] font-bold text-fg-2">FIJO</span>
  );
}

function CustomPanel({ cat, customs, admin, onAdd }: { cat: ServiceCategory; customs: CustomRequest[]; admin: boolean; onAdd: (c: CustomRequest) => void }) {
  const it = cat.items[0];
  const steps = [
    ["Se describe", "Al registrar el trabajo se escribe qué pide el cliente con todo el detalle."],
    ["Precio a mano", "Quien registra escribe el precio que acordó con el admin. No lleva factor por ciclo."],
    ["Recargo igual", "La urgencia suma su recargo como en cualquier ítem. Si el trabajo solo tiene personalizados, el código empieza con OT."],
  ];
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="flex items-baseline justify-between gap-3 border-b border-line px-4 py-3">
        <div className="flex items-baseline gap-2.5">
          <span className="font-mono text-[13px] font-medium">{cat.code}</span>
          <span className="text-[15px] font-medium">{cat.name}</span>
          <span className="text-[12.5px] text-faint">lo que no está en el tarifario</span>
        </div>
        <span className="font-mono text-[11px] text-faint">siempre al final</span>
      </div>
      <div className="m-4 grid gap-6 rounded-lg border border-dashed p-4 md:grid-cols-3">
        {steps.map(([t, d], i) => (
          <div key={t}>
            <p className="font-mono text-[11px] font-medium">
              {i + 1} · {t}
            </p>
            <p className="mt-2 text-[13px] !leading-[1.5] text-muted">{d}</p>
          </div>
        ))}
      </div>
      <div className={cn("grid h-[34px] items-center gap-3 border-y border-line px-4 font-mono text-[11px] text-faint", COLS)}>
        <span>código</span>
        <span>trabajo</span>
        <span>se cobra</span>
        <span>horas</span>
        <span>ciclo</span>
        <span className="text-right">precio base</span>
      </div>
      {it && (
        <div className={cn("grid min-h-[50px] items-center gap-3 px-4", COLS)}>
          <span className="font-mono text-xs text-muted">{it.code}</span>
          <span className="truncate text-[13.5px]">
            {it.name} <span className="text-[12.5px] text-faint">· se describe en cada trabajo</span>
          </span>
          <span className="text-[12.5px] text-muted">{it.unit}</span>
          <span className="text-xs text-muted">a mano</span>
          <span>
            <CycleChip mode="fijo" />
          </span>
          <span className="flex justify-end">
            <span className="inline-flex h-8 w-[104px] items-center justify-center rounded-md border border-dashed text-[13px] text-muted">a mano</span>
          </span>
        </div>
      )}
      <div className="px-4 pt-4 pb-5">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-sm font-medium">Pedidos personalizados recientes</h3>
          <span className="text-xs text-faint">{admin ? "Si algo se repite, pásalo al tarifario con su precio." : "Para ver cuánto se cobró antes por algo parecido."}</span>
        </div>
        {customs.length === 0 && <p className="border-t border-line py-6 text-center text-[13px] text-muted">Todavía no se registró ningún pedido personalizado.</p>}
        {customs.map((c) => (
          <div key={c.key} className="grid grid-cols-[minmax(0,1fr)_auto_auto_auto] items-center gap-x-5 border-t border-line py-2.5">
            <div className="min-w-0">
              <p className="truncate text-sm">{c.text}</p>
              <p className="mt-0.5 font-mono text-[11px] text-faint">
                {c.jobCode} · {c.clientName}
              </p>
            </div>
            <span className={cn("font-mono text-xs", c.times > 2 ? "text-warning" : "text-muted")}>
              se pidió {c.times} {c.times === 1 ? "vez" : "veces"}
            </span>
            <span className="w-[86px] text-right font-mono text-sm">S/ {money2(c.price)}</span>
            {admin ? (
              <button onClick={() => onAdd(c)} className="press inline-flex h-8 items-center gap-1.5 rounded-md border bg-surface px-3 text-[13px] font-medium">
                <Plus className="size-3.5" /> Agregar al tarifario
              </button>
            ) : (
              <span />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------- Nuevo ítem ---------- */

function InlineServiceItem({ category, cols, onCancel }: { category: ServiceCategory; cols: string; onCancel: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [name, setName] = useState("");
  const [includes, setIncludes] = useState("");
  const [unit, setUnit] = useState("por plano");
  const [hours, setHours] = useState("0");
  const [price, setPrice] = useState("0");
  const [mode, setMode] = useState("fijo");
  const [error, setError] = useState("");
  const field = "h-9 min-w-0 w-full rounded-lg border bg-bg px-3 text-[14px] outline-none focus:border-muted";
  return <form aria-label="Agregar ítem a la categoría" onSubmit={(event) => {
    event.preventDefault();
    start(async () => {
      const result = await createServiceItem({ categoryId: category.id, name, includes, unit, hours: Number(hours) || null, basePrice: Number(price), pricingMode: mode as "fijo" | "ciclo" });
      if (!result.ok) { setError(result.error ?? "No se pudo guardar."); return; }
      toast.success(`${result.data?.code} agregado.`);
      router.refresh();
      onCancel();
    });
  }} className="border-b border-line bg-hover/40 px-5 py-3">
    <fieldset disabled={pending} className={cn("grid items-start gap-3 disabled:opacity-60", cols)}>
      <span /><span className="pt-2 text-[12px] text-muted">Auto</span>
      <span className="flex min-w-0 flex-col gap-2">
        <input autoFocus required minLength={3} maxLength={160} aria-label="Nombre del nuevo servicio" placeholder="Nombre del servicio" value={name} onChange={(e) => setName(e.target.value)} className={field} />
        <input maxLength={300} aria-label="Qué incluye" placeholder="Qué incluye (opcional)" value={includes} onChange={(e) => setIncludes(e.target.value)} className={field} />
      </span>
      <span className="pt-2 font-mono text-[13px] text-muted">{category.code}</span>
      <input required minLength={2} maxLength={40} aria-label="Se cobra" value={unit} onChange={(e) => setUnit(e.target.value)} className={field} />
      <input type="number" min="0" max="1000" step="0.5" required aria-label="Horas aproximadas" value={hours} onChange={(e) => setHours(e.target.value)} className={field} />
      <Dropdown escapeClipping className="service-cycle-select [&>button]:h-9 [&>button]:px-3" label="Ciclo del nuevo ítem" value={mode} onChange={setMode} placeholder="Ciclo" options={[{value: "fijo", label: "Fijo"}, {value: "ciclo", label: "×C"}]} />
      <input type="number" min="0" max="100000" step="0.01" required aria-label="Precio base en soles" value={price} onChange={(e) => setPrice(e.target.value)} className={field} />
      <span className="flex gap-1">
        <button type="submit" aria-label="Guardar nuevo ítem" title="Guardar ítem" className="grid size-9 shrink-0 place-items-center rounded-lg border text-success"><Check className="size-4" /></button>
        <button type="button" onClick={onCancel} aria-label="Cancelar nuevo ítem" title="Cancelar" className="grid size-9 shrink-0 place-items-center rounded-lg border text-muted"><X className="size-4" /></button>
      </span>
    </fieldset>
    {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
  </form>;
}

const UNITS = ["por plano", "por nivel", "por lámina", "por corte", "por trabajo"];

function NewItemSheet({ init, categories, factor7, onDone }: { init: { name?: string; price?: number; categoryId?: string }; categories: ServiceCategory[]; factor7: number; onDone: () => void }) {
  // Cómo se cobra en todo el tarifario, para sugerir y no repetir al escribir «Otro…» (Mark, 28/11).
  const known = [...new Set(categories.flatMap((c) => c.items.map((i) => i.unit)))].sort((a, b) => a.localeCompare(b, "es"));
  const router = useRouter();
  const [pending, start] = useTransition();
  const [categoryId, setCategoryId] = useState(init.categoryId ?? categories[0]?.id);
  const [name, setName] = useState(init.name ?? "");
  const [includes, setIncludes] = useState("");
  const [unit, setUnit] = useState("por plano");
  const [other, setOther] = useState(false);
  const [price, setPrice] = useState(init.price ?? 50);
  const [hours, setHours] = useState(2.5);
  const [mode, setMode] = useState<"ciclo" | "fijo">(init.price != null ? "fijo" : "ciclo");
  const cat = categories.find((c) => c.id === categoryId);
  const nextCode = cat ? `${cat.code}-${String(cat.items.reduce((m, i) => Math.max(m, Number(i.code.split("-")[1]) || 0), 0) + 1).padStart(2, "0")}` : "—";
  // Si lo escrito ya existe (sin importar mayúsculas o tildes), se guarda igual al que ya está.
  const finalUnit = known.find((u) => normalizeText(u) === normalizeText(unit.trim())) ?? unit.trim();
  const at7 = mode === "ciclo" ? price * factor7 : price;

  const submit = () =>
    start(async () => {
      const r = await createServiceItem({ categoryId: categoryId!, name, includes, unit: finalUnit, basePrice: price, hours: hours || null, pricingMode: mode });
      if (!r.ok) return void toast.error(r.error);
      toast.success(`${r.data?.code} ya está en el tarifario.`);
      router.refresh();
      onDone();
    });

  // Rediseño de Mark (28/11): ventana flotante centrada con tres bloques.
  const submitChecked = () => {
    if (name.trim().length < 3) return flashField("svcName", "Escribe el nombre del servicio");
    if (unit.trim().length < 4) return flashField("svcUnit", "Elige cómo se cobra");
    submit();
  };
  const field = "h-11 w-full rounded-lg border bg-bg/60 px-3.5 text-[15px] outline-none placeholder:text-faint focus:border-muted";
  const req = <span className="text-danger">*</span>;
  const box = "rounded-xl border bg-surface p-4";
  const head = (icon: ReactNode, t: string) => (
    <p className="mb-3 flex items-center gap-3 text-[16px] font-semibold">
      <span className="text-fg-2 [&>svg]:size-5">{icon}</span>
      {t}
    </p>
  );
  const small = (t: ReactNode, aside?: ReactNode) => (
    <span className="mb-1.5 flex items-center justify-between text-[14px] text-fg-2">
      <span>{t}</span>
      {aside && <span className="text-[13px] text-muted">{aside}</span>}
    </span>
  );
  const pickCls = (on: boolean) => cn("press h-10 rounded-lg border px-3.5 text-[14px] transition-colors", on ? "border-warning bg-warning/10 font-medium text-fg" : "bg-bg/40 text-fg-2 hover-fine:hover:border-border-strong");

  return (
    <D.Portal>
      <D.Overlay className="overlay fixed inset-0 z-50 bg-scrim backdrop-blur-[3px]" />
      <JobDialogSurface
        aria-describedby={undefined}
        className="services-dialog modal fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-24px)] w-[calc(100vw-24px)] max-w-[920px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border bg-side shadow-[0_30px_80px_rgba(0,0,0,0.5)] focus:outline-none [&_*]:leading-[normal]"
      >
        <header className="flex items-center justify-between gap-4 border-b border-line px-6 py-5">
          <div className="flex items-center gap-4">
            <span className="grid size-[52px] shrink-0 place-items-center rounded-xl border bg-surface">
              <Box className="size-6 text-fg-2" strokeWidth={1.6} />
            </span>
            <div>
              <D.Title className="text-[24px] font-semibold tracking-[-0.02em]">Nuevo servicio</D.Title>
              <p className="mt-1 text-[15px] text-muted">Registra un servicio en el catálogo del estudio.</p>
            </div>
          </div>
          <D.Close aria-label="Cerrar" className="press grid size-10 place-items-center rounded-lg text-muted hover-fine:hover:text-fg">
            <X className="size-5" />
          </D.Close>
        </header>

        <form onSubmit={(e) => (e.preventDefault(), submitChecked())} className="scroll-thin flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 py-5 [&>*]:shrink-0">
          <div className={box}>
            {head(<Info />, "Información general")}
            <div className="grid gap-4 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
              <div>
                {small(<>Categoría {req}</>)}
                <Dropdown className="[&>button]:h-11" label="Categoría" value={categoryId ?? ""} onChange={setCategoryId} placeholder="Elige la categoría" options={categories.map((c) => ({ value: c.id, label: `${c.code} · ${c.name}` }))} />
              </div>
              <div>
                {small("Código")}
                <span className={cn(field, "flex items-center justify-between font-mono")}>
                  {nextCode}
                  <span className="rounded-md border px-2 py-0.5 font-sans text-[12.5px] text-muted">Automático</span>
                </span>
              </div>
            </div>
            <label className="mt-4 block">
              {small(<>Nombre {req}</>)}
              <input data-field="svcName" value={name} onChange={(e) => setName(e.target.value)} autoFocus placeholder="Ej. Plano de detalles de baño" className={field} />
            </label>
            <label className="mt-4 block">
              {small("Qué incluye", "Opcional")}
              <input value={includes} onChange={(e) => setIncludes(e.target.value)} placeholder="Ej. Planta, cortes y enchapes a escala 1:25" className={field} />
            </label>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className={box} data-field="svcUnit">
              {head(<Box />, "Cobro del trabajo")}
              {small(<>Se cobra {req}</>)}
              <div className="flex flex-wrap gap-2">
                {UNITS.map((u) => (
                  <button key={u} type="button" onClick={() => (setUnit(u), setOther(false))} className={pickCls(unit === u && !other)}>
                    {u.charAt(0).toUpperCase() + u.slice(1)}
                  </button>
                ))}
                {other ? (
                  <input value={unit} onChange={(e) => setUnit(e.target.value)} autoFocus aria-label="Cómo se cobra" className="h-10 w-40 rounded-lg border border-warning bg-bg/60 px-3 text-[14px] outline-none" />
                ) : (
                  <button type="button" onClick={() => (setOther(true), setUnit("por "))} className={pickCls(false)}>
                    Otro…
                  </button>
                )}
              </div>
              {other && (() => {
                const t = normalizeText(unit.replace(/^por\s*/i, ""));
                const same = known.find((u) => normalizeText(u) === normalizeText(unit.trim()));
                const near = known.filter((u) => !UNITS.includes(u) && (!t || normalizeText(u).includes(t))).slice(0, 8);
                return (
                  <div className="mt-3">
                    {same ? (
                      <p className="text-[13px] text-success">«{same}» ya existe: se usará el mismo.</p>
                    ) : (
                      <p className="text-[13px] text-muted">{near.length ? "Ya existen en el tarifario, elige uno si es lo mismo:" : "Es nuevo: no hay otro parecido en el tarifario."}</p>
                    )}
                    {!same && near.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {near.map((u) => (
                          <button key={u} type="button" onClick={() => setUnit(u)} className="press h-8 rounded-md border bg-bg/40 px-2.5 text-[13px] text-fg-2 hover-fine:hover:border-warning hover-fine:hover:text-fg">
                            {u}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
            <div className={box}>
              {head(<Tag />, "Tarifas y estimaciones")}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  {small(<>Precio base {req}</>)}
                  <StepBox label="Precio base" value={price} step={1} prefix="S/" decimals={2} minWidth={100} delay={0} onCommit={setPrice} />
                </div>
                <div>
                  {small(<>Horas estimadas {req}</>)}
                  <StepBox label="Horas estimadas" value={hours} step={0.5} decimals={1} icon={<Clock className="size-3.5" />} unit="h" minWidth={90} delay={0} onCommit={setHours} />
                </div>
              </div>
            </div>
          </div>

          <div className={box}>
            {head(<BarChart3 />, "Ciclo de la carrera")}
            <div className="grid items-center gap-4 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
              <Segmented label="Forma de cálculo" value={mode} onChange={setMode} className="w-full" options={[{ value: "ciclo", label: "Por ciclo" }, { value: "fijo", label: "Precio fijo" }]} />
              <span className="hidden h-10 w-px bg-line md:block" />
              <p className="flex items-start gap-2.5 text-[14px] text-fg-2">
                <Info className="mt-0.5 size-4 shrink-0 text-muted" />
                <span>
                  {mode === "ciclo" ? (
                    <>
                      En ciclo 7 costaría <b className="font-mono font-semibold text-fg">S/ {money2(at7)}</b> (×{factor7.toFixed(2)}).
                    </>
                  ) : (
                    <>
                      En cualquier ciclo cuesta <b className="font-mono font-semibold text-fg">S/ {money2(price)}</b>.
                    </>
                  )}
                  {hours > 0 && (
                    <>
                      {" "}
                      Sale <b className="font-mono font-semibold text-fg">S/ {money(Math.round(price / hours))}</b> por hora.
                    </>
                  )}
                </span>
              </p>
            </div>
          </div>
          <button type="submit" hidden />
        </form>

        <footer className="flex justify-end gap-3 border-t border-line px-6 py-4">
          <button type="button" onClick={onDone} className="press h-12 rounded-lg border bg-surface px-6 text-[16px] font-medium">
            Cancelar
          </button>
          <button type="button" onClick={submitChecked} disabled={pending} className="press inline-flex h-12 items-center gap-2.5 rounded-lg bg-primary px-6 text-[16px] font-semibold text-on-primary disabled:opacity-50">
            <Plus className="size-5" /> {pending ? "Guardando…" : "Crear servicio"}
          </button>
        </footer>
      </JobDialogSurface>
    </D.Portal>
  );
}

