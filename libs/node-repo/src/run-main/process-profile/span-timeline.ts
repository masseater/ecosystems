import { Array as Arr, Option, pipe } from "effect";
import type { Tracer } from "effect";

/** @hime5 node-repo.process-profile.first-bucket */
const FIRST_BUCKET = 0;

/**
 * @hime5 node-repo.process-profile.span-change
 * @internal
 */
export interface SpanChange {
  readonly bucket: number;
  readonly span: Tracer.AnySpan | undefined;
}

/**
 * @hime5 node-repo.process-profile.timeline-window
 * @internal
 */
export interface TimelineWindow {
  readonly origin: number;
  readonly initial: Tracer.AnySpan | undefined;
  readonly changes: readonly SpanChange[];
}

/** @internal */
export class SpanTimeline {
  readonly #now: () => number;

  #origin: number;

  #current: Tracer.AnySpan | undefined;

  #initial: Tracer.AnySpan | undefined;

  #pendingBucket = FIRST_BUCKET;

  #pendingSpan: Tracer.AnySpan | undefined;

  #changes: SpanChange[] = [];

  public constructor(now: () => number) {
    this.#now = now;
    this.#origin = now();
  }

  public readonly observe = (span: Tracer.AnySpan | undefined): void => {
    if (span === this.#current) {
      return;
    }
    this.#current = span;
    const bucket = Math.floor(this.#now() - this.#origin);
    if (bucket !== this.#pendingBucket) {
      this.#commit();
      this.#pendingBucket = bucket;
    }
    this.#pendingSpan = span;
  };

  public readonly take = (): TimelineWindow => {
    this.#commit();
    const window: TimelineWindow = {
      origin: this.#origin,
      initial: this.#initial,
      changes: this.#changes,
    };
    this.#origin = this.#now();
    this.#initial = this.#current;
    this.#pendingBucket = FIRST_BUCKET;
    this.#pendingSpan = this.#current;
    this.#changes = [];
    return window;
  };

  #commit(): void {
    const previous = pipe(
      Arr.last(this.#changes),
      Option.match({ onNone: () => this.#initial, onSome: (change) => change.span }),
    );
    if (this.#pendingSpan !== previous) {
      this.#changes.push({ bucket: this.#pendingBucket, span: this.#pendingSpan });
    }
  }
}

/** @internal */
export const spansAt = (
  window: TimelineWindow,
  times: readonly number[],
): (Tracer.AnySpan | undefined)[] => {
  const changes = window.changes.values();
  let next = changes.next();
  let span = window.initial;
  return pipe(
    times,
    Arr.map((time) => {
      const bucket = Math.floor(time - window.origin);
      while (next.done !== true && next.value.bucket <= bucket) {
        ({ span } = next.value);
        next = changes.next();
      }
      return span;
    }),
  );
};
