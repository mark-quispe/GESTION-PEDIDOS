"use client";
import { Segmented } from "@/components/ui/segmented";

import { DesignPage } from "./design-page";
import { useEntryStagger } from "@/lib/use-entry-stagger";
import { useHoverPriority } from "@/lib/use-hover-priority";
import "./history-board.css";
import Link from "next/link";
import { useState, useRef, useLayoutEffect } from "react";
import {
  Check,
  Download,
  Search,
  ArrowLeftRight,
  Tags,
  Wallet,
  Trash2,
  UserRoundCheck,
  ListChecks,
  KeyRound,
  Users,
  History,
  ChevronRight,
  LockKeyhole,
  ChevronDown,
  SlidersHorizontal,
  RotateCcw,
  X,
  ArrowRight,
  Undo2,
} from "lucide-react";
import type { JobStatus } from "@/db/schema";
import type { HistoryGroup, HistoryRow } from "@/lib/queries/history";
import { STATUS_LABEL, initials, normalizeText } from "@/lib/domain";
import { addDays, dayKey, timeLima, todayLima, weekdayLong, dayLabel, dayMonth, limaInstant } from "@/lib/dates";
import { formatMoney } from "@/lib/utils";

const GROUPS: { g: HistoryGroup; label: string }[] = [
  { g: "estados", label: "Estados" },
  { g: "precios", label: "Precios" },
  { g: "pagos", label: "Pagos" },
  { g: "eliminados", label: "Eliminados" },
  { g: "tomados", label: "Tomados y soltados" },
  { g: "items", label: "Ítems hechos" },
  { g: "accesos", label: "Accesos" },
  { g: "otros", label: "Clientes y otros" },
];
type Range = "hoy" | "7d" | "mes";
const DANGER = new Set(["anular", "eliminar", "anular_pago"]);

/** Lo que va a la derecha: el cambio de valor, si lo hay. */
function change(r: HistoryRow): { from?: string; to: string; danger?: boolean } | null {
  const b = (r.before ?? {}) as Record<string, unknown>;
  const a = (r.after ?? {}) as Record<string, unknown>;
  if (typeof a.status === "string")
    return {
      from: typeof b.status === "string" ? STATUS_LABEL[b.status as JobStatus] : undefined,
      to: STATUS_LABEL[a.status as JobStatus],
      danger: a.status === "cancelado",
    };
  if (typeof a.price === "number" && typeof b.price === "number" && a.price !== b.price)
    return { from: formatMoney(b.price), to: formatMoney(a.price) };
  if (typeof a.amount === "number" && typeof b.amount === "number")
    return { from: formatMoney(b.amount), to: formatMoney(a.amount) };
  if (typeof a.basePrice === "number" && typeof b.basePrice === "number")
    return { from: formatMoney(b.basePrice), to: formatMoney(a.basePrice) };
  if (Array.isArray(a.roles) && Array.isArray(b.roles))
    return { from: b.roles.join(" + "), to: a.roles.join(" + ") };
  if (r.group === "pagos") {
    const m = r.summary.match(/S\/\s?[\d.,]+/);
    if (m) return { to: m[0] };
  }
  return null;
}

const rangeLength = { hoy: 1, "7d": 7, mes: 31 };
const groupIcons = {
  estados: ArrowLeftRight,
  precios: Tags,
  pagos: Wallet,
  eliminados: Trash2,
  tomados: UserRoundCheck,
  items: ListChecks,
  accesos: KeyRound,
  otros: Users,
};
const countLabel = (n: number) => (n === 1 ? "1 registro" : n + " registros");

function dayTitle(day: string) {
  const t = todayLima();
  const d = limaInstant(day, "12:00");
  const prefix = day === t ? "Hoy · " : day === addDays(t, -1) ? "Ayer · " : "";
  const title = prefix + weekdayLong(d) + " " + dayMonth(d);
  return title.charAt(0).toUpperCase() + title.slice(1);
}

function slotOf(row: HistoryRow, hourly: boolean) {
  return hourly ? timeLima(row.at).slice(0, 2) : dayKey(row.at);
}

