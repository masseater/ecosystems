import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { expect, layer } from "@effect/vitest";
import { Effect, FileSystem, String as Str } from "effect";

import { renderFindings } from "./render.ts";

/** @hime5 node-repo.test.findings.render.finding */
const FINDING = { rule: "name", file: "notes.ts", line: 2, column: 7, message: "Name it." };

layer(nodeServices)("renderFindings", (it) => {
  it.effect("shows the line that each finding points at", () =>
    Effect.gen(function* shown() {
      const fs = yield* FileSystem.FileSystem;
      const root = yield* fs.makeTempDirectoryScoped();
      yield* fs.writeFileString(`${root}/notes.ts`, 'const a = "あ";\nconst b = a;\n');
      const output = yield* renderFindings(root, [
        { ...FINDING, line: 1, length: 1 },
        { ...FINDING, length: 1 },
        { ...FINDING, line: 9 },
        { ...FINDING, file: "missing.ts" },
      ]);

      expect(Str.split(output, "\n")).toStrictEqual([
        "  × name: Name it.",
        "    ╭─[notes.ts:1:7]",
        '  1 │ const a = "あ";',
        "    ·       ─",
        "    ╰────",
        "",
        "  × name: Name it.",
        "    ╭─[notes.ts:2:7]",
        "  2 │ const b = a;",
        "    ·       ─",
        "    ╰────",
        "",
        "  × name: Name it.",
        "    ╭─[notes.ts:9:7]",
        "    ╰────",
        "",
        "  × name: Name it.",
        "    ╭─[missing.ts:2:7]",
        "    ╰────",
      ]);
    }).pipe(Effect.scoped),
  );
});

layer(nodeServices)("a finding after a wide character", (it) => {
  it.effect("puts the underline at the display width", () =>
    Effect.gen(function* wide() {
      const fs = yield* FileSystem.FileSystem;
      const root = yield* fs.makeTempDirectoryScoped();
      yield* fs.writeFileString(`${root}/wide.ts`, "あb\n");
      const output = yield* renderFindings(root, [
        { ...FINDING, file: "wide.ts", line: 1, column: 2, length: 1 },
      ]);

      expect(Str.split(output, "\n")).toStrictEqual([
        "  × name: Name it.",
        "    ╭─[wide.ts:1:2]",
        "  1 │ あb",
        "    ·   ─",
        "    ╰────",
      ]);
    }).pipe(Effect.scoped),
  );
});

layer(nodeServices)("a finding with an excerpt", (it) => {
  it.effect("shows the excerpt instead of the file on disk", () =>
    Effect.gen(function* excerpted() {
      const fs = yield* FileSystem.FileSystem;
      const root = yield* fs.makeTempDirectoryScoped();
      yield* fs.writeFileString(`${root}/notes.ts`, "const other = 1;\nconst line = 2;\n");
      const output = yield* renderFindings(root, [
        { ...FINDING, length: 1, excerpt: "const b = a;" },
      ]);

      expect(Str.split(output, "\n")).toStrictEqual([
        "  × name: Name it.",
        "    ╭─[notes.ts:2:7]",
        "  2 │ const b = a;",
        "    ·       ─",
        "    ╰────",
      ]);
    }).pipe(Effect.scoped),
  );
});

layer(nodeServices)("a finding with length 0", (it) => {
  it.effect("underlines at least one character", () =>
    Effect.gen(function* zeroLength() {
      const fs = yield* FileSystem.FileSystem;
      const root = yield* fs.makeTempDirectoryScoped();
      yield* fs.writeFileString(`${root}/notes.ts`, "const a = 1;\n");
      const output = yield* renderFindings(root, [
        { ...FINDING, file: "notes.ts", line: 1, column: 7, length: 0 },
      ]);

      expect(Str.split(output, "\n")).toStrictEqual([
        "  × name: Name it.",
        "    ╭─[notes.ts:1:7]",
        "  1 │ const a = 1;",
        "    ·       ─",
        "    ╰────",
      ]);
    }).pipe(Effect.scoped),
  );
});
