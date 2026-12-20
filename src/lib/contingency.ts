import "server-only";
import { sha256 } from "@/lib/crypto";
import { CONTINGENCY, type SheetRow } from "@/lib/sheets";
import type { ImportPlan } from "@/lib/data-io";

type Sheets = Record<string, { rows: { line: number; values: SheetRow }[] }>;
export type Receipt = Record<string, string>;
const tabs = [CONTINGENCY.clients, CONTINGENCY.jobs, CONTINGENCY.items, CONTINGENCY.statuses, CONTINGENCY.done, CONTINGENCY.payments];
const calculated = new Set(["Subtotal ítems", "Recargo", "Total", "Pagado", "Pendiente", "Finalizado o cancelado",
  "Precio unitario", "Factor de ciclo", "Subtotal"]);

// Las fórmulas y el orden de las columnas pueden cambiar en cada exportación de Google.
export function pendingRows(sheets: Sheets, imported: Receipt) {
  const pending: Sheets = {};
  const fingerprints: Receipt = {};
  const conflicts: string[] = [];
  for (const tab of tabs) {
    const sheet = sheets[tab];
    if (!sheet) continue;
    pending[tab] = { rows: sheet.rows.filter(({ line, values }) => {
      const fields = Object.keys(values).filter(key => !calculated.has(key) && values[key]?.trim()).sort();
      if (!fields.length) return false;
      const id = `${tab}:${line}`;
      fingerprints[id] = sha256(JSON.stringify(fields.map(key => [key, values[key].trim()])));
      return !imported[id];
    }) };
  }
  // Se usa como registro acumulativo. Reordenar o reemplazar apuntes confirmados
  // podría hacer que un pago antiguo pareciera uno nuevo.
  for (const [id, hash] of Object.entries(imported)) {
    if (fingerprints[id] !== hash) conflicts.push(id);
  }
  return { pending, fingerprints, conflicts };
}

// Un ítem se confirma con su trabajo. Los ítems huérfanos y las filas con
// errores siguen disponibles para corregirlos y volver a revisarlos.
export function confirmedRows(plan: ImportPlan, fingerprints: Receipt): Receipt {
  const receipt: Receipt = {};
  for (const item of plan.items) {
    if (item.error || item.line < 2 || item.sheet === CONTINGENCY.items) continue;
    const key = `${item.sheet}:${item.line}`;
    receipt[key] = fingerprints[key];
    for (const line of item.itemLines ?? []) {
      const child = `${CONTINGENCY.items}:${line}`;
      receipt[child] = fingerprints[child];
    }
  }
  return receipt;
}