function Activity({
  rows,
  range,
  from,
  selected,
  onSelect,
}: {
  rows: HistoryRow[];
  range: Range;
  from: string;
  selected: string;
  onSelect: (slot: string) => void;
}) {
  const hourly = range === "hoy";
  const counts = new Map<string, number>();
  for (const row of rows) {
    const slot = slotOf(row, hourly);
    counts.set(slot, (counts.get(slot) ?? 0) + 1);
  }
  const peak = Math.max(1, ...counts.values());
  const bins = Array.from({ length: hourly ? 24 : rangeLength[range] }, (_, i) => {
    const slot = hourly ? String(i).padStart(2, "0") : addDays(from, i);
    const label = hourly ? slot + ":00" : dayLabel(slot);
    const caption = hourly ? slot + ":00 – " + slot + ":59" : dayTitle(slot);
    return { slot, label, caption, n: counts.get(slot) ?? 0 };
  });
  return (
    <section className="design-card hist-activity" aria-label="Actividad del periodo">
      <div>
        <h2>Actividad</h2>
        <strong>{rows.length}</strong>
        <p>
          {rows.length === 1 ? "registro" : "registros"} {hourly ? "hoy" : "en el periodo"}
        </p>
      </div>
      <div className="hist-bins" data-range={range}>
        {bins.map(({ slot, label, caption, n }, i) => (
          <button
            type="button"
            key={slot}
            aria-pressed={selected === slot}
            aria-label={caption + ", " + countLabel(n)}
            onClick={() => onSelect(selected === slot ? "" : slot)}
          >
            <span
              className="hist-bar"
              style={{ height: n ? Math.max(3, (46 * n) / peak) : 0 }}
              data-peak={n === peak}
            >
              {n > 0 && <span className="hist-count">{n}</span>}
            </span>
            <span className="hist-label">
              {range === "7d" ? label : hourly ? (i % 3 ? "" : slot + "h") : i % 5 ? "" : slot.slice(8)}
            </span>
            <span className="hist-hint" aria-hidden="true">
              {caption} · {countLabel(n)}
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

export function HistoryBoard({ rows, demo }: { rows: HistoryRow[]; demo: boolean }) {
  const today = todayLima();
  const [range, setRange] = useState<Range>(() => {
    const start = addDays(today, -6);
    const week = rows.filter((r) => r.group !== "accesos" && dayKey(r.at) >= start);
    return week.length && week.every((r) => dayKey(r.at) === today) ? "hoy" : "7d";
  });
  const [off, setOff] = useState<HistoryGroup[]>(["accesos"]);
  const [who, setWho] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const [slot, setSlot] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const feed = useRef<HTMLDivElement>(null);
  useHoverPriority(root, ".hist-entry, .hist-option");
  useEntryStagger(root, ".design-card, .hist-entry", ".design-card");

  const from = addDays(today, 1 - rangeLength[range]);
  const term = normalizeText(q.trim());
  const matches = rows.filter(
    (r) =>
      dayKey(r.at) >= from &&
      (!term ||
        normalizeText([r.jobCode, r.jobTitle, r.clientName, r.userName, r.summary].join(" ")).includes(term)),
  );
  const active = matches.filter((r) => !off.includes(r.group));
  const filtered = active.filter((r) => !who.length || who.includes(r.userId ?? ""));
  const shown = slot ? filtered.filter((r) => slotOf(r, range === "hoy") === slot) : filtered;
  const days = new Map<string, HistoryRow[]>();
  for (const r of shown) {
    const day = dayKey(r.at);
    if (!days.has(day)) days.set(day, []);
    days.get(day)!.push(r);
  }
  const people = new Map<string, { name: string; n: number }>();
  for (const r of active) {
    const id = r.userId ?? "";
    people.set(id, { name: r.userName, n: (people.get(id)?.n ?? 0) + 1 });
  }
  // Keep a zero-result selection reachable after a search or date change.
  for (const id of who) {
    if (!people.has(id))
      people.set(id, { name: rows.find((r) => (r.userId ?? "") === id)?.userName ?? "Sistema", n: 0 });
  }
  const defaultFilters = off.length === 1 && off[0] === "accesos" && !who.length;
  const reset = () => {
    setOff(["accesos"]);
    setWho([]);
    setSlot("");
    setQ("");
  };
  useLayoutEffect(() => {
    feed.current?.scrollTo(0, 0);
  }, [range, off, who, term, slot]);

  return (
    <div className="hist-board" ref={root}>
      <DesignPage
        title="Historial"
        description={
          <>
            {from !== today && dayMonth(limaInstant(from, "12:00")) + " – "}
            {dayMonth(limaInstant(today, "12:00"))} {today.slice(0, 4)}
            <span className="hist-readonly">
              <LockKeyhole size={13} /> Solo lectura
            </span>
          </>
        }
        actions={
          <>
            <Segmented<Range>
              label="Periodo"
              value={range}
              onChange={(v) => {
                setRange(v);
                setSlot("");
              }}
              options={[
                { value: "hoy", label: "Hoy" },
                { value: "7d", label: "7 días" },
                { value: "mes", label: "31 días" },
              ]}
            />
            {!demo && (
              <a
                className="hist-export"
                title="Descargar todo el periodo, sin los filtros de la lista"
                href={`/api/export?tablas=historial&desde=${from}`}
              >
                <Download size={16} />{" "}
                <span>
                  Exportar<span className="hist-period"> periodo</span>
                </span>
              </a>
            )}
          </>
        }
      >
        <Activity rows={filtered} range={range} from={from} selected={slot} onSelect={setSlot} />
        <div className="hist-layout">
          <aside className="design-card hist-filters" data-open={filtersOpen}>
            <div className="hist-heading">
              <h2>Filtros</h2>
              <button
                type="button"
                aria-expanded={filtersOpen}
                aria-controls="hist-options"
                className="hist-mobile"
                onClick={() => setFiltersOpen(!filtersOpen)}
              >
                <SlidersHorizontal size={16} />
                Filtros
                <ChevronDown size={16} />
              </button>
              <button type="button" className="hist-reset" disabled={defaultFilters && !slot && !q} onClick={reset}>
                <RotateCcw size={13} />
                Restablecer
              </button>
            </div>
            <div id="hist-options" className="scroll-thin">
              <div className="hist-section">
                <h3>Tipo de cambio</h3>
                <button type="button" onClick={() => setOff(off.length ? [] : GROUPS.map((x) => x.g))}>
                  {off.length ? "Todos" : "Ninguno"}
                </button>
              </div>
              {GROUPS.map(({ g, label }) => {
                const on = !off.includes(g);
                return (
                  <div key={g} className="hist-option">
                    <label>
                      <input
                        type="checkbox"
                        checked={on}
                        className="sr-only"
                        onChange={() => setOff(on ? [...off, g] : off.filter((x) => x !== g))}
                      />
                      <span className="hist-checkbox">{on && <Check size={13} strokeWidth={3} />}</span>
                      {label}
                      <small>{matches.filter((r) => r.group === g).length}</small>
                    </label>
                    <button
                      type="button"
                      className="hist-only"
                      aria-label={"Solo " + label}
                      onClick={() => setOff(GROUPS.map((x) => x.g).filter((x) => x !== g))}
                    >
                      Solo
                    </button>
                  </div>
                );
              })}
              <div className="hist-section">
                <h3>Personas</h3>
                {who.length > 0 && (
                  <button type="button" onClick={() => setWho([])}>
                    Todas
                  </button>
                )}
              </div>
              {[...people]
                .sort((a, b) => b[1].n - a[1].n)
                .map(([id, p]) => (
                  <button
                    key={id}
                    type="button"
                    className="hist-option hist-person"
                    aria-pressed={who.includes(id)}
                    onClick={() => setWho(who.includes(id) ? who.filter((x) => x !== id) : [...who, id])}
                  >
                    <span>{initials(p.name)}</span>
                    {p.name}
                    <small>{p.n}</small>
                  </button>
                ))}
              {!people.size && <p className="hist-none">Sin coincidencias</p>}
            </div>
          </aside>
          <section className="design-card hist-list">
            <div className="hist-heading">
              <h2>
                Registro <span aria-live="polite">{shown.length}</span>
              </h2>
              {slot && (
                <button
                  type="button"
                  className="hist-slot"
                  onClick={() => setSlot("")}
                  aria-label="Volver al periodo completo"
                >
                  {range === "hoy" ? slot + ":00 – " + slot + ":59" : dayLabel(slot)} <X size={14} />
                </button>
              )}
              <div className="hist-search">
                <Search size={17} />
                <input
                  ref={search}
                  aria-label="Buscar en el historial"
                  placeholder="Buscar en el historial"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setQ("");
                  }}
                />
                {q && (
                  <button
                    type="button"
                    aria-label="Borrar búsqueda"
                    onClick={() => {
                      setQ("");
                      search.current?.focus();
                    }}
                  >
                    <X size={16} />
                  </button>
                )}
              </div>
            </div>
            <div className="hist-feed scroll-thin" ref={feed}>
              {!shown.length && (
                <div className="hist-empty">
                  <History size={28} />
                  <p>
                    {defaultFilters && !slot && !q
                      ? "Sin actividad visible en este periodo."
                      : "No hay registros con estos filtros."}
                  </p>
                  {(!defaultFilters || slot || q) && (
                    <button type="button" onClick={reset}>
                      Restablecer filtros
                    </button>
                  )}
                </div>
              )}
              {[...days].map(([day, list]) => (
                <section key={day}>
                  <h3>
                    {dayTitle(day)}
                    <span>{countLabel(list.length)}</span>
                  </h3>
                  {list.map((r) => (
                    <Entry key={r.id} r={r} />
                  ))}
                </section>
              ))}
            </div>
          </section>
        </div>
      </DesignPage>
    </div>
  );
}
function Entry({ r }: { r: HistoryRow }) {
  const [sentence, ...rest] = r.summary.split(" · ");
  const ch = change(r);
  const danger = DANGER.has(r.action);
  const a = (r.after ?? {}) as { hechos?: string[]; faltan?: string[]; nota?: string | null };
  const details: [string, string][] = [];
  if (r.action === "soltar" && (a.hechos?.length || a.faltan?.length)) {
    if (a.hechos?.length) details.push(["Hizo", a.hechos.join(" · ")]);
    if (a.faltan?.length) details.push(["Falta", `${a.faltan.join(" · ")} → volvió a Por tomar`]);
    if (a.nota) details.push(["Nota", `«${a.nota}»`]);
  } else if (rest.length) {
    rest.forEach((x, i) =>
      details.push([x.startsWith("«") ? "Nota" : i === 0 && danger ? "Motivo" : "Detalle", x]),
    );
  }
  const Icon =
    r.action === "descargar"
      ? Download
      : r.action === "restaurar" || r.action === "devolucion"
        ? Undo2
        : groupIcons[r.group];
  const meta = [r.jobCode, r.jobTitle, r.clientName].filter(Boolean).join(" · ");
  let action = sentence;
  if (ch?.from && action.includes(" → ")) action = action.split(": ")[0];
  if (ch && !ch.from && r.group === "pagos" && action.endsWith(" de " + ch.to))
    action = action.slice(0, -ch.to.length - 4);
  const body = (
    <>
      <time dateTime={r.at}>{timeLima(r.at)}</time>
      <span className="hist-symbol" title={GROUPS.find((item) => item.g === r.group)?.label}>
        <Icon size={17} strokeWidth={1.7} />
      </span>
      <div className="hist-copy">
        <p>
          <strong>{r.userName}</strong> {action}
        </p>
        {meta && <p className="hist-meta">{meta}</p>}
        {details.map(([key, value], i) => (
          <p className="hist-meta" key={i}>
            <b>{key}</b> · {value}
          </p>
        ))}
      </div>
      {ch && (
        <span className="hist-change">
          {ch.from && (
            <>
              <span>{ch.from}</span>
              <ArrowRight size={15} aria-label="cambió a" />
            </>
          )}
          <strong className={ch.danger ? "text-danger" : undefined}>{ch.to}</strong>
        </span>
      )}
      {r.jobCode && <ChevronRight className="hist-arrow" size={16} />}
    </>
  );
  return r.jobCode ? (
    <Link className="hist-entry" href={`/trabajos/${r.jobCode}`}>
      {body}
    </Link>
  ) : (
    <article className="hist-entry">{body}</article>
  );
}
