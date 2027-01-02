import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation } from "@tanstack/oracles";
import { Array as Arr, Effect, pipe } from "effect";
import { array, constantFrom, integer, oneof, string } from "fast-check";

import { gunzip, sha256Of } from "./encoding.ts";
import type { GunzipFailed } from "./encoding.ts";

/** @hime5 quinvaro.test.encoding.runs */
const RUNS = 100;

/** @hime5 quinvaro.test.encoding.start */
const START = 0;

/** @hime5 quinvaro.test.encoding.empty-length */
const EMPTY_LENGTH = 0;

/** @hime5 quinvaro.test.encoding.fixed-seed */
const FIXED_SEED = 1;

/** @hime5 quinvaro.test.encoding.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [FIXED_SEED];

/** @hime5 quinvaro.test.encoding.authority */
const AUTHORITY = "libs/quinvaro/AGENTS.md and masseater/masseater.dev#2417";

/** @hime5 quinvaro.test.encoding.helper-authority */
const HELPER_AUTHORITY = "libs/quinvaro/skills/reuse-portable-helpers/SKILL.md";

/** @hime5 quinvaro.test.encoding.result-checkpoint */
const RESULT_CHECKPOINT = "result";

const observedResult = (observations: readonly Observation[]): unknown => {
  for (const entry of observations) {
    if (entry.checkpoint === RESULT_CHECKPOINT) {
      return entry.value;
    }
  }
  return { missingCheckpoint: RESULT_CHECKPOINT };
};

/** @hime5 quinvaro.test.encoding.known */
const KNOWN: ReadonlyMap<string, string> = new Map([
  ["", "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"],
  ["abc", "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"],
]);

/** @hime5 quinvaro.test.encoding.byte */
const byte = integer({ min: 0, max: 255 });

/** @hime5 quinvaro.test.encoding.text-arb */
const textArb = oneof(constantFrom(...KNOWN.keys()), string({ unit: "grapheme", maxLength: 16 }));

/** @hime5 quinvaro.test.encoding.digest-reading */
interface DigestReading {
  readonly agree: boolean;
  readonly hex: boolean;
  readonly known: readonly string[];
}

/** @hime5 quinvaro.test.encoding.hex-digest */
const HEX_DIGEST = /^[0-9a-f]{64}$/v;

const knownOf = (text: string): readonly string[] => {
  const digest = KNOWN.get(text);
  if (typeof digest === "string") {
    return [digest];
  }
  return [];
};

/** @hime5 quinvaro.test.encoding.halves */
const HALVES = 2;

const halves = (bytes: Uint8Array): readonly Uint8Array[] => {
  const middle = Math.floor(bytes.length / HALVES);
  return [bytes.subarray(START, middle), bytes.subarray(middle)];
};

const knownDigest = (text: string, whole: string): readonly string[] => {
  if (knownOf(text).length > EMPTY_LENGTH) {
    return [whole];
  }
  return [];
};

const sharedOf = (bytes: Uint8Array): Uint8Array => {
  const shared = new Uint8Array(new SharedArrayBuffer(bytes.length));
  shared.set(bytes);
  return shared;
};

const readingOf = (text: string): Effect.Effect<DigestReading> => {
  const bytes = new TextEncoder().encode(text);
  const shared = sharedOf(bytes);
  const inputs = [text, bytes, shared, halves(bytes), halves(shared)];
  return Effect.forEach(inputs, sha256Of, { concurrency: 1 }).pipe(
    Effect.map(([whole = "", ...others]) => ({
      agree: pipe(
        others,
        Arr.every((digest) => digest === whole),
      ),
      hex: HEX_DIGEST.test(whole),
      known: knownDigest(text, whole),
    })),
  );
};

const compressed = (bytes: readonly number[]): Effect.Effect<Uint8Array> =>
  Effect.promise(() =>
    new Response(
      new Blob([Uint8Array.from(bytes)]).stream().pipeThrough(new CompressionStream("gzip")),
    ).bytes(),
  );

const unpacked = (bytes: readonly number[]): Effect.Effect<readonly number[], GunzipFailed> =>
  compressed(bytes).pipe(Effect.flatMap(gunzip), Effect.map(Arr.fromIterable));

