import { describe, expect, it } from "@effect/vitest";
import { Option, Schema } from "effect";

import { PackageJsonSchema } from "./package-json.ts";

/**
 * Decodes an unknown value against the manifest schema without failing, so each case can check
 * whether a manifest is accepted.
 */
const decode = Schema.decodeUnknownOption(PackageJsonSchema);

describe("PackageJson", () => {
  it("decodes a manifest that holds only some fields", () => {
    expect(decode({ name: "alpha", dependencies: { beta: "1.0.0" } })).toStrictEqual(
      Option.some({ name: "alpha", dependencies: { beta: "1.0.0" } }),
    );
  });

  it("decodes both forms of bin and repository", () => {
    expect(
      Option.isSome(
        decode({
          bin: "./a.js",
          repository: { url: "git+https://example.test/a.git", directory: "libs/a" },
        }),
      ),
    ).toBe(true);
  });

  it("fails on a field of the wrong type", () => {
    expect(Option.isNone(decode({ dependencies: "b" }))).toBe(true);
  });
});
