"use client";

import { useEffect, useLayoutEffect, useId, useRef, useState, type MouseEvent } from "react";
import { Maximize2, MousePointer2, Table2, X } from "lucide-react";
import { Segmented } from "@/components/ui/segmented";

type Series = { name: string; values: (number | null)[]; color?: string };
type Point = { row: number; col: number };
type Props = {
  title: string;
  labels: string[];
  periods?: string[];
  series: Series[];
  unit?: "S/" | "h" | "%";
  kind?: "income" | "line" | "bars";
  description?: string;
};
const money = new Intl.NumberFormat("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const numeric = new Intl.NumberFormat("es-PE", { maximumFractionDigits: 2 });
function formatted(v: number | null, unit?: Props["unit"]) {
  if (v == null) return "Sin datos";
  return unit === "S/" ? "S/ " + money.format(v) : numeric.format(v) + (unit ? " " + unit : "");
}

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
}

function Plot({
  title,
  labels,
  periods,
  series,
  unit,
  kind,
  selected,
  explore,
  expanded,
  locate,
}: Props & {
  selected: number;
  explore: boolean;
  expanded: boolean;
  locate: (point: Point) => void;
}) {
  const { ref, width } = useWidth();
  const income = kind === "income";
  const bars = kind === "bars";
  const [cursor, setCursor] = useState<Point | null>(null);
  const [nearby, setNearby] = useState<number | null>(null);
  const pending = useRef<{ id: number; timer: number } | null>(null);
  useEffect(() => () => window.clearTimeout(pending.current?.timer), []);
  const h = expanded ? 360 : income ? 250 : bars && series.length === 1 ? 236 : 164;
  const left = income ? 57 : 40,
    right = Math.max(left + 1, width - 23),
    bottom = h - 30;
  const totals = labels.map((_, i) => series.reduce((sum, s) => sum + (s.values[i] ?? 0), 0));
  const values = bars ? totals : series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  const step = 10 ** Math.floor(Math.log10(Math.max(1, ...values.map(Math.abs))));
  const interval =
    [0.2, 0.25, 0.5, 1, 2].map((f) => f * step).find((n) => n * 4 >= Math.max(1, ...values.map(Math.abs))) ?? step;
  const tick = unit ? interval : Math.max(1, Math.ceil(interval));
  const min = Math.floor(Math.min(0, ...values) / tick) * tick;
  const max = unit === "%" ? 100 : Math.ceil(Math.max(1, ...values) / tick) * tick;
  const slot = (right - left) / Math.max(1, labels.length - (bars ? 0 : 1));
  const x = (i: number) => left + (labels.length === 1 ? 0.5 : i + (bars ? 0.5 : 0)) * slot;
  const y = (v: number) => bottom - ((v - min) / (max - min)) * (bottom - 13);
  const active = explore
    ? (nearby ?? cursor?.col ?? selected)
    : income && cursor?.col !== 0
      ? selected
      : (cursor?.col ?? selected);
  const context = income && explore && active !== selected && active !== 0 ? active : null;
  const normal = income ? [selected, 0] : series.map((_, i) => i);
  const shown = context === null ? normal : [context];
  const every = Math.max(1, Math.ceil(64 / slot));
  const color = (i: number) =>
    series[i].color ??
    (i === selected ? "var(--jade)" : i === 0 ? "var(--gold)" : i === context ? "var(--trace)" : "var(--ghost)");
  const row = cursor?.row ?? 0;
  function queueHighlight(id: number) {
    if (pending.current?.id === id) return;
    window.clearTimeout(pending.current?.timer);
    pending.current = { id, timer: window.setTimeout(() => setNearby(id), 60) };
  }
  function clear() {
    window.clearTimeout(pending.current?.timer);
    pending.current = null;
    setCursor(null);
    setNearby(null);
  }
  function hit(e: MouseEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) * width) / rect.width,
      py = ((e.clientY - rect.top) * h) / rect.height;
    const t = Math.max(0, Math.min(labels.length - 1, (px - left) / slot - (bars ? 0.5 : 0)));
    const i = Math.round(t);
    let col = selected;
    if (bars) {
      let sum = 0;
      for (let k = 0; k < series.length; k++) {
        sum += series[k].values[i] ?? 0;
        if (py >= y(sum)) {
          col = k;
          break;
        }
      }
    } else if (income) {
      const a = Math.floor(t),
        b = Math.ceil(t);
      let best = Infinity;
      for (const k of explore ? series.map((_, n) => n) : normal) {
        const ya = y(series[k].values[a] ?? 0),
          yb = y(series[k].values[b] ?? 0);
        const distance = Math.abs(py - ya - (yb - ya) * (t - a)) / Math.hypot(1, (yb - ya) / slot);
        if (distance < best) {
          col = k;
          best = distance;
        }
      }
      if (explore && best > 15) col = selected;
    }
    return { row: i, col };
  }
  const ticks = Array.from({ length: 5 }, (_, i) => min + ((max - min) * i) / 4);
  const grid = unit ? ticks : Array.from({ length: Math.round((max - min) / tick) + 1 }, (_, i) => min + i * tick);
  const legendColor = (i: number) => (bars && series.length === 1 ? "var(--jade)" : color(i));
  return (
    <div className="stats-plot" ref={ref} style={{ height: h }}>
      {width > 0 && labels.length > 0 && (
        <svg
          width={width}
          height={h}
          tabIndex={0}
          role="group"
          aria-label={title + ". Flechas para recorrer periodos y series. Intro para ver la fila."}
          onPointerMove={(e) => {
            if (e.pointerType !== "mouse") return;
            const p = hit(e);
            if (explore) queueHighlight(p.col);
            setCursor(explore ? { ...p, col: selected } : p);
          }}
          onPointerLeave={clear}
          onBlur={clear}
          onPointerDown={(e) => {
            if (e.pointerType !== "mouse") setCursor(hit(e));
          }}
          onClick={(e) => {
            if (e.detail > 0) {
              const point = hit(e);
              locate(explore && nearby != null ? { ...point, col: nearby } : point);
            }
          }}
          onFocus={() => setCursor({ row: labels.length - 1, col: selected })}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              locate({ row, col: active });
              return;
            }
            if (e.key === "Escape") {
              clear();
              return;
            }
            if (!e.key.startsWith("Arrow")) return;
            e.preventDefault();
            const choices = explore ? series.map((_, i) => i) : normal;
            const dy = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
            const dx = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
            const col = choices[(Math.max(0, choices.indexOf(active)) + dy + choices.length) % choices.length];
            clear();
            setCursor({ row: Math.min(labels.length - 1, Math.max(0, row + dx)), col });
          }}
        >
          {grid.map((v) => (
            <g key={v}>
              <line
                x1={left}
                x2={right}
                y1={y(v)}
                y2={y(v)}
                stroke="var(--line)"
                strokeDasharray={v === 0 ? undefined : "3 4"}
              />
              <text x={left - 9} y={y(v) + 4} textAnchor="end">
                {Math.abs(v) >= 10000 ? numeric.format(v / 1000) + "k" : numeric.format(v)}
                {unit === "%" ? "%" : ""}
              </text>
            </g>
          ))}
          {labels.map(
            (label, i) =>
              i % every === 0 && (
                <text key={i} x={x(i)} y={h - 6} textAnchor="middle">
                  {label}
                </text>
              ),
          )}
          {bars
            ? labels.map((_, i) => {
                let base = 0;
                const bw = Math.min(46, slot * 0.64);
                return (
                  <g key={i}>
                    {series.map((s, k) => {
                      const value = s.values[i] ?? 0;
                      base += value;
                      return (
                        <rect
                          key={k}
                          x={x(i) - bw / 2}
                          width={bw}
                          rx={series.length > 1 ? 1 : Math.min(bw / 2, 5)}
                          y={y(base)}
                          height={y(0) - y(value)}
                          fill={
                            s.color ??
                            (i === (cursor?.row ?? totals.indexOf(Math.max(...totals))) ? "var(--jade)" : "var(--bar)")
                          }
                        />
                      );
                    })}
                  </g>
                );
              })
            : [...series.keys()]
                .sort((a, b) => Number(normal.includes(a)) - Number(normal.includes(b)))
                .map((k) => {
                  const s = series[k];
                  const main = k === selected;
                  const ghost = !normal.includes(k);
                  const path = s.values
                    .map((v, i) => (v === null ? "" : (s.values[i - 1] == null ? "M" : "L") + x(i) + " " + y(v)))
                    .join(" ");
                  return (
                    <g key={k}>
                      {main && !s.values.includes(null) && (
                        <path
                          d={path + " L" + x(labels.length - 1) + " " + y(0) + " H" + x(0) + "Z"}
                          fill="var(--jade)"
                          fillOpacity=".1"
                        />
                      )}
                      <path
                        d={path}
                        fill="none"
                        stroke={color(k)}
                        strokeWidth={main || context === k ? 3 : ghost ? 1 : 2.5}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                        strokeDasharray={income && k === 0 ? "7 6" : undefined}
                      />
                      {!ghost &&
                        s.values.map(
                          (v, i) =>
                            v !== null &&
                            (slot > 22 || s.values[i - 1] == null || s.values[i + 1] == null) && (
                              <circle
                                key={i}
                                cx={x(i)}
                                cy={y(v)}
                                r={main ? 3.5 : 3}
                                fill="var(--surface)"
                                stroke={color(k)}
                                strokeWidth="2"
                              />
                            ),
                        )}
                    </g>
                  );
                })}
          {cursor && (
            <g>
              <line x1={x(row)} x2={x(row)} y1="6" y2={bottom} stroke="var(--muted)" strokeDasharray="3 4" />
              {!bars &&
                shown.map(
                  (k) =>
                    series[k].values[row] != null && (
                      <circle
                        key={k}
                        cx={x(row)}
                        cy={y(series[k].values[row]!)}
                        r="5"
                        fill={color(k)}
                        stroke="var(--surface)"
                        strokeWidth={2}
                      />
                    ),
                )}
            </g>
          )}
        </svg>
      )}
      {!cursor && values.length === 0 && <span className="stats-plot-empty">Sin observaciones en este periodo</span>}
      {!cursor && bars && totals.every((v) => v === 0) && (
        <span className="stats-plot-empty">Sin registros en este periodo</span>
      )}
      {cursor && (
        <div
          className="stats-tip"
          role="status"
          style={
            x(row) > width / 2
              ? { right: Math.min(width - x(row) + 13, Math.max(0, width - 225)) }
              : { left: Math.min(x(row) + 13, Math.max(0, width - 225)) }
          }
        >
          <strong>{periods?.[row] ?? labels[row]}</strong>
          {shown.map((k) => (
            <div key={k}>
              <i style={{ background: legendColor(k) }} />
              {series[k].name}
              <b>{formatted(series[k].values[row], unit)}</b>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function Chart(props: Props) {
  const { title, kind, series, labels, periods, unit, description } = props;
  const main = kind === "income";
  const [selected, setSelected] = useState(main ? 1 : 0);
  const [explore, setExplore] = useState(false);
  const [table, setTable] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [point, setPoint] = useState<Point | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const selectedCell = useRef<HTMLTableCellElement>(null);
  useLayoutEffect(() => {
    if (!table || !point) return;
    const cell = selectedCell.current;
    const container = cell?.closest(".stats-scroll");
    if (!cell || !container) return;
    const heading = cell.closest("table")?.querySelector("thead");
    const sticky = cell.parentElement?.querySelector("th");
    const margin = sticky?.getBoundingClientRect().width ?? 0;
    const offset = heading?.getBoundingClientRect().height ?? 0;
    const rect = cell.getBoundingClientRect();
    const area = container.getBoundingClientRect();
    container.scrollBy({
      left: rect.left - area.left - margin,
      top: rect.top - area.top + (rect.height - area.height - offset) / 2,
      behavior: "instant",
    });
  }, [table, point]);
  function viewTable(p: Point | null) {
    setPoint(p);
    setExpanded(true);
    setTable(true);
    if (!dialog.current?.open) dialog.current?.showModal();
  }
  function content(expanded: boolean) {
    return (
      <>
        <div className="stats-chart-head">
          <div>
            <h3>{title}</h3>
            {description && <p>{description}</p>}
          </div>
          <div className="stats-controls">
            <button type="button" onClick={() => viewTable(null)} aria-label={"Ver tabla de " + title}>
              <Table2 size={15} />
              {main ? "Ver tabla" : null}
            </button>
            {!expanded && (
              <button
                type="button"
                aria-label={"Ampliar " + title}
                onClick={() => {
                  setTable(false);
                  setExpanded(true);
                  dialog.current?.showModal();
                }}
              >
                <Maximize2 size={15} />
              </button>
            )}
          </div>
        </div>
        {main && (
          <div className="stats-legend">
            <Segmented
              label="Medio de pago"
              value={String(selected)}
              options={series.slice(1).map((s, i) => ({ value: String(i + 1), label: s.name }))}
              onChange={(v) => setSelected(Number(v))}
            />
            <span>
              <i />
              {series[selected].name}
            </span>
            <span>
              <i className="reference" />
              Total neto
            </span>
            <button type="button" aria-pressed={explore} onClick={() => setExplore(!explore)}>
              <MousePointer2 size={15} />
              Explorar
            </button>
          </div>
        )}
        {kind === "bars" && series.length > 1 && (
          <div className="stats-legend">
            {series.map((s) => (
              <span key={s.name}>
                <i style={{ background: s.color }} />
                {s.name}
              </span>
            ))}
          </div>
        )}
        <Plot {...props} selected={selected} explore={explore} expanded={expanded} locate={viewTable} />
      </>
    );
  }
  return (
    <>
      {content(false)}
      <dialog
        ref={dialog}
        className="stats-modal"
        aria-labelledby={heading}
        onClick={(e) => {
          if (e.target === e.currentTarget) dialog.current?.close();
        }}
        onClose={() => {
          setTable(false);
          setPoint(null);
          setExpanded(false);
        }}
      >
        <div>
          <div className="stats-chart-head">
            <strong id={heading}>{table ? title : "Vista ampliada"}</strong>
            <div className="stats-controls">
              {table && (
                <button type="button" onClick={() => setTable(false)}>
                  Ver gráfico
                </button>
              )}
              <button type="button" aria-label="Cerrar" onClick={() => dialog.current?.close()}>
                <X size={18} />
              </button>
            </div>
          </div>
          {table ? (
            <div className="stats-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Periodo</th>
                    {series.map((s) => (
                      <th key={s.name}>{s.name}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {labels.map((label, i) => (
                    <tr key={i} data-current={point?.row === i}>
                      <th scope="row">{periods?.[i] ?? label}</th>
                      {series.map((s, k) => {
                        const match = point?.row === i && point.col === k;
                        return (
                          <td key={k} data-picked={match} ref={match ? selectedCell : null}>
                            {formatted(s.values[i], unit)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            expanded && content(true)
          )}
        </div>
      </dialog>
    </>
  );
}
