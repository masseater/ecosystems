import { NodeFileSystem, NodePath } from "@effect/platform-node-shared";
import { expect, layer } from "@effect/vitest";
import { Array as Arr, Effect, Exit, FileSystem, Layer, Option, Path, Schema, pipe } from "effect";

import cases from "./fixtures/dawtool/cases.json" with { type: "json" };
import { readAlsDocument } from "./live-set.ts";
import type { LiveSet } from "./live-set.ts";
import { secondsAt } from "./tempo-map.test.support.ts";
import { locatorsOf, tempoEnvelopeOf, tempoPointsOf, tempoSegmentsOf } from "./tempo-map.ts";

/** @hime5 fumx.test.tempo-map.digits Decimal places to which tempo values and marker times must match the dawtool fixture expectations. */
const DIGITS = 5;

/** @hime5 fumx.test.tempo-map.files Node file system and path services the fixture Live Sets are read through. */
const files = Layer.mergeAll(NodeFileSystem.layer, NodePath.layer);

const TempoPointSchema = Schema.Tuple([Schema.Finite, Schema.Finite]);

const MarkerSchema = Schema.Tuple([Schema.Finite, Schema.String]);

const CaseSchema = Schema.Struct({
  name: Schema.String,
  file: Schema.String,
  theoretical: Schema.Boolean,
  unreadable: Schema.Boolean,
  tempo: TempoPointSchema.pipe(Schema.Array, Schema.NullOr),
  markers: MarkerSchema.pipe(Schema.Array, Schema.NullOr),
});

type Case = typeof CaseSchema.Type;

const isCases = Schema.is(Schema.Array(CaseSchema));

/** @hime5 fumx.test.tempo-map.typed-cases Fixture entries narrowed to their checked shape, or none when the JSON does not match, so every case becomes a test. */
const typedCases: readonly Case[] = pipe(
  Option.liftPredicate(cases, isCases),
  Option.getOrElse((): readonly Case[] => []),
);

const bytesOf = Effect.fn("bytesOf")(function* bytesOf(file: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const fixture = yield* path.fromFileUrl(new URL(`fixtures/dawtool/${file}`, import.meta.url));
  return yield* fileSystem.readFile(fixture);
});

const expectTempo = (liveSet: LiveSet, tempo: Case["tempo"]): void => {
  for (const expected of Option.toArray(Option.fromNullishOr(tempo))) {
    const envelope = tempoEnvelopeOf(liveSet);

    expect(
      pipe(
        envelope,
        Arr.map((point) => point.beat),
      ),
    ).toStrictEqual(
      pipe(
        expected,
        Arr.map(([beat]) => beat),
      ),
    );

    for (const [point, [, value]] of Arr.zip(envelope, expected)) {
      expect(point.value).toBeCloseTo(value, DIGITS);
    }
  }
};

const expectMarkers = (liveSet: LiveSet, test: Case): void => {
  for (const expected of Option.toArray(Option.fromNullishOr(test.markers))) {
    const locators = locatorsOf(liveSet);

    expect(
      pipe(
        locators,
        Arr.map((locator) => locator.name),
      ),
    ).toStrictEqual(
      pipe(
        expected,
        Arr.map(([, name]) => name),
      ),
    );

    if (test.theoretical) {
      const at = secondsAt(tempoSegmentsOf(tempoPointsOf(liveSet)));
      for (const [locator, [seconds]] of Arr.zip(locators, expected)) {
        expect(at(locator.beat)).toBeCloseTo(seconds, DIGITS);
      }
    }
  }
};

/** @hime5 fumx.test.tempo-map.many-points Count of alternating tempo points that segment building must handle within the time limit. */
const MANY_POINTS = 50_000;

/** @hime5 fumx.test.tempo-map.low-bpm Slower tempo used in segment tests, both for flat runs and for alternation. */
const LOW_BPM = 100;

