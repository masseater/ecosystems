import { Array as Arr, Match, pipe } from "effect";
import { MappedCodeBuilder, stringIndexToPosition } from "ts-content-mapper";
import type { PositionEncoding, TransformResult } from "ts-content-mapper";

import type { Segment, Span } from "#/segment/index.ts";

/** Source file being mapped, with its text and how positions in it are counted. */
export type Request = Readonly<{
  fileName: string;
  content: string;
  positionEncoding: PositionEncoding;
}>;

/** Problem found in the source, with the span it covers and a message for the editor. */
export type Issue = Span & Readonly<{ message: string }>;

/**
 * Outcome of mapping a custom format: either segments to assemble into TypeScript, or fallback text
 * with the issues that prevented it.
 */
export type Mapped =
  | Readonly<{ status: "ok"; segments: readonly Segment[] }>
  | Readonly<{ status: "error"; fallback: string; issues: readonly Issue[] }>;

/**
 * Diagnostic code given to every problem reported from a source that failed to parse.
 * @hime5 node-repo.map-content.parse-error-code
 */
const PARSE_ERROR = 1;

/**
 * Assembles the mapped TypeScript from segments so editor positions point back into the original
 * file.
 */
const built = (
  { content, positionEncoding }: Request,
  segments: readonly Segment[],
): TransformResult => {
  const builder = new MappedCodeBuilder(content, { positionEncoding });
  for (const segment of segments) {
    Match.value(segment).pipe(
      Match.discriminatorsExhaustive("kind")({
        text: ({ text }) => builder.append(text),
        verbatim: ({ start, end }) => builder.appendVerbatim(start, end),
        alias: ({ text, start, end }) => builder.appendAlias(text, start, end),
        atom: ({ text, start, end }) => builder.appendAtom(text, start, end),
      }),
    );
  }
  return builder.build(".ts");
};

/**
 * Returns fallback TypeScript together with diagnostics placed at the spans of the source issues.
 */
const failed = (
  { content, positionEncoding }: Request,
  fallback: string,
  issues: readonly Issue[],
): TransformResult => ({
  text: fallback,
  extension: ".ts",
  diagnostics: pipe(
    issues,
    Arr.map(({ message, start, end }) => {
      const from = stringIndexToPosition(content, start, positionEncoding);
      const to = stringIndexToPosition(content, end, positionEncoding);
      return { messageText: message, start: from, length: to - from, code: PARSE_ERROR };
    }),
  ),
});

/**
 * Produces the ts-content-mapper result for a custom-format file from either its segments or its
 * parse issues.
 */
export const mappedOutput = ({
  request,
  mapped,
}: Readonly<{ request: Request; mapped: Mapped }>): TransformResult =>
  Match.value(mapped).pipe(
    Match.discriminatorsExhaustive("status")({
      ok: ({ segments }) => built(request, segments),
      error: ({ fallback, issues }) => failed(request, fallback, issues),
    }),
  );
