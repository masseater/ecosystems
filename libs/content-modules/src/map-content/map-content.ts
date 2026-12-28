import { Array as Arr, Match, pipe } from "effect";
import { MappedCodeBuilder, stringIndexToPosition } from "ts-content-mapper";
import type { PositionEncoding, TransformResult } from "ts-content-mapper";

import type { Format, Reading } from "#/read-format/index.ts";
import { segmentsOf } from "#/write-declaration/index.ts";

/**
 * @hime5 content-modules.map-content.request
 * @internal
 */
export type Request = Readonly<{
  fileName: string;
  content: string;
  positionEncoding: PositionEncoding;
}>;

/** @hime5 content-modules.map-content.issue-code */
const ISSUE_CODE = 1;

/** @hime5 content-modules.map-content.extension */
const EXTENSION = ".ts";

type Output = Pick<TransformResult, "extension" | "mappings" | "text">;

const outputOf = (
  { content, positionEncoding }: Request,
  { unreadable }: Format,
  reading: Reading,
): Output => {
  if (!("code" in reading)) {
    return { text: unreadable, extension: EXTENSION };
  }
  const builder = new MappedCodeBuilder(content, { positionEncoding });
  for (const segment of segmentsOf({ content, declaration: reading.declaration })) {
    Match.value(segment).pipe(
      Match.discriminatorsExhaustive("kind")({
        text: ({ text }) => builder.append(text),
        verbatim: ({ start, end }) => builder.appendVerbatim(start, end),
        alias: ({ text, start, end }) => builder.appendAlias(text, start, end),
      }),
    );
  }
  return builder.build(EXTENSION);
};

/** @internal */
export const mapContent = (request: Request, format: Format, reading: Reading): TransformResult => {
  const { content, positionEncoding } = request;
  const { issues = [] } = reading;
  return {
    ...outputOf(request, format, reading),
    diagnostics: pipe(
      issues,
      Arr.map(({ message, start, end }) => {
        const from = stringIndexToPosition(content, start, positionEncoding);
        const to = stringIndexToPosition(content, end, positionEncoding);
        return { messageText: message, start: from, length: to - from, code: ISSUE_CODE };
      }),
    ),
  };
};
