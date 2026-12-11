"use client";

import { SegmentedControl, SegmentedControlItem } from "@/components/ui/ui-sdk-segmented-control";

type View = "semana" | "mes";

export function CalendarViewControl({ value, onChange }: { value: View; onChange: (view: View) => void }) {
  return (
    <div className="flex w-56 max-w-full flex-col gap-2">
      <SegmentedControl<View>
        aria-label="Vista del calendario"
        value={value}
        onValueChange={(next) => { if (next && next !== value) onChange(next); }}
        className="w-full"
      >
        <SegmentedControlItem value="semana">Semana</SegmentedControlItem>
        <SegmentedControlItem value="mes">Mes</SegmentedControlItem>
      </SegmentedControl>
    </div>
  );
}
