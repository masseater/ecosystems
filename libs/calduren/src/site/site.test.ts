import { layer as nodeFileSystem } from "@effect/platform-node-shared/NodeFileSystem";
import { layer as nodePath } from "@effect/platform-node-shared/NodePath";
import { expect, layer } from "@effect/vitest";
import {
  Array as Arr,
  Effect,
  FileSystem,
  Layer,
  Option,
  Path,
  Record as Rec,
  String as Str,
  pipe,
} from "effect";

import { build } from "./site.ts";

/** @hime5 calduren.site.site.test.unsafe-links */
const UNSAFE_LINKS = [
  "[x](javascript:alert(1))",
  "[x](JavaScript:alert(1))",
  "[x](vbscript:msgbox)",
  "[x](data:text/html;base64,PHNjcmlwdD4=)",
  "![x](javascript:alert(1))",
];

/** @hime5 calduren.site.site.test.safe-links */
const SAFE_LINKS = [
  "[x](https://example.com/a)",
  "[x](mailto:a@example.com)",
  "[x](tel:+8100000000)",
  "![x](data:image/png;base64,AAAA)",
];

/** @hime5 calduren.site.site.test.sequential */
const sequential = { concurrency: 1 } as const;
/** @hime5 calduren.site.site.test.unsafe-reason */
const UNSAFE_REASON = "only http, https, mailto, tel and image data links";

/** @hime5 calduren.site.site.test.services */
const services = Layer.mergeAll(nodeFileSystem, nodePath);

const outlineOf = (groups: string): string =>
  `import { outline } from "@r_masseater/calduren";\nexport default outline({ title: "Doc", groups: [${groups}] });\n`;

const fileWritten = Effect.fn(function* fileWritten(
  dir: string,
  [name, text]: readonly [string, string],
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const file = path.join(dir, name);
  yield* fs.makeDirectory(path.dirname(file), { recursive: true });
  yield* fs.writeFileString(file, text);
});

const written = Effect.fn(function* written(files: Readonly<Record<string, string>>) {
  const fs = yield* FileSystem.FileSystem;
  const dir = yield* fs.makeTempDirectoryScoped({ prefix: "calduren-pages-" });
  yield* Effect.forEach(Rec.toEntries(files), (entry) => fileWritten(dir, entry), sequential);
  return dir;
});

const failureOf = Effect.fn(function* failureOf(page: string) {
  const dir = yield* written({
    "outline.ts": outlineOf('{ pages: [{ title: "A", file: "a.md" }] }'),
    "a.md": `${page}\n`,
  });
  return yield* build(`${dir}/outline.ts`).pipe(
    Effect.as(""),
    Effect.catchTag("DocumentError", (failure) => Effect.succeed(failure.reason)),
  );
});

const mentions = (reason: string, text: string): boolean => Str.includes(text)(reason);

const fileOf = (files: readonly (readonly [string, string])[], name: string): string =>
  pipe(
    files,
    Arr.findFirst(([file]) => file === name),
    Option.map(([, html]) => html),
    Option.getOrElse(() => ""),
  );

/** @hime5 calduren.site.site.test.built-pages */
const builtPages = Effect.gen(function* builtPagesOf() {
  const dir = yield* written({
    "outline.ts": outlineOf(
      '{ title: "Start", pages: [{ title: "Intro", file: "intro.md", pages: [{ title: "Child", file: "sub/child.md" }] }] }',
    ),
    "intro.md": "# Intro\n\nSee [child](sub/child.md#part).\n\n## Part\n",
    "sub/child.md": "# Child\n\n## Part\n",
  });
  const built = yield* build(`${dir}/outline.ts`);
  const names = pipe(
    built.files,
    Arr.map(([name]) => name),
  );
  return {
    names,
    index: fileOf(built.files, "index.html"),
    child: fileOf(built.files, "sub-child.html"),
  };
});

layer(services)("build", (test) => {
  test.effect("makes one page per outline entry, the first as the published page", () =>
    Effect.gen(function* pages() {
      const { names, index, child } = yield* builtPages;

      expect(names).toStrictEqual(["index.html", "sub-child.html"]);
      expect(Str.startsWith("<title>Doc</title>")(index)).toBe(true);
      expect(index).toContain('href="sub-child.html#part"');
      expect(index).toContain('<a href="#part">Part</a>');
      expect(Str.startsWith("<!doctype html>")(child)).toBe(true);
      expect(child).toContain('<a class="pager-prev" href="index.html" rel="prev">');
      expect(child).toContain("<li>Start</li><li>");
    }),
  );
});