/** @hime5 quinvaro.test.encoding.platform-type-error-message */
const PLATFORM_TYPE_ERROR_MESSAGE = "TypeError";

/** @hime5 quinvaro.test.encoding.invalid-gzip-texts */
const INVALID_GZIP_TEXTS: readonly string[] = [
  "",
  "\u0000",
  "\u0001\u0002\u0003",
  "H4sI",
  "not gzip",
];

/** @hime5 quinvaro.test.encoding.gunzip-reading */
interface GunzipReading {
  readonly tag: string;
  readonly message: string;
}

const gunzipSpec = (_text: string): GunzipReading => ({
  tag: "GunzipFailed",
  message: PLATFORM_TYPE_ERROR_MESSAGE,
});

const gunzipFailureReading = (error: GunzipFailed): Effect.Effect<GunzipReading> =>
  Effect.succeed({ tag: "GunzipFailed", message: error.message });

const gunzipReadingOf = (text: string): Effect.Effect<GunzipReading> =>
  gunzip(new TextEncoder().encode(text)).pipe(
    Effect.as({ tag: "Success", message: "" }),
    Effect.catchTag("GunzipFailed", gunzipFailureReading),
  );

oracleProperty({
  id: "quinvaro.gunzip-invalid",
  owns: ["src/encoding/encoding.ts#gunzip"],
  law: {
    statement:
      "gunzip fails with the GunzipFailed tag and its message when the bytes are not a gzip stream.",
    authority: HELPER_AUTHORITY,
    limits: "Evaluated on a fixed list of strings whose bytes do not hold a gzip stream.",
  },
  histories: { enumerated: INVALID_GZIP_TEXTS },
  model: (plan) => gunzipSpec(plan),
  driver: (plan, observe) =>
    gunzipReadingOf(plan).pipe(
      Effect.andThen((value) =>
        Effect.sync(() => {
          observe(RESULT_CHECKPOINT, value);
        }),
      ),
      Effect.runPromise,
    ),
  check: (_plan, observations, expected) =>
    differs(
      RESULT_CHECKPOINT,
      "gunzip rejects invalid bytes",
      observedResult(observations),
      expected,
    ) ?? pass,
});

oracleProperty({
  id: "quinvaro.sha256-of",
  owns: ["src/encoding/encoding.ts#sha256Of"],
  law: {
    statement:
      "sha256Of gives the same 64-digit lowercase hex digest for a string, its UTF-8 bytes and those bytes in parts, in shared memory too, and the published SHA-256 digest for the test vectors.",
    authority: AUTHORITY,
    limits: "Evaluated on the empty string, abc and Unicode strings up to 16 graphemes.",
  },
  histories: {
    arbitrary: textArb,
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => ({ agree: true, hex: true, known: knownOf(plan) }),
  driver: (plan, observe) =>
    readingOf(plan).pipe(
      Effect.andThen((value) =>
        Effect.sync(() => {
          observe(RESULT_CHECKPOINT, value);
        }),
      ),
      Effect.runPromise,
    ),
  check: (_plan, observations, expected) =>
    differs(RESULT_CHECKPOINT, "sha256Of hashes", observedResult(observations), expected) ?? pass,
});

oracleProperty({
  id: "quinvaro.gunzip",
  owns: ["src/encoding/encoding.ts#gunzip"],
  law: {
    statement: "gunzip returns the bytes that a gzip CompressionStream compressed.",
    authority: AUTHORITY,
    limits: "Evaluated on byte arrays up to 64 bytes.",
  },
  histories: {
    arbitrary: array(byte, { maxLength: 64 }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => plan,
  driver: (plan, observe) =>
    unpacked(plan).pipe(
      Effect.andThen((value) =>
        Effect.sync(() => {
          observe(RESULT_CHECKPOINT, value);
        }),
      ),
      Effect.runPromise,
    ),
  check: (_plan, observations, expected) =>
    differs(RESULT_CHECKPOINT, "gunzip restores bytes", observedResult(observations), expected) ??
    pass,
});
