"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDownWideNarrow, ArrowUpNarrowWide, Banknote, ContactRound, FileText,
  Inbox, Layers, RotateCcw, Search, SearchX, UserRound, X,
} from "lucide-react";
import { toast } from "sonner";
import { restoreRecord } from "@/actions/admin";
import { DialogClose, DialogContent, DialogRoot, DialogTrigger } from "@/components/ui/dialog";
import type { DeletedRow } from "@/lib/queries/deleted";
import { normalizeText } from "@/lib/domain";
import { addDays, dayKey, dayMonth, timeLima, todayLima } from "@/lib/dates";
import { useEntryStagger } from "@/lib/use-entry-stagger";
import { useHoverPriority } from "@/lib/use-hover-priority";
import { DesignPage } from "./design-page";
import "./deleted-board.css";

const kinds = {
  trabajo: {
    name: "Trabajo", plural: "Trabajos", icon: FileText,
    effect: "El trabajo volverá con sus pagos y su carpeta de Drive. Si también se eliminó al cliente, se restaurará su ficha.",
  },
  pago: {
    name: "Pago", plural: "Pagos", icon: Banknote,
    effect: "El movimiento volverá a figurar en los pagos del trabajo y se recalculará el saldo pendiente.",
  },
  cliente: {
    name: "Cliente", plural: "Clientes", icon: ContactRound,
    effect: "La ficha volverá a Clientes con sus datos de contacto. Sus trabajos se conservarán tal como están.",
  },
  usuario: {
    name: "Persona", plural: "Personas", icon: UserRound,
    effect: "La persona volverá a la lista de Accesos. Para que pueda entrar al sistema, tendrás que darle acceso por separado.",
  },
};
const filters = { todos: { plural: "Todos", icon: Layers }, ...kinds };
type Filter = keyof typeof filters;
const filterKeys = Object.keys(filters) as Filter[];

function dateLabel(iso: string) {
  const day = dayKey(iso);
  const today = todayLima();
  if (day === today) return "Hoy";
  if (day === addDays(today, -1)) return "Ayer";
  return dayMonth(iso) + (day.slice(0, 4) === today.slice(0, 4) ? "" : " " + day.slice(0, 4));
}

function RecordName({ row }: { row: DeletedRow }) {
  const { icon: Icon, name } = kinds[row.kind];
  return (
    <span className="del-record">
      <span className="del-icon"><Icon size={19} /></span>
      <span>
        <span className="del-title"><strong>{row.title}</strong> <small>{name}</small></span>
        <span className="del-sub">{row.sub}</span>
      </span>
    </span>
  );
}

function DeletedItem({ row, onRestored }: { row: DeletedRow; onRestored: () => void }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const kind = kinds[row.kind];
  const restore = () => start(async () => {
    setError("");
    try {
      const result = await restoreRecord(row.kind, row.id);
      if (!result.ok) {
        setError(result.error);
        return;
      }
    } catch {
      setError("No se pudo confirmar la restauración. Actualiza la página y vuelve a intentarlo.");
      return;
    }
    setOpen(false);
    toast.success(row.kind === "usuario"
      ? row.title + " volvió a Accesos sin permiso para entrar."
      : kind.name + " " + row.title + " restaurado.");
    onRestored();
  });

  return (
    <li>
      <DialogRoot open={open} onOpenChange={(next) => {
        if (pending) return;
        if (next) setError("");
        setOpen(next);
      }}>
        <DialogTrigger asChild>
          <button type="button" className="del-row">
            <RecordName row={row} />
            <span className="del-reason">
              {row.reason && <span className="del-caption">Motivo</span>}
              {row.reason || <span className="del-muted">Sin motivo registrado</span>}
            </span>
            <span className="del-actor">
              <span className="del-caption">Eliminado por</span>
              <span>{row.by || "Sin identificar"}</span>
              <time dateTime={row.at}>{dateLabel(row.at)} · {timeLima(row.at)}</time>
            </span>
            <span className="del-action"><RotateCcw size={15} /> Restaurar</span>
          </button>
        </DialogTrigger>
        <DialogContent
          title={"Restaurar " + kind.name.toLowerCase()}
          className="del-dialog"
          hideClose={pending}
          footer={
            <>
              <DialogClose disabled={pending}>Cancelar</DialogClose>
              <button type="button" className="fog-button" onClick={restore} disabled={pending}>
                <RotateCcw size={16} /> {pending ? "Restaurando…" : "Restaurar"}
              </button>
            </>
          }
        >
          <RecordName row={row} />
          <p className="del-effect">{kind.effect}</p>
          <dl>
            <div><dt>Eliminado por</dt><dd>{row.by || "Sin identificar"}</dd></div>
            <div><dt>Fecha</dt><dd>{dayMonth(row.at)} {dayKey(row.at).slice(0, 4)} · {timeLima(row.at)}</dd></div>
            <div><dt>Motivo</dt><dd>{row.reason || "Sin motivo registrado"}</dd></div>
          </dl>
          {error && <p role="alert">{error}</p>}
        </DialogContent>
      </DialogRoot>
    </li>
  );
}

