import { describe, expect, it } from "@effect/vitest";
import { Option, String as Str } from "effect";

import { findPackageJson } from "./find.ts";

describe("findPackageJson", () => {
  it("finds the package.json of an installed package", () => {
    expect(
      Option.exists(
        findPackageJson("effect", import.meta.url),
        Str.endsWith("effect/package.json"),
      ),
    ).toBe(true);
  });

  it("returns none for a package that is not installed", () => {
    expect(Option.isNone(findPackageJson("kestrion-missing-package", import.meta.url))).toBe(true);
  });
});
