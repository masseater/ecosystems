import { useAtomSet } from "@effect/atom-react";
import { MutableRef, Number as Num, Option, Record as Rec, pipe } from "effect";
import { constVoid } from "effect/Function";
import { useCallback, useMemo } from "react";

import { rangeAtom, spanOf } from "#/select-range/range.ts";
import type { Range } from "#/select-range/range.ts";

/**
 * Pointer travel that turns a click into a range drag.
 * @hime5 desktop-shell.use-scrub.drag-threshold
 */
const DRAG_PIXELS = 4;

/**
 * Start of the track as a fraction of its width.
 * @hime5 desktop-shell.use-scrub.track-start
 */
const NONE = 0;

/**
 * End of the track as a fraction of its width, also a floor for a zero width.
 * @hime5 desktop-shell.use-scrub.track-end
 */
const FULL = 1;

/** Where a pointer went down on the track and whether it has moved enough to drag. */
type Press = Readonly<{ seconds: number; x: number; dragged: boolean }>;

/** Track element, song length and callbacks a scrub gesture works with. */
type Scrubbing = Readonly<{
  element: HTMLDivElement;
  duration: number;
  seek: (seconds: number) => void;
  select: (range: Range) => void;
  pressed: () => Option.Option<Press>;
  press: (next: Option.Option<Press>) => void;
}>;

/** Converts a pointer position on the track to a song time. */
const secondsAt = ({ element, duration }: Scrubbing, x: number): number => {
  const { left, width } = element.getBoundingClientRect();
  return Num.clamp((x - left) / Math.max(width, FULL), { minimum: NONE, maximum: FULL }) * duration;
};

/** Starts a gesture by capturing the pointer and remembering where it pressed. */
const down = (scrubbing: Scrubbing, event: PointerEvent): void => {
  scrubbing.element.setPointerCapture(event.pointerId);
  scrubbing.press(
    Option.some({
      seconds: secondsAt(scrubbing, event.clientX),
      x: event.clientX,
      dragged: false,
    }),
  );
};

/** Selects the range between the press and the pointer once the drag passes its threshold. */
const move = (scrubbing: Scrubbing, event: PointerEvent): void => {
  const press = scrubbing.pressed();
  if (Option.isNone(press)) {
    return;
  }
  const { seconds, x, dragged } = press.value;
  if (dragged || Math.abs(event.clientX - x) >= DRAG_PIXELS) {
    scrubbing.press(Option.some({ seconds, x, dragged: true }));
    scrubbing.select(spanOf([seconds, secondsAt(scrubbing, event.clientX)]));
  }
};

/** Ends a gesture, seeking to the point when the pointer did not drag. */
const up = (scrubbing: Scrubbing, event: PointerEvent): void => {
  const press = scrubbing.pressed();
  if (Option.isSome(press) && !press.value.dragged) {
    scrubbing.seek(secondsAt(scrubbing, event.clientX));
  }
  scrubbing.press(Option.none());
};

/**
 * Gesture steps run for each pointer event the track listens to.
 * @hime5 desktop-shell.use-scrub.pointer-handlers
 */
const POINTER_HANDLERS = {
  pointerdown: down,
  pointermove: move,
  pointerup: up,
} as const;

/** Attaches the gesture handlers to the track and returns their removal. */
const listen = (scrubbing: Scrubbing): (() => void) => {
  const bound = pipe(
    POINTER_HANDLERS,
    Rec.map((handle) => (event: PointerEvent): void => {
      handle(scrubbing, event);
    }),
  );
  const entries = Rec.toEntries(bound);
  for (const [type, listener] of entries) {
    scrubbing.element.addEventListener(type, listener);
  }
  return (): void => {
    for (const [type, listener] of entries) {
      scrubbing.element.removeEventListener(type, listener);
    }
  };
};

/**
 * Hook giving a ref callback that lets a track be clicked to seek and dragged to select a range.
 */
export const useScrub = ({
  duration,
  seek,
}: Readonly<{ duration: number; seek: (seconds: number) => void }>): ((
  element: HTMLDivElement | null,
) => () => void) => {
  const setRange = useAtomSet(rangeAtom);
  const press = useMemo(() => MutableRef.make(Option.none<Press>()), []);
  return useCallback(
    (element: HTMLDivElement | null): (() => void) =>
      Option.match(Option.fromNullishOr(element), {
        onNone: () => constVoid,
        onSome: (found) =>
          listen({
            element: found,
            duration,
            seek,
            pressed: () => MutableRef.get(press),
            press: (next) => {
              MutableRef.set(press, next);
            },
            select: (range) => {
              setRange(Option.some(range));
            },
          }),
      }),
    [duration, seek, setRange, press],
  );
};
