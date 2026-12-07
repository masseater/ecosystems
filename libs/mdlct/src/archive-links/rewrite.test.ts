import { describe, expect, it } from "@effect/vitest";

import { snapshotUrlOf, withSnapshots } from "./rewrite.ts";

const PAGE = "https://example.com/article";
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