layer(services)("build refusals", (test) => {
  test.effect("refuses unlisted pages, unsafe schemes, outside files and broken escapes", () =>
    Effect.gen(function* refused() {
      const unlisted = yield* failureOf("[b](b.md)");
      const unsafe = yield* Effect.forEach(UNSAFE_LINKS, failureOf, sequential);
      const outside = yield* failureOf("![x](../../../../etc/hostname)");
      const broken = yield* failureOf("[x](b%zz.md)");

      expect(unlisted).toBe("a.md links b.md, which outline.ts does not list");
      expect(
        pipe(
          unsafe,
          Arr.every((reason) => mentions(reason, UNSAFE_REASON)),
        ),
      ).toBe(true);
      expect(mentions(outside, "outside the document folder")).toBe(true);
      expect(mentions(broken, "not a valid link")).toBe(true);
    }),
  );

  test.effect("keeps a link with a safe scheme", () =>
    Effect.gen(function* safe() {
      const reasons = yield* Effect.forEach(SAFE_LINKS, failureOf, sequential);

      expect(
        pipe(
          reasons,
          Arr.every((reason) => reason === ""),
        ),
      ).toBe(true);
    }),
  );
});

/** @hime5 calduren.site.site.test.anchored-pages */
const anchoredPages = Effect.gen(function* anchoredPagesOf() {
  const dir = yield* written({
    "outline.ts": outlineOf(
      '{ pages: [{ title: "A", file: "a.md" }, { title: "B", file: "b.md" }] }',
    ),
    "a.md": "# A\n\n[b](b.md#a-2) [c](b.md#日本語) [d](b.md#b) [e](#sidebar)\n\n## Sidebar\n",
    "b.md": "# B\n\n## A-1\n\n## A\n\n## A\n\n## 日本語\n",
  });
  const built = yield* build(`${dir}/outline.ts`);
  return { index: fileOf(built.files, "index.html"), other: fileOf(built.files, "b.html") };
});

layer(services)("links to headings", (test) => {
  test.effect("numbers repeated headings as GitHub does and never reuses an id", () =>
    Effect.gen(function* ids() {
      const { index, other } = yield* anchoredPages;
      const found = pipe(
        Str.matchAll(/(?<=<h[12] id=")[^"]*/gu)(other),
        Arr.fromIterable,
        Arr.map(([id]) => id),
      );

      expect(found).toStrictEqual(["b", "a-1", "a", "a-2", "日本語"]);
      expect(index).toContain('<h2 id="sidebar">');
      expect(index).not.toContain('<nav class="sidebar" id="sidebar"');
    }),
  );

  test.effect("refuses a link to a heading that is not there", () =>
    Effect.gen(function* missing() {
      const same = yield* failureOf("# T\n\n[x](#nowhere)\n\n## Part");
      const other = yield* failureOf("[x](a.md#nowhere)\n\n## Part");
      const found = yield* failureOf("# T\n\n[x](#part) [y](a.md#t) [z](#)\n\n## Part");

      expect(same).toBe("a.md links #nowhere, but the headings of a.md are #t, #part");
      expect(other).toBe("a.md links a.md#nowhere, but the headings of a.md are #part");
      expect(found).toBe("");
    }),
  );
});

layer(services)("assets", (test) => {
  test.effect("publishes files whose flattened names are the same under different names", () =>
    Effect.gen(function* assets() {
      const dir = yield* written({
        "outline.ts": outlineOf('{ pages: [{ title: "A", file: "a.md" }] }'),
        "a.md": "![1](x/y.png) ![2](x-y.png) ![3](図%20%23.svg#icon)\n",
      });
      const built = yield* build(`${dir}/outline.ts`);
      const index = fileOf(built.files, "index.html");

      expect(built.assets).toStrictEqual([
        ["assets/x-y.png", `${dir}/x/y.png`],
        ["assets/x-y-2.png", `${dir}/x-y.png`],
        ["assets/図 #.svg", `${dir}/図 #.svg`],
      ]);
      expect(index).toContain('src="assets/x-y-2.png"');
      expect(index).toContain('src="assets/%E5%9B%B3%20%23.svg#icon"');
    }),
  );
});

layer(services)("code block languages", (test) => {
  test.effect("refuses a code block it cannot highlight", () =>
    Effect.gen(function* uncolored() {
      const unnamed = yield* failureOf("```\nconst a = 1;\n```");
      const unknown = yield* failureOf("- item\n\n  ```fumx\n  a\n  ```");
      const plain = yield* failureOf("```text\na\n```\n\n```ts\nconst a = 1;\n```");

      expect(mentions(unnamed, "a.md has a code block without a language")).toBe(true);
      expect(mentions(unknown, "a.md has a code block in fumx")).toBe(true);
      expect(plain).toBe("");
    }),
  );
});
