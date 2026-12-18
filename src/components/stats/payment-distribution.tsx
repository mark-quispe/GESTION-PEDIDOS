"use client";

import { useState, type CSSProperties } from "react";
import { formatMoney } from "@/lib/utils";
import type { PaymentMethod } from "@/db/schema";

type Method = {
  method: PaymentMethod;
  label: string;
  count: number;
  avg: number;
  total: number;
  pct: number;
};

const payments = (n: number) => (n === 1 ? "1 pago" : n + " pagos");
const share = (m: Method) => m.pct.toFixed(2) + " %";

export function PaymentDistribution({ methods }: { methods: Method[] }) {
  const [active, setActive] = useState<PaymentMethod | null>(null);
  const ordered = [...methods].sort((a, b) => b.total - a.total);
  const total = ordered.reduce((sum, m) => sum + m.total, 0);
  const count = ordered.reduce((sum, m) => sum + m.count, 0);
  const current = ordered.find((m) => m.method === active);
  const before = current ? ordered.slice(0, ordered.indexOf(current)).reduce((sum, m) => sum + m.total, 0) : 0;

  function interaction(m: Method) {
    return {
      "aria-label": [
        m.label,
        share(m),
        formatMoney(m.total),
        payments(m.count),
        m.count ? "Promedio " + formatMoney(m.avg) : "",
      ].join(" "),
      "data-active": m.method === active,
      onPointerEnter: (e: React.PointerEvent) => {
        if (e.pointerType === "mouse") setActive(m.method);
      },
      onPointerLeave: (e: React.PointerEvent) => {
        if (e.pointerType === "mouse") setActive(null);
      },
      onFocus: () => setActive(m.method),
      onClick: () => setActive(m.method),
      onBlur: () => setActive(null),
    };
  }

  return (
    <div
      className="stats-payments"
      data-highlighting={!!current}
      onKeyDown={(e) => {
        if (e.key === "Escape") setActive(null);
      }}
    >
      <div className="stats-collected">
        <strong>{formatMoney(total)}</strong>
        {payments(count)}
      </div>
      {total > 0 ? (
        <>
          <div className="stats-payment-band" role="group" aria-label="Participación del importe cobrado">
            {ordered
              .filter((m) => m.total > 0)
              .map((m) => (
                <button
                  key={m.method}
                  type="button"
                  {...interaction(m)}
                  data-method={m.method}
                  style={{ flexGrow: (m.total / total) * 100 }}
                  tabIndex={-1}
                />
              ))}
            {current && current.total > 0 && (
              <span
                className="stats-payment-tip"
                aria-hidden="true"
                style={{ "--center": ((before + current.total / 2) / total) * 100 + "%" } as CSSProperties}
              >
                {share(current)}
              </span>
            )}
          </div>
          <div className="stats-methods">
            {ordered.map((m) => (
              <button key={m.method} type="button" {...interaction(m)} data-method={m.method}>
                <span className="stats-method-name">{m.label}</span>
                <strong>{formatMoney(m.total)}</strong>
                <span>{payments(m.count)}{m.total === 0 && m.method === active && " · " + share(m)}</span>
                <small>Prom. {m.count ? formatMoney(m.avg) : "—"}</small>
              </button>
            ))}
          </div>
        </>
      ) : (
        <p className="stats-note">Sin pagos recibidos en este periodo.</p>
      )}
    </div>
  );
}
