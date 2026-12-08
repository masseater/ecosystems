import { Array as Arr, Match, Result, String as Str, pipe } from "effect";

/** One pkt-line of the Git wire protocol: data, a flush packet or a delimiter packet. */
export type Packet =
  | { readonly type: "data"; readonly data: string }
  | { readonly type: "flush" }
  | { readonly type: "delim" };

/**
 * Number of hexadecimal characters that give a pkt-line's length, which the length counts too.
 * @hime5 fu4.pkt-line.prefix
 */
const PREFIX = 4;

/**
 * Radix the pkt-line length is written in.
 * @hime5 fu4.pkt-line.hex
 */
const HEX = 16;

/**
 * Length value marking a flush packet, which ends a message section.
 * @hime5 fu4.pkt-line.flush
 */
const FLUSH = 0;

/**
 * Length value marking a delimiter packet, which separates sections in protocol v2.
 * @hime5 fu4.pkt-line.delim
 */
const DELIM = 1;

/**
 * Smallest length a data packet can have: the prefix and one byte.
 * @hime5 fu4.pkt-line.smallest-data
 */
const SMALLEST_DATA = 5;

/**
 * Byte offset decoding starts at.
 * @hime5 fu4.pkt-line.start
 */
const START = 0;

/**
 * Prefix with which a server reports an error in a data packet.
 * @hime5 fu4.pkt-line.error
 */
const ERROR = "ERR ";

/**
 * Matches a well-formed four-digit hexadecimal length prefix.
 * @hime5 fu4.pkt-line.length
 */
const LENGTH = /^[0-9a-f]{4}$/iu;

/**
 * Turns packet text into UTF-8 bytes for measuring and sending.
 * @hime5 fu4.pkt-line.encoder
 */
const encoder = new TextEncoder();

/**
 * Turns received bytes back into packet text.
 * @hime5 fu4.pkt-line.decoder
 */
const decoder = new TextDecoder();

/** Writes a length as the zero-padded four-digit hexadecimal prefix of a pkt-line. */
const hexLength = (length: number): string => Str.padStart(PREFIX, "0")(length.toString(HEX));

/** Writes one packet as its pkt-line text. */
const encodeOne: (packet: Packet) => string = Match.type<Packet>().pipe(
  Match.discriminatorsExhaustive("type")({
    data: ({ data }) => `${hexLength(encoder.encode(data).length + PREFIX)}${data}`,
    flush: () => "0000",
    delim: () => "0001",
  }),
);

/** Serializes packets into the bytes of a Git protocol request. */
export const encodePackets = (packets: readonly Packet[]): Uint8Array =>
  encoder.encode(pipe(packets, Arr.map(encodeOne), Arr.join("")));

/** A decoded packet with the offset where the next one starts. */
export type Step = readonly [Packet, number];

/** Reads the length prefix at an offset, failing when it is not four hexadecimal digits. */
const lengthAt =
  (bytes: Uint8Array) =>
  (position: number): Result.Result<number, string> => {
    const text = decoder.decode(bytes.subarray(position, position + PREFIX));
    if (!LENGTH.test(text)) {
      return Result.fail(`invalid packet line length: ${text}`);
    }
    return Result.succeed(Number.parseInt(text, HEX));
  };

/**
 * Reads the payload of a data packet, failing when the bytes end early or the server sent an error.
 */
const dataAt =
  (bytes: Uint8Array, position: number) =>
  (length: number): Result.Result<Step, string> => {
    const end = position + length;
    if (end > bytes.length) {
      return Result.fail(`packet line data is too short: expected ${length} bytes`);
    }
    const data = decoder.decode(bytes.subarray(position + PREFIX, end));
    if (Str.startsWith(ERROR)(data)) {
      return Result.fail(`in-band error: ${Str.slice(ERROR.length)(data)}`);
    }
    return Result.succeed([{ type: "data", data }, end]);
  };

/** Decodes the packet at an offset, telling flush and delimiter packets from data. */
export const packetAt =
  (bytes: Uint8Array) =>
  (position: number): Result.Result<Step, string> =>
    Result.flatMap(lengthAt(bytes)(position), (length) => {
      if (length === FLUSH) {
        return Result.succeed([{ type: "flush" }, position + PREFIX]);
      }
      if (length === DELIM) {
        return Result.succeed([{ type: "delim" }, position + PREFIX]);
      }
      if (length < SMALLEST_DATA) {
        return Result.fail(`invalid packet line: unexpected control code ${length}`);
      }
      return dataAt(bytes, position)(length);
    });

/** Splits a Git protocol response into its packets, failing on the first malformed one. */
export const decodePackets = (bytes: Uint8Array): Result.Result<readonly Packet[], string> => {
  const packets: Packet[] = [];
  let position = START;
  while (position < bytes.length) {
    const next = packetAt(bytes)(position);
    if (Result.isFailure(next)) {
      return Result.fail(next.failure);
    }
    const [packet, after] = next.success;
    packets.push(packet);
    position = after;
  }
  return Result.succeed(packets);
};
