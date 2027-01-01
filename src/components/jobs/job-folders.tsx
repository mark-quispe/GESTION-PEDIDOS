"use client";

import { useEffect, useRef, useState, useTransition, type DragEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertCircle, Download, RotateCcw, Trash2, Upload, X } from "lucide-react";
import { trashJobFile, type UploadedFile } from "@/actions/job-files";
import { takeQueuedFiles, uploadJobFile, type JobFolderKey } from "@/components/jobs/upload-job-file";
import { Button } from "@/components/ui/button";
import { dayMonth } from "@/lib/dates";
import { cn } from "@/lib/utils";
import type { JobJSON, Me } from "@/components/jobs/types";

const FOLDERS: { key: JobFolderKey; name: string; empty: string }[] = [
  { key: "recibido", name: "Recibido", empty: "los archivos" },
  { key: "avances", name: "Avances", empty: "los archivos" },
  { key: "entrega_final", name: "Entrega final", empty: "la entrega final" },
];

type Item = {
  key: string;
  folder: JobFolderKey;
  file: File;
  pct: number;
  error: string | null;
  started?: { ticket: string; fileId: string };
};

type Row = { id: string; name: string; folder: string; webViewLink: string | null; createdAt: string; driveFileId?: string; uploadedBy?: { name: string } | null };

