import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { expect, layer } from "@effect/vitest";
import { Effect, FileSystem, Path, String as Str } from "effect";

import { run } from "#/process/index.ts";

/** @hime5 node-repo.test.command.start-command.untitled */
const UNTITLED = "untitled.md";

/** @hime5 node-repo.test.command.start-command.titled */
const TITLED = "titled.md";

/** @hime5 node-repo.test.command.start-command.passed */
const PASSED = 0;

/** @hime5 node-repo.test.command.start-command.failed */
const FAILED = 1;

/** @hime5 node-repo.test.command.start-command.environment */
const QUIET = { GITHUB_ACTIONS: "", OTEL_TRACES_EXPORTER: "", OTEL_EXPORTER_OTLP_ENDPOINT: "" };

/** @hime5 node-repo.test.command.start-command.titles */
const TITLES = new URL("./titles.test.worklet.ts", import.meta.url).pathname;

/** @hime5 node-repo.test.command.start-command.source-maps */
const SOURCE_MAPS = new URL("./source-maps.test.worklet.ts", import.meta.url).pathname;

/** @hime5 node-repo.test.command.start-command.solutions */
const TITLE_SOLUTIONS = {
  correct: [UNTITLED],
  printsItself: ["--prints-itself", UNTITLED],
};

const ran = Effect.fn(function* ran(
  args: readonly string[],
  env: Readonly<Record<string, string>> = QUIET,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const cwd = yield* fs.makeTempDirectoryScoped();
  yield* fs.writeFileString(path.join(cwd, UNTITLED), "no title here\n");
  yield* fs.writeFileString(path.join(cwd, TITLED), "# title\n");
  return yield* run("node", [TITLES, ...args], {
    cwd,
    env,
  }).pipe(
    Effect.map((output) => ({ code: PASSED, output, message: "" })),
    Effect.catchTag("CommandFailed", ({ code, output, message }) =>
      Effect.succeed({ code, output, message }),
    ),
  );
}, Effect.scoped);

layer(nodeServices)("skill task: start-command", (it) => {
  it.effect("the correct solution shows the line and exits with 1", () =>
    Effect.gen(function* correct() {
      const { code, output } = yield* ran(TITLE_SOLUTIONS.correct);

      expect(code).toBe(FAILED);
      expect(output).toContain("× title: The first line must be a title.");
      expect(output).toContain(`[${UNTITLED}:1:1]`);
      expect(output).toContain(" 1 │ no title here");
      expect(output).toContain("titles: 1 ファイルを 1 個のルールで検査して、指摘が 1 件");
    }),
  );

  it.effect("a command that prints the findings itself exits with 0", () =>
    Effect.gen(function* prints() {
      const { code } = yield* ran(TITLE_SOLUTIONS.printsItself);

      expect(code).toBe(PASSED);
    }),
  );
});

layer(nodeServices)("start", (it) => {
  it.effect("exits with 0 when nothing was found", () =>
    Effect.gen(function* clean() {
      const { code, output } = yield* ran([TITLED]);

      expect(code).toBe(PASSED);
      expect(output).toBe("titles: 1 ファイルを 1 個のルールで検査して、指摘は無い");
    }),
  );

  it.effect("answers --version from the manifest", () =>
    Effect.gen(function* version() {
      const { output } = yield* ran(["--version"]);

      expect(output).toContain("1.2.3");
    }),
  );

  it.effect("prints a failure as one line with the name of the command", () =>
    Effect.gen(function* failed() {
      const { code, message } = yield* ran(["missing.md"]);

      expect(code).toBe(FAILED);
      expect(Str.split("\n")(message)).toStrictEqual([
        expect.stringContaining("failed with exit code 1"),
        "titles: cannot read missing.md",
      ]);
    }),
  );

  it.effect("marks the findings in GitHub Actions", () =>
    Effect.gen(function* annotated() {
      const { output } = yield* ran([UNTITLED], {
        ...QUIET,
        GITHUB_ACTIONS: "true",
      });

      expect(output).toContain("::error file=");
      expect(output).toContain("line=1,col=1,title=title::The first line must be a title.");
    }),
  );
});

layer(nodeServices)("the source maps of a command", (it) => {
  it.effect("are on, and those of effect stay unread", () =>
    Effect.gen(function* mapped() {
      const output = yield* run("node", [SOURCE_MAPS], { env: QUIET });

      expect(output).toBe("on: true, read for effect: false");
    }),
  );
});
