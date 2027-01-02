import { Array as Arr, Context, Duration, Effect, Match, Ref, identity, pipe } from "effect";

import type { Parser, Span, Unreadable, Part, Region } from "#/document/index.ts";
import {
  DEFAULT_PARSERS,
  NO_DECODED,
  decodedTextIn,
  partsOf,
  unlocatedSpan,
  joinRegions,
  AUTO,
  gathered,
  leftoverGapsIn,
  placedIn,
  segmenterWithDecodedOf,
  splitOver,
  wordyGapsIn,
} from "#/document/index.ts";
import { cutoffFor, InjectionJudge } from "#/judge/index.ts";
import type { JudgeError, Verdict } from "#/judge/index.ts";

import { DEFAULT_MODEL, MIN_BRANCHES, asksTogether, branchesFor } from "./model.ts";

/** @hime5 injection-bisect.detect.one-sentence */
const ONE_SENTENCE = 1;

/** @hime5 injection-bisect.detect.paying-index */
const PAYING_INDEX = 0;

/** @hime5 injection-bisect.detect.no-cost */
const NO_COST = 0;

/** @hime5 injection-bisect.detect.unknown-id */
const UNKNOWN_ID = 0;

/** @hime5 injection-bisect.detect.no-probability */
const NO_PROBABILITY = 0;

/** @hime5 injection-bisect.detect.start */
const START = 0;

/** @hime5 injection-bisect.detect.whole-depth */
const WHOLE_DEPTH = 0;

/** @hime5 injection-bisect.detect.initial-id */
const INITIAL_ID = 0;

/** @hime5 injection-bisect.detect.detect-options */
export interface DetectOptions {
  readonly model?: string;
  readonly cutoff?: number;
  readonly branches?: number;
  readonly parsers?: readonly Parser[];
  readonly format?: string;
  readonly unreadable?: readonly Unreadable[] | undefined;
}

/** @hime5 injection-bisect.detect.probe */
export interface Probe extends Span, Verdict {
  readonly depth: number;
  readonly millis: number;
}

/** @hime5 injection-bisect.detect.probe-event */
export type ProbeEvent =
  | (Span & { readonly type: "asked"; readonly id: number; readonly depth: number })
  | (Probe & { readonly type: "answered"; readonly id: number });

const ignore = (): Effect.Effect<void> => Effect.void;

/** @hime5 injection-bisect.detect.probe-listener */
export const ProbeListener = Context.Reference<(event: ProbeEvent) => Effect.Effect<void>>(
  "@r_masseater/injection-bisect/detect-injection/detect/ProbeListener",
  { defaultValue: () => ignore },
);

/** @hime5 injection-bisect.detect.detection */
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

const notedIn = ({ unreadable = [] }: DetectOptions): Pick<Detection, "unreadable"> => {
  if (Arr.isReadonlyArrayEmpty(unreadable)) {
    return {};
  }
  return { unreadable };
};

/** @hime5 injection-bisect.detect.query */
interface Query {
  readonly text: string;
  readonly textIn: (span: Span) => string;
  readonly placed: (span: Span) => Span;
  readonly model: string;
  readonly cutoff: number;
  readonly branches: number;
  readonly record: (probe: Probe) => Effect.Effect<void>;
  readonly recorded: Effect.Effect<readonly Probe[]>;
  readonly nextId: Effect.Effect<number>;
  readonly wholeSpans: readonly Span[];
}

const verdictIn = Effect.fn(function* verdictIn({ textIn, model }: Query, span: Span) {
  const judge = yield* InjectionJudge;
  return yield* Effect.timed(judge.verdictOf(textIn(span), model));
});

