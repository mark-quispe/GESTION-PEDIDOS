"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Download, FileSpreadsheet, UploadCloud } from "lucide-react";
import { toast } from "sonner";
import { applyImport, countForExport, exportToSheets, previewImport, type ImportPreview } from "@/actions/data";
import { monthStart } from "@/lib/dates";
import { DatePicker } from "@/components/ui/date-picker";
import { DialogContent, DialogRoot } from "@/components/ui/dialog";
import { Segmented } from "@/components/ui/segmented";
import { openPicker, type PickerDoc } from "./google-picker";
import "./design-page.css";
import "./data-skin.css";
import "./data-workspace.css";
import { BraveNotice } from "./brave-notice";

export type Counts = { clientes: number; trabajos: number; pagos: number };
type Preset = "mes" | "ano" | "todo";
type Options = { connected: boolean; close: () => void; demo: boolean };
const tables = ["clientes", "trabajos", "pagos"] as const;

function DriveSetup({ close }: { close: () => void }) {
  return <Link href="/datos?tab=drive" scroll={false} onNavigate={close}>Configurar Google Drive</Link>;
}

export function ExportDialog({ today, initial, connected, demo, close }: Options & { today: string; initial: Counts }) {
  const [saving, save] = useTransition();
  const [updating, update] = useTransition();
  const [selected, setSelected] = useState({ clientes: true, trabajos: true, pagos: true });
  const [preset, setPreset] = useState<Preset | null>("mes");
  const [from, setFrom] = useState(monthStart(today));
  const [to, setTo] = useState(today);
  const [counts, setCounts] = useState<Counts | null>(initial);
  const [calendar, setCalendar] = useState<string | null>(null);
  const request = useRef(0);
  const chosen = tables.filter((key) => selected[key]);
  const query = new URLSearchParams({ tablas: chosen.join(","), ...(from && { desde: from }), ...(to && { hasta: to }) });
  const disabled = demo || saving || updating || !chosen.length;

  function period(start: string, end: string, choice: Preset | null = null) {
    setPreset(choice);
    setFrom(start);
    setTo(end);
    const id = ++request.current;
    update(async () => {
      try {
        const r = await countForExport({ from: start, to: end });
        if (id === request.current) setCounts(r.ok ? r.data ?? null : null);
      } catch {
        if (id === request.current) setCounts(null);
      }
    });
  }

  function sheets() {
    save(async () => {
      try {
        const r = await exportToSheets({ from, to, ...selected });
        if (!r.ok) return void toast.error(r.error);
        const link = r.data?.link;
        toast.success("Hoja creada en Google Sheets · " + r.data?.name, link ? {
          action: { label: "Abrir", onClick: () => window.open(link, "_blank", "noopener") },
        } : undefined);
        close();
      } catch {
        toast.error("No se pudo confirmar la exportación. Revisa la carpeta de Drive.");
      }
    });
  }

  return (
    <DialogRoot open onOpenChange={(open) => { if (!open && !saving) close(); }}>
      <DialogContent title="Exportar datos" className="design-page dt-modal dt-export" hideClose={saving}
        footer={
          <>
            <button type="button" className="data-button fog-button" disabled={disabled || !connected} onClick={sheets}>
              <FileSpreadsheet size={16} /> {saving ? "Guardando…" : "Guardar en Google Sheets"}
            </button>
            <a href={disabled ? undefined : "/api/export?" + query} aria-disabled={disabled} className="data-button">
              <Download size={16} /> Descargar Excel
            </a>
          </>
        }>
        <fieldset disabled={saving || demo}>
          <legend>Periodo</legend>
          <Segmented<Preset> label="Periodo" value={preset} onChange={(choice) => period(
            choice === "mes" ? monthStart(today) : choice === "ano" ? today.slice(0, 4) + "-01-01" : "",
            choice === "todo" ? "" : today, choice
          )} options={[
            { value: "mes", label: "Este mes" }, { value: "ano", label: "Este año" }, { value: "todo", label: "Todo" },
          ]} />
          {preset !== "todo" && (
            <div className="dt-range">
              {["Desde", "Hasta"].map((label) => (
                <div key={label}>
                  <span>{label}</span>
                  <DatePicker label={label} value={label === "Desde" ? from : to} today={today}
                    max={label === "Desde" ? to : today} min={label === "Hasta" ? from : undefined}
                    open={calendar === label}
                    onOpenChange={(open) => setCalendar(open ? label : null)}
                    onChange={(date) => period(label === "Desde" ? date : from, label === "Hasta" ? date : to)} />
                </div>
              ))}
            </div>
          )}
        </fieldset>
        <fieldset className="dt-tables" disabled={saving || demo}>
          <legend>Registros</legend>
          {tables.map((key) => (
            <label key={key}>
              <input className="sr-only" type="checkbox" checked={selected[key]}
                onChange={() => setSelected((current) => ({ ...current, [key]: !current[key] }))} />
              <span>{selected[key] && <Check size={13} strokeWidth={3} />}</span>
              {key}
              <strong>{updating ? "…" : counts?.[key] ?? "—"}</strong>
            </label>
          ))}
        </fieldset>
        <p className="dt-note" role="status">
          {demo ? "Exportación desactivada en la demo." : !chosen.length ? "Selecciona al menos una categoría."
            : !counts ? "No se pudo actualizar el recuento." : !connected ? <>Para guardar en Google Sheets, completa la conexión. <DriveSetup close={close} /></>
              : "El archivo incluirá una hoja por categoría."}
        </p>
      </DialogContent>
    </DialogRoot>
  );
}

