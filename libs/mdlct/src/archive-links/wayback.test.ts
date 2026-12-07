import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";

import { savedTimestamp, timestampIn } from "./wayback.ts";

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

describe("savedTimestamp", () => {
  it("reads the time of the snapshot that a save redirected to", () => {
    expect(
      savedTimestamp(["https://web.archive.org/web/20261204084313/https://example.com/"]),
    ).toStrictEqual(Option.some("20261204084313"));
  });

  it("reads the snapshot from Content-Location when the save did not redirect", () => {
    expect(
      savedTimestamp([
        "https://web.archive.org/save/https://example.com/",
        "/web/20261204084641/https://example.com/",
      ]),
    ).toStrictEqual(Option.some("20261204084641"));
  });

  it("finds nothing when the save names no snapshot", () => {
    expect(savedTimestamp(["https://web.archive.org/save/https://example.com/"])).toStrictEqual(
      Option.none(),
    );
  });
});
