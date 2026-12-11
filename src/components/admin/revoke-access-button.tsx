"use client";

import { Check, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { revokeAccess } from "@/actions/users";
import "./revoke-access-button.css";

export function RevokeAccessButton({ userId, name, disabled }: { userId: string; name: string; disabled?: boolean }) {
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
        const result = await revokeAccess(userId);
        if (!result.ok) {
          toast.error(result.error);
          setState("idle");
          busy.current = false;
          return;
        }
        setState("deleted");
        toast.success(name + " ya no puede entrar.");
        timer.current = setTimeout(() => router.refresh(), 800);
      } catch {
        toast.error("No se pudo quitar el acceso. Inténtalo de nuevo.");
        busy.current = false;
        setState("idle");
      }
    }, 1600);
  };
  const content = <span className="revoke-content">{state === "deleted" ? <Check size={18} /> : <Trash2 size={18} />}<span>{state === "deleted" ? "Acceso quitado" : state === "pending" ? "Quitando acceso…" : state === "holding" ? "Mantén para quitar" : "Quitar acceso"}</span></span>;
  return <button type="button" className="revoke-access" data-state={state} disabled={disabled || state === "pending" || state === "deleted"} aria-label={"Mantén presionado para quitar el acceso a " + name}
    onPointerDown={(event) => { if (event.button === 0) start(); }}
    onPointerUp={cancel} onPointerLeave={cancel} onPointerCancel={cancel} onBlur={cancel}
    onKeyDown={(event) => { if (event.key === " " || event.key === "Enter") { event.preventDefault(); if (!event.repeat) start(); } }}
    onKeyUp={(event) => { if (event.key === " " || event.key === "Enter") cancel(); }}
    onContextMenu={(event) => event.preventDefault()}>
    {content}<span className="revoke-fill" aria-hidden="true">{content}</span>
  </button>;
}
