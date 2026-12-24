import { Array as Arr, Match, Number as Num, Option, Predicate, pipe } from "effect";
import type { BraceExpansionPart, LiteralPart, WordPart } from "unbash";

import { rangeOf } from "./brace-range.ts";

/** @hime5 dravonel.braces.open */
const OPEN = "{";

/** @hime5 dravonel.braces.close */
const CLOSE = "}";

/** @hime5 dravonel.braces.comma */
const COMMA = ",";

/** @hime5 dravonel.braces.escape */
const ESCAPE = "\\";

/** @hime5 dravonel.braces.outside */
const OUTSIDE = 0;

/** @hime5 dravonel.braces.step */
const STEP = 1;

/** @hime5 dravonel.braces.most-words */
const MOST_WORDS = 1000;

/** @hime5 dravonel.braces.token */
type Token = Readonly<{ part: WordPart; mark: string }>;

/** @hime5 dravonel.braces.tokens */
type Tokens = readonly Token[];

/** @hime5 dravonel.braces.group */
type Group = Readonly<{ before: Tokens; items: readonly Tokens[]; after: Tokens }>;

const literal = (value: string): LiteralPart => ({
  type: "Literal",
  pos: OUTSIDE,
  end: OUTSIDE,
  value,
  text: value,
});

const plainToken = (part: WordPart): Token => ({ part, mark: "" });

const markToken = (char: string): Token => ({ part: literal(char), mark: char });

const readCharacter = (isEscaped: boolean, char: string): readonly [boolean, Tokens] => {
  if (isEscaped) {
    return [false, [plainToken(literal(char))]];
  }
  if (char === ESCAPE) {
    return [true, []];
  }
  return [false, [markToken(char)]];
};

const characterTokens = (text: string): Tokens => {
  const [, tokens] = Arr.mapAccum(Arr.fromIterable(text), false, readCharacter);
  return Arr.flatten(tokens);
};

const innerTokens = (part: WordPart): Tokens => {
  if (part.type === "Literal") {
    return characterTokens(part.text);
  }
  return [plainToken(part)];
};

const braceTokens = ({ parts, text }: BraceExpansionPart): Tokens => {
  if (Predicate.isUndefined(parts)) {
    return characterTokens(text);
  }
  return [markToken(OPEN), ...pipe(parts, Arr.flatMap(innerTokens)), markToken(CLOSE)];
};

const tokensOf = (part: WordPart): Tokens => {
  if (part.type === "BraceExpansion") {
    return braceTokens(part);
  }
  return [plainToken(part)];
};

const changeOf = ({ mark }: Token): number =>
  Match.value(mark).pipe(
    Match.when(OPEN, () => STEP),
    Match.when(CLOSE, () => -STEP),
    Match.orElse(() => OUTSIDE),
  );

const depthsAfter = (tokens: Tokens): readonly number[] => {
  const [, depths] = Arr.mapAccum(tokens, OUTSIDE, (depth, token) => {
    const after = depth + changeOf(token);
    return [after, after] as const;
  });
  return depths;
};

const splitAtCommas = (content: Tokens): readonly Tokens[] => {
  const depths = depthsAfter(content);
  const commas = pipe(
    content,
    Arr.flatMap(({ mark }, at) => {
      if (mark === COMMA && depths.at(at) === OUTSIDE) {
        return [at];
      }
      return [];
    }),
  );
  return pipe(
    Arr.zip([-STEP, ...commas], [...commas, content.length]),
    Arr.map(([from, until]) => content.slice(from + STEP, until)),
  );
};

const itemsIn = (content: Tokens): Option.Option<readonly Tokens[]> => {
  const items = splitAtCommas(content);
  if (items.length > STEP) {
    return Option.some(items);
  }
  const marks = pipe(
    content,
    Arr.map(({ mark }) => mark),
    Arr.join(""),
  );
  return pipe(
    rangeOf(marks, MOST_WORDS),
    Option.map(Arr.map((value) => [plainToken(literal(value))])),
  );
};

const groupFrom =
  (tokens: Tokens) =>
  (open: number): Option.Option<Group> => {
    const rest = tokens.slice(open);
    return pipe(
      Arr.findFirstIndex(depthsAfter(rest), (depth) => depth === OUTSIDE),
      Option.flatMap((length) =>
        pipe(
          itemsIn(rest.slice(STEP, length)),
          Option.map((items) => ({
            before: tokens.slice(OUTSIDE, open),
            items,
            after: rest.slice(length + STEP),
          })),
        ),
      ),
    );
  };

const firstGroup = (tokens: Tokens): Option.Option<Group> =>
  pipe(
    tokens,
    Arr.flatMap(({ mark }, at) => {
      if (mark === OPEN) {
        return [at];
      }
      return [];
    }),
    Arr.map(groupFrom(tokens)),
    Option.firstSomeOf,
  );

const expanded = (tokens: Tokens): readonly Tokens[] =>
  Option.match(firstGroup(tokens), {
    onNone: () => [tokens],
    onSome: ({ before, items, after }) => {
      const middles = pipe(items, Arr.flatMap(expanded));
      const ends = expanded(after);
      if (Num.isGreaterThan(MOST_WORDS)(middles.length * ends.length)) {
        return [tokens];
      }
      return pipe(
        middles,
        Arr.flatMap((middle) =>
          pipe(
            ends,
            Arr.map((end) => [...before, ...middle, ...end]),
          ),
        ),
      );
    },
  });

const partsOf = (tokens: Tokens): readonly WordPart[] =>
  pipe(
    tokens,
    Arr.map(({ part }) => part),
  );

export const bracedWords = (parts: readonly WordPart[]): readonly (readonly WordPart[])[] => {
  if (
    !pipe(
      parts,
      Arr.some(({ type }) => type === "BraceExpansion"),
    )
  ) {
    return [parts];
  }
  return pipe(parts, Arr.flatMap(tokensOf), expanded, Arr.map(partsOf));
};
