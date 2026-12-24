import { layer as nodePath } from "@effect/platform-node-shared/NodePath";
import { expect, layer } from "@effect/vitest";
import type { Path } from "effect";
import { Array as Arr, Effect, pipe } from "effect";

import type { DocumentError } from "./links.ts";
import { isExternalLink, resolveInside, safeLink } from "./links.ts";

/** @hime5 calduren.document.links.test.sequential */
const sequential = { concurrency: 1 } as const;

/** @hime5 calduren.document.links.test.unsafe */
const UNSAFE = [
  "vbscript:x",
  "data:text/html;base64,AAAA",
  "data:image/svg+xmlx,",
  "file:///etc/passwd",
];

/** @hime5 calduren.document.links.test.safe */
const SAFE = [
  "https://example.com",
  "mailto:a@example.com",
  "tel:+810000",
  "data:image/png;base64,AAAA",
  "data:image/svg+xml,%3Csvg/%3E",
  "img/a.png",
  "#part",
  "/a",
];

const refused = (
  effect: Effect.Effect<string, DocumentError, Path.Path>,
): Effect.Effect<string, never, Path.Path> =>
  effect.pipe(
    Effect.as(""),
    Effect.catchTag("DocumentError", (failure) => Effect.succeed(failure.reason)),
  );

const allRefused = (reasons: readonly string[]): boolean =>
  pipe(
    reasons,
    Arr.every((reason) => reason !== ""),
  );

layer(nodePath)("links", (test) => {
  test.effect("refuses a scheme that can run script and keeps the rest", () =>
    Effect.gen(function* schemes() {
      const unsafe = yield* Effect.forEach(
        UNSAFE,
        (href) => refused(safeLink(href, "a.md")),
        sequential,
      );
      const safe = yield* Effect.forEach(
        SAFE,
        (href) => refused(safeLink(href, "a.md")),
        sequential,
      );

      expect(allRefused(unsafe)).toBe(true);
      expect(
        pipe(
          safe,
          Arr.every((reason) => reason === ""),
        ),
      ).toBe(true);
    }),
  );

  test.effect("joins a path under the folder and refuses one outside it", () =>
    Effect.gen(function* inside() {
      const joined = yield* resolveInside("sub", "../img/a.png", "sub/a.md");
      const outside = yield* Effect.forEach(
        ["../x.png", "../../etc/hostname", "a/../../x"],
        (target) => refused(resolveInside("", target, "a.md")),
        sequential,
      );

      expect(joined).toBe("img/a.png");
      expect(allRefused(outside)).toBe(true);
      expect([isExternalLink("https://a"), isExternalLink("a/b:c.png")]).toStrictEqual([
        true,
        false,
      ]);
    }),
  );
});
