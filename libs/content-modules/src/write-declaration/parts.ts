import { toJson } from "@r_masseater/quinvaro";
import { Array as Arr, Match, String as Str, pipe } from "effect";

/** @hime5 content-modules.parts.span */
type Span = Readonly<{ start: number; end: number }>;

/** @hime5 content-modules.parts.name */
type Name = Span & Readonly<{ name: string }>;

/**
 * @hime5 content-modules.parts.part
 * @internal
 */
export type Part = Name | Span | string;

/** @hime5 content-modules.parts.segment */
type Segment =
  | (Span & Readonly<{ kind: "alias"; text: string }>)
  | (Span & Readonly<{ kind: "verbatim" }>)
  | Readonly<{ kind: "text"; text: string }>;

/** @hime5 content-modules.parts.declaration */
type Declaration = Readonly<{ content: string; declaration: readonly Part[] }>;

/** @hime5 content-modules.parts.needs-escape */
const NEEDS_ESCAPE = /["\\\r\n]/u;

/** @hime5 content-modules.parts.quote */
const QUOTE: Segment = { kind: "text", text: '"' };

const nameSegments = (content: string, { name, start, end }: Name): readonly Segment[] => {
  const isPlain = !NEEDS_ESCAPE.test(name) && Str.slice(start, end)(content) === name;
  if (isPlain) {
    return [QUOTE, { kind: "verbatim", start, end }, QUOTE];
  }
  return [{ kind: "alias", text: toJson(name), start, end }];
};

/** @internal */
export const segmentsOf = ({ content, declaration }: Declaration): readonly Segment[] =>
  pipe(
    declaration,
    Arr.flatMap((part): readonly Segment[] => {
      if (typeof part === "string") {
        return [{ kind: "text", text: part }];
      }
      if ("name" in part) {
        return nameSegments(content, part);
      }
      return [{ kind: "verbatim", ...part }];
    }),
  );

/** @stability experimental */
export const declarationText = ({ content, declaration }: Declaration): string =>
  pipe(
    segmentsOf({ content, declaration }),
    Arr.map((segment) =>
      Match.value(segment).pipe(
        Match.discriminatorsExhaustive("kind")({
          text: ({ text }) => text,
          verbatim: ({ start, end }) => Str.slice(start, end)(content),
          alias: ({ text }) => text,
        }),
      ),
    ),
    Arr.join(""),
  );