/** @hime5 fumx.test.tempo-map.high-bpm Faster tempo that alternates with the slower one so no segment repeats its predecessor. */
const HIGH_BPM = 120;

/** @hime5 fumx.test.tempo-map.time-limit-ms Milliseconds within which tens of thousands of tempo points must turn into segments, guarding against quadratic work. */
const TIME_LIMIT_MS = 2000;

/** @hime5 fumx.test.tempo-map.alternate Modulus that switches the large test's tempo between slow and fast on every other beat. */
const ALTERNATE = 2;

/** @hime5 fumx.test.tempo-map.first-beat Beat at which the test envelopes start. */
const FIRST_BEAT = 0;

/** @hime5 fumx.test.tempo-map.second-beat Beat one bar of four in, where the test envelopes place their second point. */
const SECOND_BEAT = 4;

/** @hime5 fumx.test.tempo-map.third-beat Beat two bars of four in, where the test envelopes place their third point. */
const THIRD_BEAT = 8;

layer(files)("dawtool Live Sets", (it) => {
  it("reads every case of the fixture list", () => {
    expect(isCases(cases)).toBe(true);
  });

  for (const test of pipe(
    typedCases,
    Arr.filter((each) => each.unreadable),
  )) {
    it.effect(`${test.name} rejects the file`, () =>
      Effect.gen(function* rejected() {
        const bytes = yield* bytesOf(test.file);
        const exit = yield* Effect.exit(readAlsDocument(bytes));

        expect(Exit.isFailure(exit)).toBe(true);
      }),
    );
  }
  for (const test of pipe(
    typedCases,
    Arr.filter((each) => !each.unreadable),
  )) {
    it.effect(`${test.name} reads the tempo and the markers`, () =>
      Effect.gen(function* read() {
        const bytes = yield* bytesOf(test.file);
        const document = yield* readAlsDocument(bytes);
        expectTempo(document.Ableton.LiveSet, test.tempo);
        expectMarkers(document.Ableton.LiveSet, test);
      }),
    );
  }
});

layer(Layer.empty)("tempoSegmentsOf", (it) => {
  it("drops a flat segment that repeats the one before it", () => {
    const segments = tempoSegmentsOf([
      { beat: FIRST_BEAT, value: LOW_BPM },
      { beat: SECOND_BEAT, value: LOW_BPM },
      { beat: THIRD_BEAT, value: LOW_BPM },
    ]);
    const flat = pipe(
      segments,
      Arr.map(({ beat, bpm }) => ({ beat, bpm })),
    );

    expect(flat).toStrictEqual([{ beat: FIRST_BEAT, bpm: LOW_BPM }]);
  });

  it("keeps a ramp at every point whose next point differs", () => {
    const segments = tempoSegmentsOf([
      { beat: FIRST_BEAT, value: LOW_BPM },
      { beat: SECOND_BEAT, value: HIGH_BPM },
      { beat: THIRD_BEAT, value: LOW_BPM },
    ]);
    const ramps = pipe(
      segments,
      Arr.map(({ beat, target }) => ({ beat, target })),
    );

    expect(ramps).toStrictEqual([
      { beat: FIRST_BEAT, target: Option.some(HIGH_BPM) },
      { beat: SECOND_BEAT, target: Option.some(LOW_BPM) },
      { beat: THIRD_BEAT, target: Option.none() },
    ]);
  });

  it("finishes a long envelope in linear time and keeps every ramp", () => {
    const points = Arr.makeBy(MANY_POINTS, (beat) => ({
      beat,
      value: Option.getOrElse(
        Option.liftPredicate(LOW_BPM, () => beat % ALTERNATE === FIRST_BEAT),
        () => HIGH_BPM,
      ),
    }));
    const started = performance.now();
    const segments = tempoSegmentsOf(points);

    expect(performance.now() - started).toBeLessThan(TIME_LIMIT_MS);
    expect(segments).toHaveLength(MANY_POINTS);
  });
});
