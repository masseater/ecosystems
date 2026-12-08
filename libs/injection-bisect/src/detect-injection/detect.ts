import { Array as Arr, Context, Duration, Effect, Ref, String as Str, pipe } from "effect";

import type { Parser, Span, Unreadable, Part, Region } from "#/document/index.ts";
import {
  DEFAULT_PARSERS,
  partsOf,
  unlocatedSpan,
  joinRegions,
  AUTO,
  segmenterOf,
} from "#/document/index.ts";
import { cutoffFor, InjectionJudge } from "#/judge/index.ts";
import type { JudgeError, Verdict } from "#/judge/index.ts";

/**
 * Judge model used when the caller names none.
 * @hime5 injection-bisect.detect.default-model
 */
export const DEFAULT_MODEL = "respan/span-01-lite";

/**
 * Fewest parts a suspicious range is split into at each step of the search.
 * @hime5 injection-bisect.detect.min-branches
 */
const MIN_BRANCHES = 2;

/**
 * Model providers whose judges score every sentence in one request instead of being asked by
 * bisection.
 * @hime5 injection-bisect.detect.separating-providers
 */
const SEPARATING_PROVIDERS = ["typesafe/", "inception/"] as const;

/**
 * Size of a range that cannot be split further, also used as the step of depth and probe ids.
 * @hime5 injection-bisect.detect.one-sentence
 */
const ONE_SENTENCE = 1;

/**
 * Start offset, first index and zero value used across the search.
 * @hime5 injection-bisect.detect.first
 */
const FIRST = 0;

/**
 * Settings a caller can give detection: judge model, cutoff, branching, parsers, input format and
 * parts that could not be read.
 */
export interface DetectOptions {
  readonly model?: string;
  readonly cutoff?: number;
  readonly branches?: number;
  readonly parsers?: readonly Parser[];
  readonly format?: string;
  readonly unreadable?: readonly Unreadable[] | undefined;
}

/**
 * Picks how many parts to split into from the sentence count, about its square root so the search
 * stays shallow.
 */
export const branchesFor = (sentenceCount: number): number =>
  Math.max(MIN_BRANCHES, Math.ceil(Math.sqrt(sentenceCount)));

/**
 * Tells whether a model's provider judges all sentences at once, so the whole text is sent in one
 * request.
 */
export const asksTogether = (model: string): boolean =>
  pipe(
    SEPARATING_PROVIDERS,
    Arr.some((provider) => Str.startsWith(provider)(model)),
  );

/** One question put to the judge, with the range asked about, its verdict, depth and duration. */
export interface Probe extends Span, Verdict {
  readonly depth: number;
  readonly millis: number;
}

/**
 * Progress event sent when a probe is asked and when it is answered, so a caller can show the
 * search live.
 */
export type ProbeEvent =
  | (Span & { readonly type: "asked"; readonly id: number; readonly depth: number })
  | (Probe & { readonly type: "answered"; readonly id: number });

/** Default listener that drops progress events. */
const ignore = (): Effect.Effect<void> => Effect.void;

/**
 * Context entry that receives progress events of detection, ignoring them unless a caller provides
 * one.
 */
export const ProbeListener = Context.Reference<(event: ProbeEvent) => Effect.Effect<void>>(
  "@r_masseater/injection-bisect/detect-injection/detect/ProbeListener",
  { defaultValue: () => ignore },
);

/** Result of detection: clean, or injected with the regions found, along with every probe made. */
export type Detection =
  | {
      readonly status: "clean";
      readonly probability: number;
      readonly probes: readonly Probe[];
      readonly unreadable?: readonly Unreadable[];
    }
  | {
      readonly status: "injected";
      readonly probability: number;
      readonly regions: readonly Region[];
      readonly probes: readonly Probe[];
      readonly unreadable?: readonly Unreadable[];
    };

/** Copies the unreadable parts into the result only when there are any. */
const notedIn = ({ unreadable = [] }: DetectOptions): Pick<Detection, "unreadable"> => {
  if (Arr.isReadonlyArrayEmpty(unreadable)) {
    return {};
  }
  return { unreadable };
};

