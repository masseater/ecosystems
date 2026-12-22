import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { Array as Arr, DateTime, Effect, Option, Schema, String as Str, pipe } from "effect";
import { array, constantFrom, integer, record, string } from "fast-check";

import {
  archiveObjectKey,
  compressNdjsonBatch,
  encodeNdjsonLines,
  writeArchiveBatch,
} from "./index.ts";
import { GZIP_CONTENT_ENCODING, NDJSON_CONTENT_TYPE } from "./r2-archive.ts";

type R2ArchiveHttpMetadata = NonNullable<
  NonNullable<Parameters<Parameters<typeof writeArchiveBatch>[0]["put"]>[2]>["httpMetadata"]
>;
type ArchiveKeyInput = Parameters<typeof archiveObjectKey>[0];

/** @hime5 workers-otel.test.r2-archive.runs */
const RUNS = 100;

/** @hime5 workers-otel.test.r2-archive.zero */
const ZERO = 0;

/** @hime5 workers-otel.test.r2-archive.one */
const ONE = 1;

/** @hime5 workers-otel.test.r2-archive.two */
const TWO = 2;

/** @hime5 workers-otel.test.r2-archive.four */
const FOUR = 4;

/** @hime5 workers-otel.test.r2-archive.gzip-byte-0 */
const GZIP_BYTE_ZERO = 31;

/** @hime5 workers-otel.test.r2-archive.gzip-byte-1 */
const GZIP_BYTE_ONE = 139;

/** @hime5 workers-otel.test.r2-archive.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [ONE];

/** @hime5 workers-otel.test.r2-archive.authority */
const AUTHORITY =
  "masseater/masseater.dev#2310 Section 4 and masseater/masseater.dev#2281 Section 4";

const encodeJsonText = Schema.encodeUnknownOption(Schema.fromJsonString(Schema.Unknown));

/** @hime5 workers-otel.test.r2-archive.field-check */
interface FieldCheck {
  readonly observations: readonly Observation[];
  readonly checkpoint: string;
  readonly law: string;
  readonly expected: unknown;
}

/** @hime5 workers-otel.test.r2-archive.segment-chars */
const SEGMENT_CHARS: readonly string[] = ["a", "b", "c", "0", "1", "-", "_"];

/** @hime5 workers-otel.test.r2-archive.segment-arb */
const segmentArb = array(constantFrom(...SEGMENT_CHARS), { minLength: 1, maxLength: 10 }).map(
  (chars) => Arr.join(chars, ""),
);

/** @hime5 workers-otel.test.r2-archive.key-arb */
const keyArb = record({
  prefix: segmentArb,
  leadingSlash: constantFrom("", "/"),
  trailingSlash: constantFrom("", "/"),
  timestampMs: integer({ min: 1_577_836_800_000, max: 1_893_456_000_000 }),
  batchId: segmentArb,
});

/** @hime5 workers-otel.test.r2-archive.events-arb */
const eventsArb = array(
  record({
    service: string({ minLength: 1, maxLength: 16 }),
    status: integer({ min: 200, max: 599 }),
  }),
  { minLength: 0, maxLength: 5 },
);

const observedAt = (observations: readonly Observation[], checkpoint: string): unknown => {
  for (const entry of observations) {
    if (entry.checkpoint === checkpoint) {
      return entry.value;
    }
  }
  return { missingCheckpoint: checkpoint };
};

const checkField = ({ observations, checkpoint, law, expected }: FieldCheck): Verdict =>
  differs(checkpoint, law, observedAt(observations, checkpoint), expected) ?? pass;

const utcYyyymmdd = (timestampMs: number): string => {
  const parts = DateTime.toPartsUtc(DateTime.makeUnsafe(timestampMs));
  const year = Str.padStart(FOUR, "0")(String(parts.year));
  const month = Str.padStart(TWO, "0")(String(parts.month));
  const day = Str.padStart(TWO, "0")(String(parts.day));
  return `${year}${month}${day}`;
};