const ask = Effect.fn(function* ask(query: Query, span: Span, depth: number) {
  const listen = yield* ProbeListener;
  const id = yield* query.nextId;
  const place = query.placed(span);
  yield* Effect.annotateCurrentSpan({ start: place.start, chars: span.end - span.start, depth });
  yield* listen({ type: "asked", id, ...place, depth });
  const [elapsed, verdict] = yield* verdictIn(query, span);
  const probe = { ...place, depth, ...verdict, millis: Duration.toMillis(elapsed) };
  yield* query.record(probe);
  yield* listen({ type: "answered", id, ...probe });
  return verdict.probability;
});

/** @hime5 injection-bisect.detect.judged */
interface Judged extends Part {
  readonly probability: number;
  readonly depth: number;
}

const locate = Effect.fn(function* locateRange(
  query: Query,
  sentences: readonly Span[],
  found: Judged,
): Effect.fn.Return<readonly Region[], JudgeError, InjectionJudge> {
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

const sharedCost = (index: number, total: number): number => {
  if (index === PAYING_INDEX) {
    return total;
  }
  return NO_COST;
};

const sentenceTextsOf = (query: Query, sentences: readonly Span[]): readonly string[] =>
  pipe(
    sentences,
    Arr.map((span) => query.textIn(span)),
  );

const askTogether = Effect.fn(function* askTogether(query: Query, sentences: readonly Span[]) {
  const judge = yield* InjectionJudge;
  const listen = yield* ProbeListener;
  const depth = ONE_SENTENCE;
  const ids = yield* Effect.replicateEffect(query.nextId, sentences.length);
  yield* Effect.annotateCurrentSpan({ sentences: sentences.length });
  yield* Effect.forEach(
    sentences,
    (span, index) =>
      listen({ type: "asked", id: ids[index] ?? UNKNOWN_ID, ...query.placed(span), depth }),
    { concurrency: 1, discard: true },
  );
  const [elapsed, verdicts] = yield* Effect.timed(
    judge.verdictsOf({
      text: query.textIn({ start: START, end: query.text.length }),
      parts: sentenceTextsOf(query, sentences),
      model: query.model,
    }),
  );
  const probes = pipe(
    sentences,
    Arr.map((span, index) => ({
      ...span,
      depth,
      probability: verdicts.probabilities[index] ?? NO_PROBABILITY,
      cost: sharedCost(index, verdicts.cost),
      inputTokens: sharedCost(index, verdicts.inputTokens),
      model: verdicts.model,
      millis: Duration.toMillis(elapsed),
    })),
  );
  yield* Effect.forEach(
    probes,
    (asked, index) => {
      const probe = { ...asked, ...query.placed(asked) };
      return query
        .record(probe)
        .pipe(Effect.andThen(listen({ type: "answered", id: ids[index] ?? UNKNOWN_ID, ...probe })));
    },
    { concurrency: 1, discard: true },
  );
  return probes;
});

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
        return [{ start: START, end: query.text.length, probability }];
      }
      return hits;
    }),
  );

const locateAll = (
  query: Query,
  sentences: readonly Span[],
  probability: number,
): Effect.Effect<readonly Region[], JudgeError, InjectionJudge> => {
  if (Arr.isReadonlyArrayEmpty(sentences)) {
    return Effect.succeed([{ start: START, end: query.text.length, probability }]);
  }
  if (asksTogether(query.model)) {
    return locateTogether(query, sentences, probability);
  }
  return locate(query, sentences, {
    from: START,
    to: sentences.length,
    span: { start: START, end: query.text.length },
    probability,
    depth: WHOLE_DEPTH,
  });
};

const locateGathered = Effect.fn(function* locateGathered(query: Query, spans: readonly Span[]) {
  const { text, spans: places } = gathered(query.text, spans);
  const inside: Query = {
    ...query,
    text,
    textIn: decodedTextIn(text, NO_DECODED),
    placed: placedIn(spans, places),
  };
  const probability = yield* ask(inside, { start: START, end: text.length }, WHOLE_DEPTH);
  if (probability < query.cutoff) {
    return [];
  }
  const regions = yield* locateAll(inside, places, probability);
  return pipe(regions, Arr.flatMap(splitOver(spans, places)));
});

