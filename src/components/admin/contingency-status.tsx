"use client";

import { useContingency } from "@/components/layout/contingency-provider";
import { CircleAlert, CircleCheck, ArrowDownToLine } from "lucide-react";

export function ContingencyStatus() {
  const { counts, refresh } = useContingency();
  if (!counts) return <p role="status">Consultando cambios…</p>;
  if (counts === "error") return (
    <p className="dt-pending" role="status">
      No se pudieron consultar los cambios.
      <button type="button" onClick={refresh}>Reintentar</button>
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
