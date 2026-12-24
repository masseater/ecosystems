import { useAtomSet } from "@effect/atom-react";
import { MutableRef, Number as Num, Option, Record as Rec, pipe } from "effect";
import { constVoid } from "effect/Function";
import { useCallback, useMemo } from "react";

import { rangeAtom, spanOf } from "#/select-range/range.ts";
import type { Range } from "#/select-range/range.ts";

/** @hime5 desktop-shell.use-scrub.drag-threshold */
const DRAG_PIXELS = 4;

/** @hime5 desktop-shell.use-scrub.track-start */
const NONE = 0;

/** @hime5 desktop-shell.use-scrub.track-end */
const FULL = 1;

/** @hime5 desktop-shell.use-scrub.press */
type Press = Readonly<{ seconds: number; x: number; dragged: boolean }>;

/** @hime5 desktop-shell.use-scrub.scrubbing */
type Scrubbing = Readonly<{
  element: HTMLDivElement;
  duration: number;
  seek: (seconds: number) => void;
  select: (range: Range) => void;
  pressed: () => Option.Option<Press>;
  press: (next: Option.Option<Press>) => void;
}>;

const secondsAt = ({ element, duration }: Scrubbing, x: number): number => {
  const { left, width } = element.getBoundingClientRect();
  return Num.clamp((x - left) / Math.max(width, FULL), { minimum: NONE, maximum: FULL }) * duration;
};

/** @hime5 desktop-shell.use-scrub.main-button */
const MAIN_BUTTON = 0;

const down = (scrubbing: Scrubbing, event: PointerEvent): void => {
  if (event.button !== MAIN_BUTTON || scrubbing.duration <= NONE) {
    return;
  }
  scrubbing.element.setPointerCapture(event.pointerId);
  scrubbing.press(
    Option.some({
      seconds: secondsAt(scrubbing, event.clientX),
      x: event.clientX,
      dragged: false,
    }),
  );
};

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

const up = (scrubbing: Scrubbing, event: PointerEvent): void => {
  const press = scrubbing.pressed();
  if (Option.isSome(press) && !press.value.dragged) {
    scrubbing.seek(secondsAt(scrubbing, event.clientX));
  }
  scrubbing.press(Option.none());
};

const cancel = (scrubbing: Scrubbing): void => {
  scrubbing.press(Option.none());
};

/** @hime5 desktop-shell.use-scrub.pointer-handlers */
const POINTER_HANDLERS = {
  pointerdown: down,
  pointermove: move,
  pointerup: up,
  pointercancel: cancel,
} as const;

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