export function DeletedBoard({ rows }: { rows: DeletedRow[] }) {
  const router = useRouter();
  const root = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<Filter>("todos");
  const [q, setQ] = useState("");
  const [oldest, setOldest] = useState(false);
  useHoverPriority(root, ".del-row, .del-filter");
  useEntryStagger(root, ".design-card, .del-list li", ".design-card");

  const term = normalizeText(q);
  const matches = term ? rows.filter((r) =>
    normalizeText([r.search, r.title, r.sub, r.reason, r.by].join(" ")).includes(term)
  ) : rows;
  const counts: Record<Filter, number> = {
    todos: matches.length, trabajo: 0, pago: 0, cliente: 0, usuario: 0,
  };
  for (const row of matches) counts[row.kind]++;
  const shown = matches.filter((r) => tab === "todos" || r.kind === tab);
  if (oldest) shown.reverse();
  const SortIcon = oldest ? ArrowUpNarrowWide : ArrowDownWideNarrow;
  const EmptyIcon = term ? SearchX : Inbox;

  function clearSearch() {
    setQ("");
    search.current?.focus();
  }

  return (
    <div ref={root} className="del-board">
      <DesignPage
        title="Eliminados"
        description="Revisa qué se eliminó y recupera los registros que necesites."
        actions={
          <div className="del-search">
            <Search size={17} />
            <input ref={search} aria-label="Buscar en eliminados" placeholder="Buscar registro o motivo"
              value={q} onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Escape") clearSearch(); }} />
            {q && <button type="button" aria-label="Limpiar búsqueda" onClick={clearSearch}><X size={16} /></button>}
          </div>
        }
      >
        <div className="design-card del-filters" role="group" aria-label="Filtrar por tipo">
          {filterKeys.map((key) => {
            const { icon: Icon, plural } = filters[key];
            return (
              <button type="button" key={key} className="del-filter" aria-pressed={tab === key} onClick={() => setTab(key)}>
                <Icon size={18} />
                <span>{plural}</span>
                <strong>{counts[key]}</strong>
              </button>
            );
          })}
        </div>
        <section className="design-card del-results" aria-label="Registros eliminados">
          <header className="del-head">
            <h2 aria-live="polite">{term ? "Resultados" : "Registros"} <span>{shown.length}</span></h2>
            {shown.length > 0 && <><span>Motivo</span><span>Eliminado por</span></>}
            {shown.length > 1 && (
              <button type="button" className="del-sort" onClick={() => setOldest(!oldest)}>
                <SortIcon size={16} /> {oldest ? "Más antiguos" : "Más recientes"}
              </button>
            )}
          </header>
          {shown.length ? (
            <ul className="del-list">
              {shown.map((row) => (
                <DeletedItem key={row.kind + row.id} row={row} onRestored={() => {
                  router.refresh();
                  search.current?.focus({ preventScroll: true });
                }} />
              ))}
            </ul>
          ) : (
            <div className="del-empty">
              <EmptyIcon size={30} strokeWidth={1.5} />
              <p>{!rows.length ? "No hay registros eliminados." : term ? "No hay coincidencias." : "No hay registros de este tipo."}</p>
              {(tab !== "todos" || term) && (
                <button type="button" onClick={() => { setTab("todos"); clearSearch(); }}>Ver todos</button>
              )}
            </div>
          )}
        </section>
      </DesignPage>
    </div>
  );
}
