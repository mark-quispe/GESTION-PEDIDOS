"use client";

import { useEffect, useState } from "react";
import { Shield } from "lucide-react";
import { DialogClose, DialogContent, DialogRoot } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

/*
 * Con los Escudos de Brave, el selector de Google no recibe la sesión de Google y
 * «Seleccionar» se queda cargando. En Brave, cada botón que abre el selector muestra
 * antes esta ventana; «Aceptar» sigue con lo que hacía el botón.
 */
type BraveNavigator = Navigator & { brave?: { isBrave(): Promise<boolean> } };
type Ask = (ok: boolean) => void;

const EVENT = "trampil:brave-dialog";

const STEPS = [
  <>Toca el <b className="font-medium">león</b> a la derecha de la barra de direcciones y desactiva los <b className="font-medium">Escudos</b> para este sitio.</>,
  <>Entra a Google en este navegador con la <b className="font-medium">misma cuenta conectada</b> a la app.</>,
];

async function isBrave() {
  try {
    return (await (navigator as BraveNavigator).brave?.isBrave()) === true;
  } catch {
    return false;
  }
}

/** Resuelve true si se puede abrir el selector: no es Brave o se pulsó «Aceptar». */
export async function confirmBrave(): Promise<boolean> {
  if (!(await isBrave())) return true;
  return new Promise<boolean>((resolve) => {
    const event = new CustomEvent<Ask>(EVENT, { detail: resolve, cancelable: true });
    // Sin la ventana montada (no debería pasar), se abre el selector igual.
    if (window.dispatchEvent(event)) resolve(true);
  });
}

export function BraveDialog() {
  const [ask, setAsk] = useState<Ask | null>(null);

  useEffect(() => {
    const onAsk = (e: Event) => {
      e.preventDefault();
      setAsk(() => (e as CustomEvent<Ask>).detail);
    };
    window.addEventListener(EVENT, onAsk);
    return () => window.removeEventListener(EVENT, onAsk);
  }, []);

  function answer(ok: boolean) {
    ask?.(ok);
    setAsk(null);
  }

  return (
    <DialogRoot open={!!ask} onOpenChange={(open) => !open && answer(false)}>
      {ask && (
        <DialogContent
          title="¿Usas Brave?"
          description="Revisa esto antes de abrir el selector de Google."
          footer={
            <>
              <DialogClose asChild>
                <Button variant="secondary">Cancelar</Button>
              </DialogClose>
              <Button variant="primary" autoFocus onClick={() => answer(true)}>Aceptar</Button>
            </>
          }
        >
          <div className="flex gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-lg border bg-bg text-muted">
              <Shield className="size-5" aria-hidden />
            </span>
            <ol className="space-y-2.5 text-sm leading-relaxed">
              {STEPS.map((step, i) => (
                <li key={i} className="flex gap-2.5">
                  <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border font-mono text-[11px] text-muted">{i + 1}</span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          </div>
          <p className="mt-3 text-[13px] text-muted">Si no, el selector se abre, pero «Seleccionar» no responde.</p>
        </DialogContent>
      )}
    </DialogRoot>
  );
}
