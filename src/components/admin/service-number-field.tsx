"use client";
/**
 * Number Field (Dotmira catalog)
 * Author: joncoronel
 * Source: Cubby UI
 * License: MIT
 * Credits: Cubby UI — Copyright (c) 2026 joncoronel, MIT License
 * Retrieved: 2026-11-16. Dotmira added this header; the code below is unchanged.
 * Database: Dotmira Catalog © IP A. O. Ivanenko
 * Ref: dm-0d74547c240471a5
 * License text:
 * MIT License
 * 
 * Copyright (c) 2026 joncoronel
 * 
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 * 
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 * 
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

import { useEffect, useRef, useState } from "react";
import { NumberField } from "@base-ui/react/number-field";
import { Minus, Plus } from "lucide-react";

/** Adaptación del Number Field de Cubby UI a Servicios. */
export function ServiceNumberField({ value, onCommit, onValueChange, label, min = 0, max = 999999, unit, step = 1, decimals, compact = false, money = false, disabled = false }: {
  value: number;
  onCommit: (value: number) => void;
  /** Edición en borrador: notifica de inmediato y no programa guardados diferidos. */
  onValueChange?: (value: number | null) => void;
  label: string;
  min?: number;
  max?: number;
  unit?: string;
  step?: number;
  decimals?: number;
  compact?: boolean;
  money?: boolean;
  disabled?: boolean;
}) {
  const [local, setLocal] = useState<number | null>(value);
  const [seen, setSeen] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  if (seen !== value) { setSeen(value); setLocal(value); }
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  return <NumberField.Root value={local} min={min} max={max} step={step} disabled={disabled} format={decimals === undefined ? undefined : { minimumFractionDigits: decimals, maximumFractionDigits: decimals }} aria-label={label}
    onValueChange={(next) => { setLocal(next); onValueChange?.(next); }}
    onValueCommitted={(next) => {
      if (timer.current) clearTimeout(timer.current);
      if (!onValueChange && next !== null && next !== value) timer.current = setTimeout(() => onCommit(next), 700);
    }}>
    <NumberField.Group data-compact={compact || undefined} data-money={money || undefined} className="service-number-group inline-flex h-11 w-fit items-stretch gap-0.5 rounded-xl border border-border bg-hover p-0.5 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-border-strong">
      <NumberField.Decrement aria-label={"Reducir " + label} className="grid w-10 shrink-0 place-items-center rounded-[9px] text-muted hover:bg-surface hover:text-fg focus-visible:outline-2 focus-visible:outline-fg disabled:opacity-35"><Minus className="size-4" /></NumberField.Decrement>
      <span className="flex min-w-0 items-center gap-1">
        <NumberField.Input aria-label={label} className="w-14 min-w-0 self-stretch border-2 border-transparent bg-transparent px-1 text-center text-base font-medium tabular-nums outline-none" />
        <span className="pointer-events-none pr-2 text-xs text-muted">{unit}</span>
      </span>
      <NumberField.Increment aria-label={"Aumentar " + label} className="grid w-10 shrink-0 place-items-center rounded-[9px] text-muted hover:bg-surface hover:text-fg focus-visible:outline-2 focus-visible:outline-fg disabled:opacity-35"><Plus className="size-4" /></NumberField.Increment>
    </NumberField.Group>
  </NumberField.Root>;
}