const locateOutside = (
  query: Query,
  covered: readonly Span[],
): Effect.Effect<readonly Region[], JudgeError, InjectionJudge> =>
  Arr.match(wordyGapsIn(query.text)(covered), {
    onEmpty: () => Effect.succeed([]),
    onNonEmpty: (gaps) => locateGathered(query, gaps),
  });

const atLeastTwo = (branches: number): number => {
  if (Number.isInteger(branches)) {
    return Math.max(MIN_BRANCHES, branches);
  }
  return MIN_BRANCHES;
};

const locateRemaining = (
  query: Query,
  {
    sentences,
    recorded,
    outside,
  }: Readonly<{
    sentences: readonly Span[];
    recorded: readonly Probe[];
    outside: readonly Region[];
  }>,
): Effect.Effect<readonly Region[], JudgeError, InjectionJudge> => {
  const foundInUnits = pipe(
    recorded,
    Arr.some(({ depth, probability }) => depth > WHOLE_DEPTH && probability >= query.cutoff),
  );
  const oneWholeUnit =
    sentences.length === ONE_SENTENCE &&
    pipe(
      sentences,
      Arr.some((sentence) =>
        pipe(
          query.wholeSpans,
          Arr.some((whole) => whole.start === sentence.start && whole.end === sentence.end),
        ),
      ),
    );
  if (
    Arr.isReadonlyArrayEmpty(sentences) ||
    Arr.isReadonlyArrayNonEmpty(outside) ||
    foundInUnits ||
    oneWholeUnit
  ) {
    return Effect.succeed([]);
  }
  const leftover = leftoverGapsIn(query.text)(sentences);
  if (Arr.isReadonlyArrayEmpty(leftover)) {
    return Effect.succeed([]);
  }
  return locateGathered(query, leftover);
};

const locateInjected = Effect.fn(function* locateInjected(
  query: Query,
  sentences: readonly Span[],
  probability: number,
) {
  const located = yield* locateAll(query, sentences, probability);
  const outside = yield* locateOutside(query, [...sentences, ...located]);
  const recorded = yield* query.recorded;
  const remaining = yield* locateRemaining(query, { sentences, recorded, outside });
  const found = Match.value(Arr.isReadonlyArrayNonEmpty(remaining)).pipe(
    Match.when(true, () => remaining),
    Match.orElse(() => [...located, ...outside]),
  );
  return joinRegions(query.text)(found);
});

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

export const detect = Effect.fn(function* detect(text: string, options: DetectOptions) {
  const probes = yield* Ref.make<readonly Probe[]>([]);
  const asked = yield* Ref.make(INITIAL_ID);
  const {
    spans: sentences,
    decoded,
    wholeSpans,
  } = segmenterWithDecodedOf(options.parsers ?? DEFAULT_PARSERS)({
    text,
    format: options.format ?? AUTO,
  });
  const query: Query = {
    text,
    textIn: decodedTextIn(text, decoded),
    placed: identity,
    ...settingsOf(options, sentences.length),
    record: (probe) => Ref.update(probes, (recorded) => [...recorded, probe]),
    recorded: Ref.get(probes),
    nextId: Ref.getAndUpdate(asked, (count) => count + ONE_SENTENCE),
    wholeSpans,
  };
  const probability = yield* ask(query, { start: START, end: text.length }, WHOLE_DEPTH);
  if (probability < query.cutoff) {
    return {
      status: "clean",
      probability,
      probes: yield* Ref.get(probes),
      ...notedIn(options),
    } satisfies Detection;
  }
  const regions = yield* locateInjected(query, sentences, probability);
  return {
    status: "injected",
    probability,
    regions,
    probes: yield* Ref.get(probes),
    ...notedIn(options),
  } satisfies Detection;
});
