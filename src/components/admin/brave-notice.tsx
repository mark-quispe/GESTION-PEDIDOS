"use client";

import { useEffect, useState } from "react";
import { Info, X } from "lucide-react";

const KEY = "aviso-brave-cerrado";
type BraveNavigator = Navigator & { brave?: { isBrave(): Promise<boolean> } };

/**
 * Con los Escudos de Brave, el selector de Google no recibe las cookies de la sesión
 * y no devuelve lo elegido. Solo se muestra en Brave y, una vez cerrado, no vuelve.
 */
export function BraveNotice({ className = "" }: { className?: string }) {
  const [show, setShow] = useState(false);

  useEffect(() => {
    let alive = true;
    if (localStorage.getItem(KEY)) return;
    (navigator as BraveNavigator).brave?.isBrave().then((yes) => alive && setShow(yes), () => {});
    return () => { alive = false; };
  }, []);

  if (!show) return null;
  return (
    <p role="note" className={`flex items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-[13px] leading-snug text-muted ${className}`}>
      <Info className="size-4 shrink-0" aria-hidden />
      <span className="flex-1">¿Usas Brave? Si el selector de Google no responde, toca el león y desactiva los Escudos para este sitio.</span>
      <button type="button" aria-label="Cerrar aviso" className="press -my-0.5 -mr-1 !min-h-0 rounded-md p-0.5 hover:text-fg"
        onClick={() => { localStorage.setItem(KEY, "1"); setShow(false); }}>
        <X className="size-4" />
      </button>
    </p>
  );
}