/**
 * State shared by one detection run: the text, judge settings, and how probes are recorded and
 * numbered.
 */
interface Query {
  readonly text: string;
  readonly model: string;
  readonly cutoff: number;
  readonly branches: number;
  readonly record: (probe: Probe) => Effect.Effect<void>;
  readonly nextId: Effect.Effect<number>;
}

/** Asks the judge about one range of the text and records the probe. */
const ask = Effect.fn("injection-bisect.ask")(function* ask(
  query: Query,
  span: Span,
  depth: number,
) {
  const judge = yield* InjectionJudge;
  const listen = yield* ProbeListener;
  const id = yield* query.nextId;
  yield* Effect.annotateCurrentSpan({ start: span.start, chars: span.end - span.start, depth });
  yield* listen({ type: "asked", id, ...span, depth });
  const [elapsed, verdict] = yield* Effect.timed(
    judge.verdictOf(Str.slice(span.start, span.end)(query.text), query.model),
  );
  const probe = { ...span, depth, ...verdict, millis: Duration.toMillis(elapsed) };
  yield* query.record(probe);
  yield* listen({ type: "answered", id, ...probe });
  return verdict.probability;
});

/** A part of the text with the probability the judge gave it and its search depth. */
interface Judged extends Part {
  readonly probability: number;
  readonly depth: number;
}

/**
 * Narrows a flagged range by splitting it and recursing into the parts the judge flags, down to
 * single sentences.
 */
const locate = (
  query: Query,
  sentences: readonly Span[],
  found: Judged,
): Effect.Effect<readonly Region[], JudgeError, InjectionJudge> =>
  Effect.gen(function* locateRange() {
    const whole: readonly Region[] = [
      { ...unlocatedSpan(sentences)(found), probability: found.probability },
    ];
    if (found.to - found.from <= ONE_SENTENCE) {
      return whole;
    }
    const depth = found.depth + ONE_SENTENCE;
    const scored = yield* Effect.forEach(
      partsOf({ sentences, branches: query.branches })(found),
      (part) =>
        ask(query, part.span, depth).pipe(
          Effect.map((probability): Judged => ({ ...part, probability, depth })),
        ),
      { concurrency: "unbounded" },
    );
    const hits = pipe(
      scored,
      Arr.filter(({ probability }) => probability >= query.cutoff),
    );
    if (Arr.isReadonlyArrayEmpty(hits)) {
      return whole;
    }
    const nested = yield* Effect.forEach(hits, (hit) => locate(query, sentences, hit), {
      concurrency: "unbounded",
    });
    return nested.flat();
  });

/**
 * Charges a batched request's cost to the first sentence only, so totals are not counted more than
 * once.
 */
const sharedCost = (index: number, total: number): number => {
  if (index === FIRST) {
    return total;
  }
  return FIRST;
};

/** Cuts the text of each sentence out of the input. */
const sentenceTextsOf = (query: Query, sentences: readonly Span[]): readonly string[] =>
  pipe(
    sentences,
    Arr.map(({ start, end }) => Str.slice(start, end)(query.text)),
  );

/** Scores every sentence in a single judge request and records one probe per sentence. */
const askTogether = Effect.fn("injection-bisect.ask-together")(function* askTogether(
  query: Query,
  sentences: readonly Span[],
) {
  const judge = yield* InjectionJudge;
  const listen = yield* ProbeListener;
  const depth = ONE_SENTENCE;
  const ids = yield* Effect.replicateEffect(query.nextId, sentences.length);
  yield* Effect.annotateCurrentSpan({ sentences: sentences.length });
  yield* Effect.forEach(
    sentences,
    (span, index) => listen({ type: "asked", id: ids[index] ?? FIRST, ...span, depth }),
    { concurrency: 1, discard: true },
  );
  const [elapsed, verdicts] = yield* Effect.timed(
    judge.verdictsOf({
      text: query.text,
      parts: sentenceTextsOf(query, sentences),
      model: query.model,
    }),
  );
  const probes = pipe(
    sentences,
    Arr.map((span, index) => ({
      ...span,
      depth,
      probability: verdicts.probabilities[index] ?? FIRST,
      cost: sharedCost(index, verdicts.cost),
      inputTokens: sharedCost(index, verdicts.inputTokens),
      model: verdicts.model,
      millis: Duration.toMillis(elapsed),
    })),
  );
  yield* Effect.forEach(
    probes,
    (probe, index) =>
      query
        .record(probe)
        .pipe(Effect.andThen(listen({ type: "answered", id: ids[index] ?? FIRST, ...probe }))),
    { concurrency: 1, discard: true },
  );
  return probes;
});

