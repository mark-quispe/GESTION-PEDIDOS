"use client";

import * as D from "@radix-ui/react-dialog";
import { useEffect, useRef, type ComponentPropsWithoutRef } from "react";
import { cn } from "@/lib/utils";
import "./payment-skin.css";
import "./job-dialog-skin.css";

/** Superficie de las ventanas de Trabajos, incluidas las montadas en portales. */
export function JobDialogSurface({ className, ...props }: ComponentPropsWithoutRef<typeof D.Content>) {
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let timer: ReturnType<typeof setTimeout>;
    let active: Element | null = null;
    let candidate: Element | null = null;
    const schedule = (target: EventTarget | null) => {
      const element = target instanceof Element ? target.closest("button, a, .payment-block") : null;
      const next = element && root.contains(element) ? element : null;
      if (next === candidate) return;
      candidate = next;
      clearTimeout(timer);
      timer = setTimeout(() => {
        active?.removeAttribute("data-hover-priority");
        next?.setAttribute("data-hover-priority", "");
        active = next;
      }, 60);
    };
    const over = (event: PointerEvent) => { if (event.pointerType === "mouse") schedule(event.target); };
    const out = (event: PointerEvent) => { if (event.pointerType === "mouse") schedule(event.relatedTarget); };
    root.addEventListener("pointerover", over);
    root.addEventListener("pointerout", out);
    return () => {
      clearTimeout(timer);
      active?.removeAttribute("data-hover-priority");
      root.removeEventListener("pointerover", over);
      root.removeEventListener("pointerout", out);
    };
  }, []);
  return <D.Content {...props} ref={rootRef} className={cn("payment-skin job-dialog-skin", className)} />;
}
