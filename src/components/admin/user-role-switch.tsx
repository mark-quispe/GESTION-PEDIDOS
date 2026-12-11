"use client";

import { motion, useReducedMotion } from "motion/react";
import { useState } from "react";
import { cn } from "@/lib/utils";

/** Variante animada de los interruptores de roles de Usuarios. */
export function UserRoleSwitch({ on, onChange, label, disabled, implied, onBlocked }: {
  on: boolean;
  onChange?: (value: boolean) => void;
  label: string;
  disabled?: boolean;
  implied?: boolean;
  onBlocked?: () => void;
}) {
  const reduced = useReducedMotion();
  const [pressed, setPressed] = useState(false);
  const locked = disabled || implied;
  const release = () => setPressed(false);
  return (
    <motion.button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={locked && !onBlocked}
      aria-disabled={locked || undefined}
      initial={false}
      onClick={() => { if (locked) onBlocked?.(); else onChange?.(!on); }}
      onPointerDown={(event) => { if (event.button === 0) setPressed(true); }}
      onPointerUp={release}
      onPointerLeave={release}
      onPointerCancel={release}
      onBlur={release}
      onKeyDown={(event) => { if (event.key === " " || event.key === "Enter") setPressed(true); }}
      onKeyUp={release}
      className={cn(
        "inline-flex h-8 w-14 shrink-0 cursor-pointer items-center rounded-full px-1 transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-fg disabled:cursor-default disabled:opacity-100 motion-reduce:transition-none",
        on ? (implied ? "bg-faint" : "bg-fg") : "bg-border",
      )}
    >
      <motion.span
        className={cn("pointer-events-none block size-6 shrink-0 rounded-full shadow-md", on ? "bg-bg" : "bg-muted")}
        animate={{ x: on ? 24 : 0, scale: pressed && !locked && !reduced ? .9 : 1 }}
        initial={false}
        transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 800, damping: 80, mass: 4 }}
      />
    </motion.button>
  );
}
