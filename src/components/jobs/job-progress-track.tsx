"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { animate, motion, useMotionValue, useReducedMotion, useTransform, type AnimationPlaybackControls } from "motion/react";

export function JobProgressTrack({ current, count, children, muted }: {
  current: number;
  count: number;
  children: ReactNode;
  muted: boolean;
}) {
  const reduced = useReducedMotion();
  const head = useMotionValue(current);
  const tail = useMotionValue(current);
  const previous = useRef(current);
  const runs = useRef<AnimationPlaybackControls[]>([]);
  useEffect(() => {
    const start = previous.current;
    previous.current = current;
    runs.current.forEach((run) => run.stop());
    if (reduced) {
      head.jump(current);
      tail.jump(current);
      return;
    }
    if (start === current) return;
    const duration = ((Math.abs(current - start) - 1) * 120 + 240) / 1000;
    runs.current = [
      animate(head, current, { duration, ease: [.77, 0, .175, 1] }),
      animate(tail, current, { duration, ease: [.77, 0, .175, 1], delay: .12 }),
    ];
    return () => runs.current.forEach((run) => run.stop());
  }, [current, reduced, head, tail]);
  const clip = useTransform([head, tail], ([h, t]: number[]) => {
    const left = ((Math.min(h, t) + .5) / count) * 100;
    const right = 100 - ((Math.max(h, t) + .5) / count) * 100;
    return `inset(0 calc(${right}% - 22px) 0 calc(${left}% - 22px) round 22px)`;
  });
  return <ol aria-label="Estado del trabajo" className={"relative hidden md:grid " + (muted ? "opacity-70" : "")} style={{ gridTemplateColumns: `repeat(${count}, minmax(0,1fr))` }}>
    <li aria-hidden="true" className="pointer-events-none absolute inset-x-0 -top-1 h-11">
      <motion.span className="absolute inset-0 bg-fg/10" style={{ clipPath: clip }} />
    </li>
    {children}
  </ol>;
}
