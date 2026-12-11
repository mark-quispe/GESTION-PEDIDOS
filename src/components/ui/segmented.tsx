"use client";

import type { ReactNode } from "react";
import { SegmentedControl, SegmentedControlItem } from "./ui-sdk-segmented-control";

export type SegmentOption<T extends string> = {
  value: T;
  label: ReactNode;
  disabled?: boolean;
  id?: string;
  controls?: string;
};

export function Segmented<T extends string>({
  value, onChange, options, className, size = "md", label, orientation = "horizontal",
}: {
  value: T | null;
  onChange: (value: T) => void;
  options: SegmentOption<T>[];
  className?: string;
  size?: "sm" | "md";
  label: string;
  orientation?: "horizontal" | "vertical";
}) {
  return (
    <SegmentedControl<T>
      aria-label={label}
      orientation={orientation}
      value={value}
      onValueChange={(next) => { if (next !== null) onChange(next); }}
      size={size === "sm" ? "sm" : "default"}
      className={className}
    >
      {options.map((option) => (
        <SegmentedControlItem key={option.value} value={option.value} disabled={option.disabled} id={option.id} aria-controls={option.controls}>
          {() => option.label}
        </SegmentedControlItem>
      ))}
    </SegmentedControl>
  );
}
