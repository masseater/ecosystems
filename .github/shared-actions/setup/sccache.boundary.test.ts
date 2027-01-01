import { spawnSync } from "node:child_process";
import { mkdtempDisposableSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { Result } from "effect";
import { Yaml } from "effect/encoding";
import { expect, test } from "vite-plus/test";

import { field, stringField } from "#shared/runner.ts";

/** @hime5 ecosystems.test.sccache-step.executable */
const EXECUTABLE = 0o755;

/** @hime5 ecosystems.test.sccache-step.exit-success */
const EXIT_SUCCESS = 0;

/** @hime5 ecosystems.test.sccache-step.exit-refused */
const EXIT_REFUSED = 2;

/** @hime5 ecosystems.test.sccache-step.sccache */
const SCCACHE = `#!/usr/bin/env bash
echo "$SCCACHE_GHA_ENABLED" >> "$STARTS"
[[ " $ANSWERING " == *" $SCCACHE_GHA_ENABLED "* ]] || exit 2
`;

/** @hime5 ecosystems.test.sccache-step.ended */
interface Ended {
  readonly status: number | null;
  readonly starts: string;
}

const stepOf = (id: string): string => {
  const text = readFileSync(path.join(import.meta.dirname, "action.yml"), "utf8");
  const action = Result.getOrThrow(Yaml.parse(text));
  const steps = field(field(action, "runs"), "steps");
  if (!Array.isArray(steps)) {
    throw new TypeError("steps is not an array");
  }
  const step: unknown = steps.find((candidate: unknown) => field(candidate, "id") === id);
  return stringField(step, "run");
};

const startedWhen = (answering: string): Ended => {
  using directory = mkdtempDisposableSync(path.join(tmpdir(), "sccache-step-"));
  const inside = (name: string): string => path.join(directory.path, name);
  writeFileSync(inside("sccache"), SCCACHE, { mode: EXECUTABLE });
  const { status } = spawnSync(
    "bash",
    ["--noprofile", "--norc", "-eo", "pipefail", "-c", stepOf("sccache")],
    {
      env: {
        ANSWERING: answering,
        HOME: directory.path,
        PATH: process.env["PATH"],
        SCCACHE_GHA_ENABLED: "true",
        SCCACHE_PATH: inside("sccache"),
        STARTS: inside("starts"),
      },
    },
  );
  return { status, starts: readFileSync(inside("starts"), "utf8") };
};

test("sccache starts with the GitHub Actions cache", () => {
  expect(startedWhen("true false")).toStrictEqual({ status: EXIT_SUCCESS, starts: "true\n" });
});

test("sccache starts with the disk of the runner when GitHub does not answer", () => {
  expect(startedWhen("false")).toStrictEqual({ status: EXIT_SUCCESS, starts: "true\nfalse\n" });
});

test("the job fails when sccache starts with neither", () => {
  expect(startedWhen("")).toStrictEqual({ status: EXIT_REFUSED, starts: "true\nfalse\n" });
});