const ext = (name: string) => (name.includes(".") ? name.split(".").pop()!.toUpperCase().slice(0, 4) : "—");
const sizeLabel = (n: number) => (n >= 1024 ** 2 ? `${(n / 1024 ** 2).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/**
 * RF-24 y RF-25: Recibido, Avances y Entrega final con «Subir aquí» y arrastrar.
 * Cada archivo muestra su avance; si falla, queda en la lista para reintentar.
 */
export function JobFolders({ job, me, driveReady }: { job: JobJSON; me: Me; driveReady: boolean }) {
  const router = useRouter();
  const [items, setItems] = useState<Item[]>([]);
  // Lo recién subido se muestra al instante, hasta que la ficha se refresca con la lista real.
  const [added, setAdded] = useState<UploadedFile[]>([]);
  const closed = job.status === "finalizado" || job.status === "cancelado";
  const canUpload = driveReady && (!closed || me.isAdmin);

  const patch = (key: string, p: Partial<Item>) => setItems((list) => list.map((x) => (x.key === key ? { ...x, ...p } : x)));

  const run = async (item: Item) => {
    patch(item.key, { error: null, pct: item.started ? 100 : 0 });
    try {
      const saved = await uploadJobFile(job.id, item.folder, item.file, {
        started: item.started,
        onProgress: (pct) => patch(item.key, { pct }),
        onStarted: (started) => patch(item.key, { started }),
      });
      setItems((list) => list.filter((x) => x.key !== item.key));
      setAdded((list) => [...list, saved]);
      router.refresh();
    } catch (e) {
      patch(item.key, { error: e instanceof Error ? e.message : "No se pudo subir." });
    }
  };

  const add = (folder: JobFolderKey, files: File[]) => {
    if (!files.length) return;
    const next = files.map((file) => ({ key: crypto.randomUUID(), folder, file, pct: 0, error: null }));
    setItems((list) => [...list, ...next]);
    next.forEach((x) => void run(x));
  };

  // Archivos elegidos en Nuevo trabajo: se suben a Recibido al abrir la ficha.
  const took = useRef(false);
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (took.current || !driveReady) return;
    const t = setTimeout(() => {
      took.current = true;
      const queued = takeQueuedFiles(job.id);
      if (!queued.length) return;
      // Se abre Archivos para que se vea el avance.
      wrap.current?.closest("details")?.setAttribute("open", "");
      add("recibido", queued);
    }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job.id, driveReady]);

  const known = new Set(job.files.map((f) => f.id));
  const rows: Row[] = [...(job.files as Row[]), ...added.filter((f) => !known.has(f.id))];

  return (
    <div ref={wrap} className="contents">
      {FOLDERS.filter((f) => driveReady || rows.some((r) => r.folder === f.key)).map((f) => (
        <FolderSection
          key={f.key}
          folder={f}
          rows={rows.filter((r) => r.folder === f.key)}
          items={items.filter((x) => x.folder === f.key)}
          driveReady={driveReady}
          canUpload={canUpload}
          canDelete={me.isAdmin && driveReady}
          onAdd={(files) => add(f.key, files)}
          onRetry={(item) => void run(item)}
          onDismiss={(key) => setItems((list) => list.filter((x) => x.key !== key))}
          onDeleted={(id) => {
            setAdded((list) => list.filter((x) => x.id !== id));
            router.refresh();
          }}
        />
      ))}
    </div>
  );
}

function FolderSection({
  folder,
  rows,
  items,
  driveReady,
  canUpload,
  canDelete,
  onAdd,
  onRetry,
  onDismiss,
  onDeleted,
}: {
  folder: (typeof FOLDERS)[number];
  rows: Row[];
  items: Item[];
  driveReady: boolean;
  canUpload: boolean;
  canDelete: boolean;
  onAdd: (files: File[]) => void;
  onRetry: (item: Item) => void;
  onDismiss: (key: string) => void;
  onDeleted: (id: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const depth = useRef(0);

  const drag = (e: DragEvent) => {
    if (!canUpload || !e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
    if (e.type === "dragenter") depth.current += 1;
    if (e.type === "dragleave") depth.current -= 1;
    if (e.type === "drop") {
      depth.current = 0;
      onAdd([...e.dataTransfer.files]);
    }
    setOver(depth.current > 0 && e.type !== "drop");
  };

  const empty = rows.length === 0 && items.length === 0;
  return (
    <section
      onDragEnter={drag}
      onDragOver={drag}
      onDragLeave={drag}
      onDrop={drag}
      className={cn("rounded-lg transition-[box-shadow] duration-150", !driveReady && "opacity-60", over && "ring-2 ring-info/60 ring-offset-2 ring-offset-bg")}
    >
      <div className="mb-2 flex items-center justify-between gap-3">
        <h3 className="flex items-baseline gap-2 text-sm font-medium">
          {folder.name}
          <span className="font-mono text-[11px] font-normal text-muted">{rows.length}</span>
        </h3>
        {canUpload && (
          <>
            <Button size="sm" onClick={() => input.current?.click()}>
              <Upload /> Subir aquí
            </Button>
            <input
              ref={input}
              type="file"
              multiple
              hidden
              aria-label={`Subir a ${folder.name}`}
              onChange={(e) => {
                onAdd([...(e.target.files ?? [])]);
                e.target.value = "";
              }}
            />
          </>
        )}
      </div>
      {empty ? (
        <button
          type="button"
          disabled={!canUpload}
          onClick={() => input.current?.click()}
          className={cn(
            "w-full rounded-lg border border-dashed px-4 py-4 text-center text-xs transition-colors",
            over ? "border-info bg-info/5 text-fg-2" : "border-border-strong text-faint",
            canUpload && "hover-fine:hover:border-muted hover-fine:hover:text-fg-2",
          )}
        >
          {canUpload ? `Arrastra aquí ${folder.empty} o usa Subir aquí` : driveReady ? "Sin archivos" : "Sin carpeta"}
        </button>
      ) : (
        <div className={cn("overflow-hidden rounded-lg border bg-surface", over && "border-info")}>
          {rows.map((x, i) => (
            <FileRow key={x.id} row={x} first={i === 0} canDelete={canDelete} onDeleted={onDeleted} />
          ))}
          {items.map((it, i) => (
            <UploadRow key={it.key} item={it} first={rows.length === 0 && i === 0} onRetry={() => onRetry(it)} onDismiss={() => onDismiss(it.key)} />
          ))}
        </div>
      )}
    </section>
  );
}

function FileRow({ row, first, canDelete, onDeleted }: { row: Row; first: boolean; canDelete: boolean; onDeleted: (id: string) => void }) {
  const [ask, setAsk] = useState(false);
  const [pending, start] = useTransition();
  useEffect(() => {
    if (!ask) return;
    const t = setTimeout(() => setAsk(false), 4000);
    return () => clearTimeout(t);
  }, [ask]);
  const remove = () =>
    start(async () => {
      const r = await trashJobFile(row.id);
      if (!r.ok) return void toast.error(r.error);
      toast.success(`«${row.name}» está en la papelera de Drive.`);
      onDeleted(row.id);
    });
  return (
    <div className={cn("row group flex items-center gap-3 px-4 py-2 text-[13px]", !first && "border-t border-line", pending && "opacity-50")}>
      <span className="w-10 shrink-0 font-mono text-[10px] text-muted">{ext(row.name)}</span>
      <a href={row.webViewLink ?? "#"} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate hover-fine:hover:underline" title={`Abrir ${row.name} en Drive`}>
        {row.name}
      </a>
      <span className="hidden shrink-0 text-xs text-faint sm:inline">
        {row.uploadedBy?.name ?? "—"} · {dayMonth(row.createdAt)}
      </span>
      {row.driveFileId && (
        <a
          href={`https://drive.google.com/uc?export=download&id=${row.driveFileId}`}
          target="_blank"
          rel="noreferrer"
          aria-label={`Descargar ${row.name}`}
          title="Descargar"
          className="grid size-8 shrink-0 place-items-center rounded-md text-muted hover-fine:hover:bg-hover hover-fine:hover:text-fg"
        >
          <Download className="size-4" />
        </a>
      )}
      {canDelete &&
        (ask ? (
          <Button size="sm" variant="danger" disabled={pending} onClick={remove}>
            A la papelera
          </Button>
        ) : (
          <button
            type="button"
            onClick={() => setAsk(true)}
            aria-label={`Mandar ${row.name} a la papelera`}
            title="Mandar a la papelera de Drive"
            className="grid size-8 shrink-0 place-items-center rounded-md text-muted hover-fine:hover:bg-hover hover-fine:hover:text-danger"
          >
            <Trash2 className="size-4" />
          </button>
        ))}
    </div>
  );
}

