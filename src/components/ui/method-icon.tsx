import { Banknote, Landmark } from "lucide-react";
import type { PaymentMethod } from "@/db/schema";
import { cn } from "@/lib/utils";

/**
 * Ícono de cada medio de pago (Mark, 27/11): Yape y Plin con su color de marca
 * para reconocerlos al toque; transferencia y efectivo con ícono gris.
 */
export function MethodIcon({ method, className }: { method: PaymentMethod; className?: string }) {
  if (method === "yape")
    return (
      <span aria-hidden className={cn("grid size-5 shrink-0 place-items-center rounded-full bg-[#742284] text-[12px] leading-none font-bold text-white", className)}>
        y
      </span>
    );
  if (method === "plin")
    return (
      <span aria-hidden className={cn("grid size-5 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#2ee6d6] to-[#0aa7e0] text-[7.5px] leading-none font-bold tracking-tight text-white", className)}>
        plin
      </span>
    );
  if (method === "transferencia") return <Landmark aria-hidden className={cn("size-[18px] shrink-0", className)} strokeWidth={1.7} />;
  return <Banknote aria-hidden className={cn("size-[18px] shrink-0", className)} strokeWidth={1.7} />;
}
