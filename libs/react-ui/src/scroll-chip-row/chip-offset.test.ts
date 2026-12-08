import { describe, expect, it } from "vite-plus/test";

import { pageDistance, revealOffset } from "./chip-offset.ts";

/**
 * Visible row width and fade margin shared by the scroll cases.
 * @hime5 react-ui.test.chip-offset.view
 */
const VIEW = { viewWidth: 400, margin: 48 };

/**
 * Scroll position that puts an offscreen chip in the middle of the row.
 * @hime5 react-ui.test.chip-offset.centered
 */
const CENTERED = 350;

/**
 * Distance one arrow press scrolls a row, eight tenths of its width.
 * @hime5 react-ui.test.chip-offset.page
 */
const PAGE = 400;

/**
 * Row width the arrow distance is computed from.
 * @hime5 react-ui.test.chip-offset.width
 */
const WIDTH = 500;

/**
 * Leftmost scroll position, which a chip near the start must not go below.
 * @hime5 react-ui.test.chip-offset.start
 */
const START = 0;

/**
 * Scroll position the row is already at before a chip is revealed.
 * @hime5 react-ui.test.chip-offset.scrolled
 */
const SCROLLED = 120;

/**
 * Chip position fully inside the unfaded part of the view, where the row should not move.
 * @hime5 react-ui.test.chip-offset.visible-start
 */
const VISIBLE_START = 200;

/**
 * Chip position under the fading edge, which should bring the chip toward the center.
 * @hime5 react-ui.test.chip-offset.in-fade
 */
const IN_FADE = 130;

describe("チップ列のスクロール量", () => {
  it("見えていないチップは行の中央に置く", () => {
    expect(revealOffset({ ...VIEW, chipStart: 500, chipWidth: 100, scrollLeft: START })).toBe(
      CENTERED,
    );
  });

  it("先頭に近いチップは 0 より手前へ戻さない", () => {
    expect(revealOffset({ ...VIEW, chipStart: 20, chipWidth: 60, scrollLeft: SCROLLED })).toBe(
      START,
    );
  });

  it("薄れの内側に収まっているチップがあるときは動かさない", () => {
    expect(
      revealOffset({ ...VIEW, chipStart: VISIBLE_START, chipWidth: 60, scrollLeft: SCROLLED }),
    ).toBe(SCROLLED);
  });

  it("薄れにかかるチップは中央へ寄せる", () => {
    expect(revealOffset({ ...VIEW, chipStart: IN_FADE, chipWidth: 60, scrollLeft: SCROLLED })).toBe(
      START,
    );
  });

  it("矢印 1 回で行の幅の 8 割だけ動く", () => {
    expect(pageDistance(WIDTH)).toBe(PAGE);
  });
});
