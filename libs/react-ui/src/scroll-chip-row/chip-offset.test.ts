import { describe, expect, it } from "vite-plus/test";

import { pageDistance, revealOffset } from "./chip-offset.ts";

const VIEW = { viewWidth: 400, margin: 48 };

const CENTERED = 350;

const PAGE = 400;

const WIDTH = 500;

const START = 0;

const SCROLLED = 120;

const VISIBLE_START = 200;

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
