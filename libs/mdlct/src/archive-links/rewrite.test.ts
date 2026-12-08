import { describe, expect, it } from "@effect/vitest";

import { snapshotUrlOf, withSnapshots } from "./rewrite.ts";

/** @hime5 mdlct.test.rewrite.page Live page whose links the tests point at its archived copy. */
const PAGE = "https://example.com/article";

/** @hime5 mdlct.test.rewrite.snapshot Wayback Machine copy of the page that links are rewritten to. */
const SNAPSHOT = snapshotUrlOf(PAGE, "20260101000000");

describe("withSnapshots", () => {
  it("points links and autolinks at the snapshot", () => {
    const text = `- [page](${PAGE})\n- <${PAGE}>\n`;

    expect(withSnapshots(text, new Map([[PAGE, SNAPSHOT]]))).toBe(
      `- [page](${SNAPSHOT})\n- <${SNAPSHOT}>\n`,
    );
  });

  it("leaves an archived copy and a longer URL alone", () => {
    const text = `- <${SNAPSHOT}>\n- <${PAGE}/more>\n`;

    expect(withSnapshots(text, new Map([[PAGE, SNAPSHOT]]))).toBe(text);
  });
});