function UploadRow({ item, first, onRetry, onDismiss }: { item: Item; first: boolean; onRetry: () => void; onDismiss: () => void }) {
  const failed = !!item.error;
  return (
    <div className={cn("px-4 py-2.5 text-[13px]", !first && "border-t border-line")} aria-live="polite">
      <div className="flex items-center gap-3">
        <span className="w-10 shrink-0 font-mono text-[10px] text-muted">{ext(item.file.name)}</span>
        <span className="min-w-0 flex-1 truncate">{item.file.name}</span>
        {failed ? (
          <>
            <Button size="sm" onClick={onRetry}>
              <RotateCcw /> Reintentar
            </Button>
            <button type="button" onClick={onDismiss} aria-label="Quitar de la lista" className="grid size-8 place-items-center rounded-md text-muted hover-fine:hover:bg-hover hover-fine:hover:text-fg">
              <X className="size-4" />
            </button>
          </>
        ) : (
          <span className="shrink-0 font-mono text-[11px] text-muted tabular-nums">
            {item.pct < 100 ? `${item.pct} % · ${sizeLabel(item.file.size)}` : "Guardando…"}
          </span>
        )}
      </div>
      {failed ? (
        <p className="mt-1 flex items-center gap-1.5 pl-[52px] text-xs text-danger">
          <AlertCircle className="size-3.5 shrink-0" /> {item.error}
        </p>
      ) : (
        <div className="mt-2 ml-[52px] h-1 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuenow={item.pct} aria-valuemin={0} aria-valuemax={100} aria-label={`Subiendo ${item.file.name}`}>
          <div className="h-full rounded-full bg-info transition-[width] duration-200 ease-out motion-reduce:transition-none" style={{ width: `${item.pct}%` }} />
        </div>
      )}
    </div>
  );
}
