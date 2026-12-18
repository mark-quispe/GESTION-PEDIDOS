"use client";

import { Check, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { deleteUser, revokeAccess } from "@/actions/users";
import "./revoke-access-button.css";

/** Mantener presionado para quitar el acceso (RF-04) o, a quien ya no lo tiene, para borrarlo (pasa a Eliminados). */
const TEXT = {
  revoke: { idle: "Quitar acceso", holding: "Mantén para quitar", pending: "Quitando acceso…", done: "Acceso quitado", aria: "quitar el acceso a", fail: "No se pudo quitar el acceso. Inténtalo de nuevo." },
  delete: { idle: "Borrar", holding: "Mantén para borrar", pending: "Borrando…", done: "Pasó a Eliminados", aria: "borrar a", fail: "No se pudo borrar. Inténtalo de nuevo." },
};

export function RevokeAccessButton({ userId, name, disabled, mode = "revoke", onDone }: { userId: string; name: string; disabled?: boolean; mode?: "revoke" | "delete"; onDone?: () => void }) {
  const text = TEXT[mode];
  const [state, setState] = useState<"idle" | "holding" | "pending" | "deleted">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const busy = useRef(false);
  const router = useRouter();
  const cancel = () => {
    if (busy.current) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setState((current) => current === "holding" ? "idle" : current);
  };
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const start = () => {
    if (disabled || busy.current || timer.current) return;
    setState("holding");
    timer.current = setTimeout(async () => {
      timer.current = null;
      busy.current = true;
      setState("pending");
      try {
        const result = await (mode === "delete" ? deleteUser : revokeAccess)(userId);
        if (!result.ok) {
          toast.error(result.error);
          setState("idle");
          busy.current = false;
          return;
        }
        setState("deleted");
        toast.success(mode === "delete" ? name + " pasó a Eliminados." : name + " ya no puede entrar.");
        timer.current = setTimeout(() => (onDone ? onDone() : router.refresh()), 800);
      } catch {
        toast.error(text.fail);
        busy.current = false;
        setState("idle");
      }
    }, 2000);
  };
  const content = <span className="revoke-content">{state === "deleted" ? <Check size={18} /> : <Trash2 size={18} />}<span>{state === "deleted" ? text.done : state === "pending" ? text.pending : state === "holding" ? text.holding : text.idle}</span></span>;
  return <button type="button" className="revoke-access" data-state={state} disabled={disabled || state === "pending" || state === "deleted"} aria-label={"Mantén presionado para " + text.aria + " " + name}
    onPointerDown={(event) => { if (event.button === 0) start(); }}
    onPointerUp={cancel} onPointerLeave={cancel} onPointerCancel={cancel} onBlur={cancel}
    onKeyDown={(event) => { if (event.key === " " || event.key === "Enter") { event.preventDefault(); if (!event.repeat) start(); } }}
    onKeyUp={(event) => { if (event.key === " " || event.key === "Enter") cancel(); }}
    onContextMenu={(event) => event.preventDefault()}>
    {content}<span className="revoke-fill" aria-hidden="true">{content}</span>
  </button>;
}
