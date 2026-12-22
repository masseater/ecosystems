import { describe, expect, it } from "@effect/vitest";
import { checkDraft, guideOf } from "@r_masseater/quorvane";
import { Array as Arr, Effect, pipe } from "effect";

import { calduren } from "./language.ts";

const messagesOf = Effect.fn(function* messagesOf(pages: string) {
  const source = `import { outline } from "@r_masseater/calduren";\nexport default outline({ title: "Doc", groups: [{ pages: [\n${pages}\n] }] });\n`;
  const { diagnostics } = yield* checkDraft(calduren, source, "outline.ts");
  return pipe(
    diagnostics,
    Arr.map(({ line, message }) => `${String(line)} ${message}`),
  );
});

describe("the outline language", () => {
  it.effect("reads pages inside pages", () =>
    Effect.gen(function* nestedPages() {
      const messages = yield* messagesOf(
        '{ title: "A", file: "a.md", pages: [{ title: "B", file: "b.md" }] }',
      );

      expect(messages).toStrictEqual([]);
    }),
  );

  it.effect("reports a file listed twice at its second place", () =>
    Effect.gen(function* listedTwice() {
      const messages = yield* messagesOf(
        '{ title: "A", file: "a.md", pages: [\n{ title: "B", file: "./a.md" }] }',
      );

      expect(messages).toStrictEqual(['4 "./a.md" is already listed above']);
    }),
  );

  it.effect("describes the page that its guide refers to", () =>
    Effect.gen(function* definedPage() {
      const guide = yield* guideOf(calduren);

      expect(guide).toContain('"$defs":{"Page":{');
    }),
  );
});
