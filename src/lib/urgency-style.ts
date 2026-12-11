import type { Urgency } from "@/db/schema";

/** El color representa la urgencia en todas las vistas. */
export function urgencyBar(urgency: Urgency) {
  return urgency === "urgente" ? "bg-danger" : urgency === "alta" ? "bg-warning" : "bg-muted";
}
