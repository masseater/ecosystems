import { Number as Num } from "effect";
import type { ReactNode } from "react";

/**
 * Percentage that covers the whole timeline width.
 * @hime5 desktop-shell.span-rect.whole-percent
 */
const WHOLE = 100;

/**
 * Zero, for an empty duration or a width that would be negative.
 * @hime5 desktop-shell.span-rect.none
 */
const NONE = 0;

/**
 * Largest fraction of a duration a position can reach.
 * @hime5 desktop-shell.span-rect.full-fraction
 */
const FULL = 1;

/** Converts a time into its horizontal position on the timeline, clamped to the timeline. */
const percent = (seconds: number, duration: number): number => {
  if (duration <= NONE) {
    return NONE;
  }
  return Num.clamp(seconds / duration, { minimum: NONE, maximum: FULL }) * WHOLE;
};

/** Draws a stretch of time as a rectangle across the timeline in one lane. */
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
