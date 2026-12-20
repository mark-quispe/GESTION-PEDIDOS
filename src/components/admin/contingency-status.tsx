"use client";

import { useEffect, useState } from "react";
import { CircleAlert, CircleCheck, ArrowDownToLine } from "lucide-react";

type Counts = { valid: number; errors: number };

export function ContingencyStatus({ paused }: { paused: boolean }) {
  const [counts, setCounts] = useState<Counts | "error" | null>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (paused) return;
    const controller = new AbortController();
    let tag: string | null = null;
    let reading = false;
    async function check() {
      if (document.hidden || reading) return;
      reading = true;
      try {
        const response = await fetch("/api/contingencia/pendientes", {
          cache: "no-store", signal: controller.signal,
          headers: tag ? { "If-None-Match": tag } : {},
        });
        if (response.status === 304) return;
        if (!response.ok) throw new Error();
        const data: Counts = await response.json();
        if (controller.signal.aborted) return;
        tag = response.headers.get("ETag");
        setCounts(data);
      } catch {
        tag = null;
        if (!controller.signal.aborted) setCounts("error");
      } finally {
        reading = false;
      }
    }
    const initial = window.setTimeout(check, 0);
    const timer = window.setInterval(check, 60_000);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => {
      controller.abort();
      window.clearTimeout(initial);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
    };
  }, [paused, retry]);

  if (!counts) return <p role="status">Consultando cambios…</p>;
  if (counts === "error") return (
    <p className="dt-pending" role="status">
      No se pudieron consultar los cambios.
      <button type="button" onClick={() => { setCounts(null); setRetry(n => n + 1); }}>Reintentar</button>
    </p>
  );

  const { valid, errors } = counts;
  return (
    <p className="dt-pending" role="status" aria-atomic="true">
      {valid === 0 && errors === 0 && <span className="dt-current"><CircleCheck size={16} /> Sin cambios pendientes</span>}
      {valid > 0 && <span className="dt-ready"><ArrowDownToLine size={16} />
        {valid === 1 ? "1 cambio pendiente de importar" : `${valid} cambios pendientes de importar`}
      </span>}
      {errors > 0 && <span className="dt-invalid"><CircleAlert size={16} />
        {errors === 1 ? "1 fila por corregir" : `${errors} filas por corregir`}
      </span>}
    </p>
  );
}
