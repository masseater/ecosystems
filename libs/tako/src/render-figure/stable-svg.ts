import { Array as Arr, Option, Order, String as Str, pipe } from "effect";

/** @hime5 tako.stable-svg.glyphs-opening */
const GLYPHS_OPENING = '<defs class="glyph">';

/** @hime5 tako.stable-svg.glyphs-closing */
const GLYPHS_CLOSING = "</defs>";

/** @hime5 tako.stable-svg.glyph-opening */
const GLYPH_OPENING = '<path id="';

/** @hime5 tako.stable-svg.glyph-closing */
const GLYPH_CLOSING = "/>";

/** @hime5 tako.stable-svg.fingerprint-opening */
const FINGERPRINT_OPENING = ' data-tid="';

/** @hime5 tako.stable-svg.quote */
const QUOTE = '"';

/** @hime5 tako.stable-svg.halves */
type Halves = readonly [before: string, after: string];

const cutAfter =
  (mark: string) =>
  (text: string): Option.Option<Halves> =>
    pipe(
      Str.indexOf(mark)(text),
      Option.map((index) => index + mark.length),
      Option.map((index): Halves => [Str.takeLeft(index)(text), Str.slice(index)(text)]),
    );

const inOrder = (glyphs: string): string => {
  const parts = Str.split(GLYPH_CLOSING)(glyphs);
  const known = pipe(parts, Arr.initNonEmpty);
  const isEveryPath = pipe(known, Arr.every(Str.startsWith(GLYPH_OPENING)));
  if (!isEveryPath || Str.isNonEmpty(Arr.lastNonEmpty(parts))) {
    return glyphs;
  }
  return pipe(
    known,
    Arr.sortBy(Order.String),
    Arr.map((part) => `${part}${GLYPH_CLOSING}`),
    Arr.join(""),
  );
};

const withOrderedGlyphs = (svg: string): string =>
  pipe(
    svg,
    cutAfter(GLYPHS_OPENING),
    Option.flatMap(([before, after]) =>
      pipe(
        Str.indexOf(GLYPHS_CLOSING)(after),
        Option.map((end) => {
          const glyphs = inOrder(Str.takeLeft(end)(after));
          return `${before}${glyphs}${Str.slice(end)(after)}`;
        }),
      ),
    ),
    Option.getOrElse(() => svg),
  );

const withoutFingerprints = (svg: string): string => {
  const [first, ...rest] = Str.split(FINGERPRINT_OPENING)(svg);
  return pipe(
    rest,
    Arr.map((part) =>
      pipe(
        part,
        cutAfter(QUOTE),
        Option.match({
          onNone: () => `${FINGERPRINT_OPENING}${part}`,
          onSome: ([, after]) => after,
        }),
      ),
    ),
    Arr.prepend(first),
    Arr.join(""),
  );
};

export const stableSvg = (svg: string): string => pipe(svg, withoutFingerprints, withOrderedGlyphs);
