import { Users } from "lucide-react";

export const metadata = { title: "Clientes" };

export default function ClientsPage() {
  return (
    <div className="hidden flex-1 flex-col items-center justify-center gap-4 text-center md:flex">
      {/* Ícono grande y de trazo grueso mientras no hay cliente elegido (Mark, 28/11). */}
      <Users className="size-24 text-muted" strokeWidth={2.2} />
      <p className="text-[16px] text-muted">Elige un cliente para ver sus trabajos, pagos y preferencias.</p>
    </div>
  );
}
