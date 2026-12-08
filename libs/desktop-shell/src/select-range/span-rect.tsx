import { Number as Num } from "effect";
import type { ReactNode } from "react";

/** @hime5 desktop-shell.span-rect.whole-percent Percentage that covers the whole timeline width. */
const WHOLE = 100;

/** @hime5 desktop-shell.span-rect.none Zero, for an empty duration or a width that would be negative. */
const NONE = 0;

/** @hime5 desktop-shell.span-rect.full-fraction Largest fraction of a duration a position can reach. */
const FULL = 1;

const percent = (seconds: number, duration: number): number => {
  if (duration <= NONE) {
    return NONE;
  }
  return Num.clamp(seconds / duration, { minimum: NONE, maximum: FULL }) * WHOLE;
};

export const SpanRect = ({
  from,
  to,
  duration,
  lane,
  className,
}: Readonly<{
  from: number;
  to: number;
  duration: number;
  lane: Readonly<{ y: string; height: string }>;
  className: string;
}>): ReactNode => (
  <rect
    x={`${percent(from, duration)}%`}
    width={`${Math.max(percent(to, duration) - percent(from, duration), NONE)}%`}
    y={lane.y}
    height={lane.height}
    className={className}
  />
);
