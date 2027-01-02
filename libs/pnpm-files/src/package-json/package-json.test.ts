import { describe, expect, it } from "@effect/vitest";
import { Option, Schema } from "effect";

import { PackageJsonSchema } from "./package-json.ts";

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

  it("decodes peer metadata whose optional flag is omitted", () => {
    expect(
      decode({
        peerDependenciesMeta: {
          gamma: { optional: true },
          alpha: { optional: false },
          beta: {},
        },
      }),
    ).toStrictEqual(
      Option.some({
        peerDependenciesMeta: {
          gamma: { optional: true },
          alpha: { optional: false },
          beta: {},
        },
      }),
    );
  });

  it("fails on peer metadata with a non-boolean optional flag", () => {
    expect(Option.isNone(decode({ peerDependenciesMeta: { beta: { optional: "yes" } } }))).toBe(
      true,
    );
  });

  it("fails on a field of the wrong type", () => {
    expect(Option.isNone(decode({ dependencies: "b" }))).toBe(true);
  });
});

describe("PackageJson nested objects", () => {
  it("keeps unknown fields of nested objects", () => {
    expect(
      decode({
        bugs: { url: "https://example.test/issues", email: "bugs@example.test", extra: "kept" },
        repository: { type: "git", url: "https://example.test/a" },
        publishConfig: {
          access: "public",
          registry: "https://registry.example",
          exports: { ".": "./a.js" },
        },
        native: { binary: "a", targets: ["x"], executable: true, extra: "kept" },
        peerDependenciesMeta: { beta: { optional: true, injected: true } },
      }),
    ).toStrictEqual(
      Option.some({
        bugs: { url: "https://example.test/issues", email: "bugs@example.test", extra: "kept" },
        repository: { type: "git", url: "https://example.test/a" },
        publishConfig: {
          access: "public",
          registry: "https://registry.example",
          exports: { ".": "./a.js" },
        },
        native: { binary: "a", targets: ["x"], executable: true, extra: "kept" },
        peerDependenciesMeta: { beta: { optional: true, injected: true } },
      }),
    );
  });
});
