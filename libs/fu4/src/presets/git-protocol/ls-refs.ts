import { Array as Arr, Option, Result, String as Str, pipe } from "effect";

import { decodePackets, encodePackets } from "./pkt-line.ts";
import type { Packet } from "./pkt-line.ts";

/** A branch or tag on a remote and the commit it points to. */
export interface RemoteRef {
  readonly name: string;
  readonly oid: string;
}

/**
 * Shape of a line in an ls-refs response: an object id, a ref name and an optional peeled id for an
 * annotated tag.
 * @hime5 fu4.ls-refs.ref-line
 */
const LINE = /^(?<oid>[0-9a-f]{40}) (?<name>\S+)(?: peeled:(?<peeled>[0-9a-f]{40}))?$/u;

/**
 * Line ending that ends a data packet of the response.
 * @hime5 fu4.ls-refs.newline
 */
const NEWLINE = "\n";

/**
 * Index where the text kept from a line begins.
 * @hime5 fu4.ls-refs.line-start
 */
const START = 0;

/** Wraps text in a data packet of the Git wire protocol. */
const data = (text: string): Packet => ({ type: "data", data: text });

/**
 * Encodes a protocol v2 ls-refs command that lists the branches and tags of a remote with annotated
 * tags peeled.
 */
export const lsRefsRequest = (agent: string): Uint8Array =>
  encodePackets([
    data("command=ls-refs\n"),
    data(`agent=${agent}\n`),
    { type: "delim" },
    data("peel\n"),
    data("ref-prefix refs/heads/\n"),
    data("ref-prefix refs/tags/\n"),
    { type: "flush" },
  ]);

/** Drops the line ending a data packet ends with. */
const withoutNewline = (line: string): string => {
  if (Str.endsWith(NEWLINE)(line)) {
    return Str.slice(START, line.length - NEWLINE.length)(line);
  }
  return line;
};

/** Reads a ref and its commit from one response line, using the peeled id of an annotated tag. */
const refOf = (line: string): Result.Result<RemoteRef, string> =>
  pipe(
    Option.fromNullishOr(LINE.exec(line)),
    Option.flatMap((match) => Option.fromNullishOr(match.groups)),
    Option.flatMap(({ oid, name, peeled }) =>
      Option.map(
        Option.all([Option.fromNullishOr(oid), Option.fromNullishOr(name)]),
        ([id, ref]) => ({
          name: ref,
          oid: peeled ?? id,
        }),
      ),
    ),
    Result.fromOption(() => `malformed line ref: ${line}`),
  );

/** Reads a ref from a response packet, failing on a packet that is not data. */
const lineRefOf = (packet: Packet): Result.Result<RemoteRef, string> => {
  if (packet.type !== "data") {
    return Result.fail(`unexpected ${packet.type} packet`);
  }
  return refOf(withoutNewline(packet.data));
};

/** Decodes an ls-refs response into the refs it lists up to the flush packet. */
export const parseLsRefs = (bytes: Uint8Array): Result.Result<readonly RemoteRef[], string> =>
  Result.flatMap(decodePackets(bytes), (packets) =>
    pipe(
      packets,
      Arr.takeWhile((packet) => packet.type !== "flush"),
      Arr.map(lineRefOf),
      Result.all,
    ),
  );
