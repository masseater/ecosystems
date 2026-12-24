import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";

import { marked } from "./range.ts";
import type { Selection } from "./range.ts";

/** @hime5 desktop-shell.test.mark-range.nothing */
const NOTHING: Selection = { anchor: Option.none(), range: Option.none() };

/** @hime5 desktop-shell.test.mark-range.first */
const FIRST = 10;

/** @hime5 desktop-shell.test.mark-range.second */
const SECOND = 30;

describe("marking a range with the M key", () => {
  it("sets the start and then the end, whichever comes earlier", () => {
    const started = marked(NOTHING, SECOND);

    expect(started.range).toStrictEqual(Option.some({ from: SECOND, to: SECOND }));
    expect(marked(started, FIRST)).toStrictEqual({
      anchor: Option.none(),
      range: Option.some({ from: FIRST, to: SECOND }),
    });
  });

  it("starts a new range once the half-set one was replaced or cleared", () => {
    const started = marked(NOTHING, FIRST);
    const anew = Option.some({ from: SECOND, to: SECOND });

    expect(
      marked({ ...started, range: Option.some({ from: 60, to: 70 }) }, SECOND).range,
    ).toStrictEqual(anew);
    expect(marked({ ...started, range: Option.none() }, SECOND).range).toStrictEqual(anew);
  });
});
