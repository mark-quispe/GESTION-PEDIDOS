import type { ReactNode } from "react";

export function ChartCard({
  title,
  aside,
  note,
  children,
}: {
  title: string;
  aside?: ReactNode;
  note?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="design-card stats-card">
      <div className="stats-chart-head">
        <h3>{title}</h3>
        {aside && <span>{aside}</span>}
      </div>
      {children}
      {note && <p className="stats-note">{note}</p>}
    </section>
  );
}

export function HBars({
  data,
  format = String,
  max: forced,
}: {
  data: { label: string; value: number; tone?: string; sub?: string }[];
  format?: (v: number) => string;
  max?: number;
}) {
  const max = forced ?? Math.max(1, ...data.map((d) => d.value));
  return (
    <dl className="stats-ranking">
      {data.map((d, i) => (
        <div className="stats-row" key={i}>
          <dt>{d.label}</dt>
          <dd>
            <span>
              <i
                style={{
                  width: (100 * d.value) / max + "%",
                  background: d.tone ?? (i === 0 ? "var(--jade)" : "var(--bar)"),
                }}
              />
            </span>
            <b>
              {format(d.value)} {d.sub}
            </b>
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function Spark({
  values,
  width = 120,
  height = 28,
  color = "var(--jade)",
}: {
  values: (number | null)[];
  width?: number;
  height?: number;
  color?: string;
}) {
  const nums = values.map((v) => v ?? 0);
  const max = Math.max(1, ...nums);
  const step = width / Math.max(1, values.length - 1);
  const pts = nums.map((v, i) => `${(i * step).toFixed(1)},${(height - 3 - (v / max) * (height - 6)).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} aria-hidden>
      <polyline
        points={pts}
        fill="none"
        stroke={color}
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
        pathLength={1}
        className="line-draw"
      />
    </svg>
  );
}
