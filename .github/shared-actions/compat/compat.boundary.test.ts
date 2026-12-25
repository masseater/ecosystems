import { spawnSync } from "node:child_process";
import { mkdtempDisposableSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { expect, test } from "vite-plus/test";

import { EXIT_FAILURE } from "#shared/runner.ts";

/** @hime5 ecosystems.test.compat.executable */
const EXECUTABLE = 0o755;

/** @hime5 ecosystems.test.compat.exit-success */
const EXIT_SUCCESS = 0;

/** @hime5 ecosystems.test.compat.vp */
const VP = `#!/usr/bin/env node
const { appendFileSync } = require("node:fs");
const args = process.argv.slice(2);
appendFileSync(process.env.CALLS, args.join(" ") + "\\n");
console.log("checked " + args.at(-1));
process.exitCode = args.at(-1) === process.env.BROKEN ? 3 : 0;
`;

/** @hime5 ecosystems.test.compat.ended */
interface Ended {
  readonly status: number | null;
  readonly calls: readonly string[];
  readonly output: readonly string[];
}

const linesOf = (text: string): readonly string[] => text.trimEnd().split("\n");

const checked = (workspaces: string, broken: string): Ended => {
  using directory = mkdtempDisposableSync(path.join(tmpdir(), "compat-"));
  const inside = (name: string): string => path.join(directory.path, name);
  writeFileSync(inside("vp"), VP, { mode: EXECUTABLE });
  const { status, stdout } = spawnSync(
    process.execPath,
    [path.join(import.meta.dirname, "compat.ts")],
    {
      encoding: "utf8",
      env: {
        BROKEN: broken,
        CALLS: inside("calls"),
        PATH: [directory.path, path.dirname(process.execPath)].join(path.delimiter),
        WORKSPACES: workspaces,
      },
    },
  );
  return { status, calls: linesOf(readFileSync(inside("calls"), "utf8")), output: linesOf(stdout) };
};

test("goes on after a workspace that fails, names it at the end and fails", () => {
  expect(checked("libs/a libs/b libs/c", "compat:libs/b")).toStrictEqual({
    status: EXIT_FAILURE,
    calls: [
      "run --ignore-depends-on compat:libs/a",
      "run --ignore-depends-on compat:libs/b",
      "run --ignore-depends-on compat:libs/c",
    ],
    output: [
      "::group::libs/a",
      "checked compat:libs/a",
      "::endgroup::",
      "::group::libs/b",
      "checked compat:libs/b",
      "::endgroup::",
      "::group::libs/c",
      "checked compat:libs/c",
      "::endgroup::",
      "::error::libs/b does not work with what it says it supports",
    ],
  });
});

test("passes when every workspace passes", () => {
  const { status, output } = checked("libs/a", "compat:libs/b");

  expect(status).toBe(EXIT_SUCCESS);
  expect(output).toStrictEqual(["::group::libs/a", "checked compat:libs/a", "::endgroup::"]);
});