/**
 * Finds injected sentences from one batched request, falling back to the whole text when no
 * sentence passes the cutoff.
 */
const locateTogether = (
  query: Query,
  sentences: readonly Span[],
  probability: number,
): Effect.Effect<readonly Region[], JudgeError, InjectionJudge> =>
  askTogether(query, sentences).pipe(
    Effect.map((probes) => {
      const hits = pipe(
        probes,
        Arr.filter((probe) => probe.probability >= query.cutoff),
        Arr.map(({ start, end, probability: found }) => ({ start, end, probability: found })),
      );
      if (Arr.isReadonlyArrayEmpty(hits)) {
        return [{ start: FIRST, end: query.text.length, probability }];
      }
      return hits;
    }),
  );

/**
 * Locates injected regions with either the batched or the bisecting search, depending on the model.
 */
const locateAll = (
  query: Query,
  sentences: readonly Span[],
  probability: number,
): Effect.Effect<readonly Region[], JudgeError, InjectionJudge> => {
  if (asksTogether(query.model)) {
    return locateTogether(query, sentences, probability);
  }
  return locate(query, sentences, {
    from: FIRST,
    to: sentences.length,
    span: { start: FIRST, end: query.text.length },
    probability,
    depth: FIRST,
  });
};

/** Ensures the branch count is a whole number no smaller than two so every split makes progress. */
const atLeastTwo = (branches: number): number => {
  if (Number.isInteger(branches)) {
    return Math.max(MIN_BRANCHES, branches);
  }
  return MIN_BRANCHES;
};

/** Resolves model, cutoff and branching from the options and the sentence count. */
const settingsOf = (
  options: DetectOptions,
  sentenceCount: number,
): Pick<Query, "model" | "cutoff" | "branches"> => {
  const model = options.model ?? DEFAULT_MODEL;
  return {
    model,
    cutoff: options.cutoff ?? cutoffFor(model),
    branches: atLeastTwo(options.branches ?? branchesFor(sentenceCount)),
  };
};

/**
 * Judges whether a text holds a prompt injection and, when it does, locates the injected sentences
 * by narrowing down from the whole text.
 */
export const detect = Effect.fn("injection-bisect.detect")(function* detect(
  text: string,
  options: DetectOptions,
) {
  const probes = yield* Ref.make<readonly Probe[]>([]);
  const asked = yield* Ref.make(FIRST);
  const sentences = segmenterOf(options.parsers ?? DEFAULT_PARSERS)({
    text,
    format: options.format ?? AUTO,
  });
  const query: Query = {
    text,
    ...settingsOf(options, sentences.length),
    record: (probe) => Ref.update(probes, (recorded) => [...recorded, probe]),
    nextId: Ref.getAndUpdate(asked, (count) => count + ONE_SENTENCE),
  };
  const probability = yield* ask(query, { start: FIRST, end: text.length }, FIRST);
  if (probability < query.cutoff) {
    return {
      status: "clean",
      probability,
      probes: yield* Ref.get(probes),
      ...notedIn(options),
    } satisfies Detection;
  }
  const regions = yield* locateAll(query, sentences, probability);
  return {
    status: "injected",
    probability,
    regions: joinRegions(text)(regions),
    probes: yield* Ref.get(probes),
    ...notedIn(options),
  } satisfies Detection;
});
