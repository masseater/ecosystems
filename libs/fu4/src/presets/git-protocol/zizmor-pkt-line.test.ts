import { isDeepStrictEqual } from "node:util";

import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import {
  Array as Arr,
  Effect,
  FileSystem,
  ManagedRuntime,
  Path,
  Result,
  Schema,
  pipe,
} from "effect";
import { afterAll, expect, test } from "vite-plus/test";

import { encodePackets, packetAt } from "./pkt-line.ts";

/**
 * Path to the recorded zizmor unit cases, relative to the test file.
 * @hime5 fu4.test.zizmor-pkt-line.fixture
 */
const FIXTURE = "../audit-workflows/fixtures/zizmor-units/units.json";

/**
 * Marker that stands for a decode failure when comparing outcomes.
 * @hime5 fu4.test.zizmor-pkt-line.error
 */
const ERROR = "error";

/**
 * Offset of the first packet in a byte sequence.
 * @hime5 fu4.test.zizmor-pkt-line.first
 */
const FIRST = 0;

/**
 * Shape of a pkt-line packet in the recorded cases: data with its text, or a flush or delimiter
 * marker.
 */
const PacketSchema = Schema.Union([
  Schema.Struct({ type: Schema.Literal("data"), data: Schema.String }),
  Schema.Struct({ type: Schema.Literals(["flush", "delim"]) }),
]);

/** Recorded result of decoding bytes: a packet or an error message. */
const Decoded = Schema.Union([
  Schema.Struct({ packet: PacketSchema }),
  Schema.Struct({ error: Schema.String }),
]);

/** Recorded case giving a packet and the bytes zizmor encodes it to. */
const EncodeCase = Schema.Struct({ id: Schema.String, packet: PacketSchema, bytes: Schema.String });

/** Recorded case giving bytes and the result zizmor decodes from them. */
const DecodeCase = Schema.Struct({
  id: Schema.String,
  bytes: Schema.Array(Schema.Int),
  result: Decoded,
});

/** JSON file of zizmor's recorded pkt-line encode and decode cases. */
const Recorded = Schema.fromJsonString(
  Schema.Struct({ pktEncode: Schema.Array(EncodeCase), pktDecode: Schema.Array(DecodeCase) }),
);

/** Decoded content of the recorded cases file. */
type Units = typeof Recorded.Type;

/** One case's expected and actual result, tagged with its id. */
interface Outcome {
  readonly id: string;
  readonly want: unknown;
  readonly have: unknown;
}

/**
 * Decoder turning encoded packet bytes into text to compare with the recording.
 * @hime5 fu4.test.zizmor-pkt-line.text-decoder
 */
const textDecoder = new TextDecoder();

/** Encodes a recorded packet and pairs the result with the expected bytes. */
const encoded = (found: Units["pktEncode"][number]): Outcome => ({
  id: found.id,
  want: found.bytes,
  have: textDecoder.decode(encodePackets([found.packet])),
});

/** Expected decode result of a case, with errors collapsed to the marker. */
const wantDecoded = (found: Units["pktDecode"][number]): unknown => {
  if ("packet" in found.result) {
    return found.result.packet;
  }
  return ERROR;
};

/** Decodes the first packet of a byte sequence, or the error marker on failure. */
const firstPacket = (bytes: readonly number[]): unknown => {
  const step = packetAt(Uint8Array.from(bytes))(FIRST);
  return Result.match(step, { onFailure: () => ERROR, onSuccess: ([packet]) => packet });
};

/** Decodes a recorded byte sequence and pairs the result with the expected one. */
const decoded = (found: Units["pktDecode"][number]): Outcome => ({
  id: found.id,
  want: wantDecoded(found),
  have: firstPacket(found.bytes),
});

/** Tells whether a case's actual result disagrees with the recorded one. */
const differs = (outcome: Outcome): boolean => !isDeepStrictEqual(outcome.want, outcome.have);

/**
 * Directory holding the test file, used to resolve the fixture path.
 * @hime5 fu4.test.zizmor-pkt-line.here
 */
const here = Effect.gen(function* here() {
  const path = yield* Path.Path;
  const file = yield* path.fromFileUrl(new URL(import.meta.url));
  return path.dirname(file);
});

/**
 * Runtime with Node services that runs the test and is disposed after all tests.
 * @hime5 fu4.test.zizmor-pkt-line.services
 */
const services = ManagedRuntime.make(nodeServices);

afterAll(() => services.dispose());

test("matches zizmor's unit tests for pkt-lines", () =>
  Effect.gen(function* matchesZizmorPktLine() {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const dir = yield* here;
    const text = yield* fileSystem.readFileString(path.join(dir, FIXTURE));
    const units = yield* Schema.decodeEffect(Recorded)(text);
    const outcomes = [
      ...pipe(units.pktEncode, Arr.map(encoded)),
      ...pipe(units.pktDecode, Arr.map(decoded)),
    ];

    expect(outcomes.length).toBeGreaterThan(FIRST);
    expect(pipe(outcomes, Arr.filter(differs))).toStrictEqual([]);
  }).pipe(services.runPromise));
