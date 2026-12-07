import { Array as Arr, Option, pipe } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { beaconHeadTags, beaconHtml } from "./web-analytics.ts";

/**
 * Sample Cloudflare Web Analytics site token that the beacon tags and HTML must carry through.
 * @hime5 react-ui.test.web-analytics.token
 */
const TOKEN = "0123456789abcdef0123456789abcdef";

describe("beaconHeadTags", () => {
  it("returns one script tag that carries the token", () => {
    const tags = beaconHeadTags(TOKEN);

    expect(
      pipe(
        Arr.head(tags),
        Option.map((tag) => [tag.injectTo, tag.attrs["data-cf-beacon"]]),
      ),
    ).toStrictEqual(Option.some(["head", `{"token":"${TOKEN}"}`]));
    expect(tags).toHaveLength(Arr.length([TOKEN]));
  });

  it("returns no tag when the token is missing or empty", () => {
    expect(beaconHeadTags({})).toStrictEqual([]);
    expect(beaconHeadTags("")).toStrictEqual([]);
  });
});

describe("beaconHtml", () => {
  it("returns an empty string without a token", () => {
    expect(beaconHtml({})).toBe("");
  });
});