type Mode = "planilla" | "contingencia";
type Source = File | PickerDoc | "shared";

function makeForm(mode: Mode, source: Source) {
  const data = new FormData();
  data.set("mode", mode);
  if (source === "shared") data.set("shared", "1");
  else if (source instanceof File) data.set("file", source);
  else {
    data.set("driveFileId", source.id);
    data.set("fileName", source.name);
  }
  return data;
}

/** restore: un respaldo de «Actividad reciente», ya elegido; se revisa igual que cualquier hoja antes de importarlo. */
export function ImportDialog({ mode, shared, connected, demo, close, restore }: Options & { mode: Mode; shared: boolean; restore?: { id: string; name: string } }) {
  const router = useRouter();
  const contingency = mode === "contingencia";
  const [pending, start] = useTransition();
  const [picking, setPicking] = useState(false);
  const [review, setReview] = useState<{ source: Source; preview: ImportPreview } | null>(null);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const preview = review?.preview;

  const [legacy, setLegacy] = useState(false);
  const direct = shared && !legacy;
  const [reading, setReading] = useState(shared && connected);
  useEffect(() => {
    if (!shared || !connected || demo) return;
    let cancelled = false;
    const initial = window.setTimeout(() => {
      previewImport(makeForm("contingencia", "shared")).then(result => {
        if (cancelled) return;
        if (!result.ok) setError(result.error);
        else if (result.data) setReview({ source: "shared", preview: result.data });
      }).catch(() => {
        if (!cancelled) setError("No se pudo leer la hoja compartida.");
      }).finally(() => { if (!cancelled) setReading(false); });
    }, 0);
    return () => { cancelled = true; window.clearTimeout(initial); };
  }, [shared, connected, demo]);

  const restoreId = restore?.id;
  const restoreName = restore?.name;
  useEffect(() => {
    if (!restoreId || !restoreName || demo) return;
    const initial = window.setTimeout(() => inspect({ id: restoreId, name: restoreName, mimeType: "application/vnd.google-apps.spreadsheet" }), 0);
    return () => window.clearTimeout(initial);
    // inspect cambia en cada render; basta con leer el respaldo una vez.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restoreId, restoreName, demo]);

  function inspect(source: Source) {
    if (demo || pending) return;
    if (source instanceof File && (!/\.xlsx$/i.test(source.name) || !source.size || source.size > 4 * 1024 * 1024)) {
      setError("Elige un archivo .xlsx con contenido y de hasta 4 MB.");
      return;
    }
    setError("");
    start(async () => {
      try {
        const result = await previewImport(makeForm(mode, source));
        if (!result.ok) return setError(result.error);
        if (result.data) setReview({ source, preview: result.data });
      } catch {
        setError("No se pudo leer la planilla. Revisa el archivo e inténtalo de nuevo.");
      }
    });
  }

  async function pick() {
    setPicking(true);
    setError("");
    try {
      const doc = await openPicker("spreadsheet", contingency ? "Elige la copia de contingencia" : "Elige la hoja para importar");
      if (doc) inspect(doc);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo abrir Google Drive.");
    } finally {
      setPicking(false);
    }
  }

  function confirm() {
    if (!review || pending || demo || !review.preview.valid || review.preview.alreadyImported) return;
    setError("");
    start(async () => {
      try {
        const form = makeForm(mode, review.source);
        form.set("revision", review.preview.revision);
        const result = await applyImport(form);
        if (!result.ok) return setError(result.error);
        const d = result.data!;
        toast.success(`Importación completada · ${d.clientes} clientes, ${d.trabajos} trabajos y ${d.pagos} pagos.` +
          (d.estados ? ` Cambios de estado · ${d.estados}.` : ""));
        close();
        router.refresh();
      } catch {
        setError("No se pudo confirmar la importación. Revisa el historial antes de reintentar.");
      }
    });
  }

  // El selector de Google recibe el foco en su propio iframe fuera del portal.
  return (
    <DialogRoot open={!picking} onOpenChange={(open) => { if (!open && !pending && !picking) close(); }}>
      <DialogContent
        className={"design-page dt-modal " + (preview ? "dt-preview" : "dt-import")}
        title={preview ? (restore ? "Restaurar respaldo" : "Vista previa") : contingency ? "Importar cambios de contingencia" : restore ? "Restaurar respaldo" : "Importar datos"}
        hideClose={pending}
        footer={preview ? (
          <>
            {preview.shared
              ? <button className="data-button" disabled={pending} onClick={() => inspect("shared")}>Actualizar</button>
              : <button className="data-button" disabled={pending} onClick={() => { setReview(null); setError(""); }}>Cambiar archivo</button>}
            <button className="data-button fog-button" disabled={pending || preview.alreadyImported || !preview.valid} onClick={confirm}>
              {pending ? "Importando…" : `Importar ${preview.valid} ${preview.valid === 1 ? "fila" : "filas"}`}
            </button>
          </>
        ) : null}>
        {preview ? (
          <div className="dt-review">
            <strong>{preview.fileName}</strong>
            {restore && <p>Revisa qué se carga desde esta copia. Nada cambia hasta que confirmes.</p>}
            <p role="status">{preview.alreadyImported ? "Esta planilla ya se importó. Elige otra para evitar duplicados."
              : preview.shared && !preview.items.length ? "Todo al día. No hay cambios pendientes."
              : !preview.items.length ? "No se encontraron filas con datos."
              : `${preview.valid} para importar · ${preview.errors} con errores · ${preview.items.length - preview.valid - preview.errors} sin cambios`}</p>
            {preview.shared && preview.previous > 0 && <p>Ya importadas · {preview.previous} filas. Se conservarán en la hoja.</p>}
            {!!preview.errors && <p>Las filas con errores se omitirán.{preview.shared && " Corrígelas en la hoja y vuelve a revisar."}</p>}
            {preview.items.map((item, i) => (
              <div key={i}>
                <small>{item.sheet} {item.line > 0 && "· " + item.line}</small>
                <span>{item.label}</span>
                <span className={item.error ? "text-danger" : "text-muted"}>{item.error ?? item.action}</span>
              </div>
            ))}
          </div>
        ) : restore && !error ? (
          <p role="status">Leyendo {restore.name}…</p>
        ) : direct ? (
          <>
            <p role="status">{reading || pending ? "Leyendo la hoja compartida…" : "Revisa las filas pendientes antes de incorporarlas."}</p>
            {!reading && connected && <button type="button" className="data-button fog-button" disabled={pending} onClick={() => inspect("shared")}>Volver a leer</button>}
            {!connected && <p className="dt-note">Revisa la conexión a Drive. <DriveSetup close={close} /></p>}
          </>
        ) : (
          <>
            <p>{contingency ? "Elige una copia anterior. Comprueba que sus registros no se hayan importado desde la hoja compartida."
              : "Elige una hoja de Google Sheets en Drive. Podrás revisar los clientes, trabajos y pagos antes de importarlos."}</p>
            <button type="button" className="data-button fog-button dt-sheets" disabled={!connected || pending || demo} onClick={pick}>
              <FileSpreadsheet size={18} /> Elegir hoja de Google Sheets
            </button>
            {connected && !demo && <BraveNotice />}
            {(demo || !connected) && <p className="dt-note">{demo ? "Importación desactivada en la demo." : <>Para importar desde Google Sheets, completa la conexión. <DriveSetup close={close} /></>}</p>}
            <button type="button" className="dt-drop" disabled={pending || demo} data-dragging={dragging}
              onClick={() => input.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                if (e.dataTransfer.files.length === 1) inspect(e.dataTransfer.files[0]);
                else setError("Elige un archivo a la vez.");
              }}>
              <UploadCloud size={20} strokeWidth={1.6} />
              <strong>{pending ? "Revisando planilla…" : "Elegir o arrastrar un Excel local"}</strong>
              <span>.xlsx · Hasta 4 MB</span>
            </button>
            <input ref={input} type="file" hidden accept=".xlsx" onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) inspect(file);
            }} />
            {!contingency && <a href={demo ? undefined : "/api/plantilla"} aria-disabled={demo} className="dt-template"><Download size={15} /> Descargar plantilla de Excel</a>}
          </>
        )}
        {direct && !reading && <button type="button" className="dt-template" disabled={pending} onClick={() => {
          setLegacy(true); setReview(null); setError("");
        }}>Importar una copia anterior</button>}
        {error && <p className="dt-alert" role="alert">{error}</p>}
      </DialogContent>
    </DialogRoot>
  );
}