const decompressGzip = (bytes: Uint8Array): Promise<string> => {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const textStream = new Blob([copy]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(textStream).text();
};

const expectedNdjson = (events: readonly unknown[]): string => {
  if (Arr.isReadonlyArrayEmpty(events)) {
    return "";
  }
  return `${pipe(
    events,
    Arr.map((item) => Option.getOrElse(encodeJsonText(item), () => "null")),
    Arr.join("\n"),
  )}\n`;
};

const summarizeArchive = (
  first: Option.Option<Readonly<{ key: string; meta: Option.Option<R2ArchiveHttpMetadata> }>>,
  encoded: string,
  rest: Readonly<{
    roundtripped: string;
    resultKey: string;
    eventCount: number;
    compressed: Uint8Array;
  }>,
): Readonly<Record<string, unknown>> => {
  const firstMeta = pipe(
    first,
    Option.flatMap((entry) => entry.meta),
  );
  return {
    ndjson: encoded,
    roundtripped: rest.roundtripped,
    writtenKey: pipe(
      first,
      Option.map((entry) => entry.key),
      Option.getOrElse(() => ""),
    ),
    resultKey: rest.resultKey,
    eventCount: rest.eventCount,
    contentType: pipe(
      firstMeta,
      Option.map((meta) => meta.contentType),
      Option.getOrElse(() => ""),
    ),
    contentEncoding: pipe(
      firstMeta,
      Option.map((meta) => meta.contentEncoding),
      Option.getOrElse(() => ""),
    ),
    constants: [NDJSON_CONTENT_TYPE, GZIP_CONTENT_ENCODING],
    gzipMagic: [rest.compressed[ZERO], rest.compressed[ONE]],
  };
};

const runArchiveRoundtrip = (
  key: ArchiveKeyInput,
  events: readonly unknown[],
): Effect.Effect<Readonly<Record<string, unknown>>> =>
  Effect.gen(function* archive() {
    const encoded = encodeNdjsonLines(events);
    const compressed = yield* Effect.promise(() => compressNdjsonBatch(events));
    const roundtripped = yield* Effect.promise(() => decompressGzip(compressed));
    const puts: { readonly key: string; readonly meta: Option.Option<R2ArchiveHttpMetadata> }[] =
      [];
    const result = yield* Effect.promise(() =>
      writeArchiveBatch(
        {
          put: (objectKey, _value, options) => {
            const meta = pipe(
              Option.fromUndefinedOr(options),
              Option.flatMap((entry) => Option.fromUndefinedOr(entry.httpMetadata)),
            );
            puts.push({ key: objectKey, meta });
            return Promise.resolve();
          },
        },
        key,
        events,
      ),
    );
    return summarizeArchive(Arr.head(puts), encoded, {
      roundtripped,
      resultKey: result.key,
      eventCount: result.eventCount,
      compressed,
    });
  });

oracleProperty({
  id: "workers-otel.r2-archive.object-key",
  owns: ["src/r2-archive/r2-archive.ts#archiveObjectKey"],
  law: {
    statement:
      "archiveObjectKey normalizes leading/trailing slashes on prefix and formats UTC YYYYMMDD with timestampMs-batchId.ndjson.gz.",
    authority: AUTHORITY,
    limits: "Valid epoch millisecond timestamps and non-empty prefix/batchId.",
  },
  histories: {
    arbitrary: keyArb,
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) =>
    `${plan.prefix}/${utcYyyymmdd(plan.timestampMs)}/${plan.timestampMs}-${plan.batchId}.ndjson.gz`,
  driver: (plan, observe) => {
    observe(
      "key",
      archiveObjectKey({
        prefix: `${plan.leadingSlash}${plan.prefix}${plan.trailingSlash}`,
        timestampMs: plan.timestampMs,
        batchId: plan.batchId,
      }),
    );
  },
  check: (_plan, observations, expected) =>
    checkField({
      observations,
      checkpoint: "key",
      law: "archive object key matches UTC path format",
      expected,
    }),
});

oracleProperty({
  id: "workers-otel.r2-archive.roundtrip",
  owns: [
    "src/r2-archive/r2-archive.ts#encodeNdjsonLines",
    "src/r2-archive/r2-archive.ts#compressNdjsonBatch",
    "src/r2-archive/r2-archive.ts#writeArchiveBatch",
  ],
  law: {
    statement:
      "encodeNdjsonLines serializes each event on its own JSON line, compressNdjsonBatch gzip-compresses it losslessly, and writeArchiveBatch writes gzip NDJSON with required httpMetadata.",
    authority: AUTHORITY,
    limits: "JSON-serializable event objects compressed via Web CompressionStream('gzip').",
  },
  histories: {
    arbitrary: record({ key: keyArb, events: eventsArb }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: ({ key, events }) => {
    const ndjson = expectedNdjson(events);
    const expectedKey = `${key.prefix}/${utcYyyymmdd(key.timestampMs)}/${key.timestampMs}-${key.batchId}.ndjson.gz`;
    return {
      ndjson,
      roundtripped: ndjson,
      writtenKey: expectedKey,
      resultKey: expectedKey,
      eventCount: events.length,
      contentType: "application/x-ndjson",
      contentEncoding: "gzip",
      constants: ["application/x-ndjson", "gzip"],
      gzipMagic: [GZIP_BYTE_ZERO, GZIP_BYTE_ONE],
    };
  },
  driver: ({ key, events }, observe) =>
    runArchiveRoundtrip(
      { prefix: key.prefix, timestampMs: key.timestampMs, batchId: key.batchId },
      events,
    ).pipe(
      Effect.andThen((summary) =>
        Effect.sync(() => {
          observe("summary", summary);
        }),
      ),
      Effect.runPromise,
    ),
  check: (_plan, observations, expected) =>
    checkField({
      observations,
      checkpoint: "summary",
      law: "R2 gzip NDJSON archive batching roundtrips losslessly with required metadata",
      expected,
    }),
});
