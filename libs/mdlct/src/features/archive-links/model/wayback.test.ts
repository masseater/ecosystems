import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";

import { timestampIn } from "./wayback.ts";

describe("timestampIn", () => {
  it("reads the time of the closest available snapshot", () => {
    const body = {
      archived_snapshots: { closest: { available: true, timestamp: "20260101000000" } },
    };

    expect(timestampIn(body)).toStrictEqual(Option.some("20260101000000"));
  });

  it("finds nothing when the page has no snapshot", () => {
    expect(timestampIn({ archived_snapshots: {} })).toStrictEqual(Option.none());
  });
});
