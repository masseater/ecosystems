import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempDisposableSync,
  readFileSync,
  readdirSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { Result } from "effect";
import { Yaml } from "effect/encoding";
import { expect, test } from "vite-plus/test";

import { EXIT_FAILURE, field, stringField } from "#shared/runner.ts";

/** @hime5 ecosystems.test.telemetry-step.executable */
const EXECUTABLE = 0o755;

/** @hime5 ecosystems.test.telemetry-step.exit-success */
const EXIT_SUCCESS = 0;

/** @hime5 ecosystems.test.telemetry-step.summary */
const SUMMARY = "vp-summary.json";

/** @hime5 ecosystems.test.telemetry-step.tools */
const TOOLS: Readonly<Record<string, string>> = {
  ps: "#!/usr/bin/env bash\n",
  sudo: "#!/usr/bin/env bash\n",
  pgrep: `#!/usr/bin/env bash
if [ "$1" = "-x" ]; then
  [ -n "$COLLECTOR" ] && echo "$COLLECTOR"
fi
`,
};

/** @hime5 ecosystems.test.telemetry-step.ended */
interface Ended {
  readonly status: number | null;
  readonly stdout: string;
  readonly kept: readonly string[];
  readonly summary: string;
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

const summaryIn = (files: string): string => {
  if (!readdirSync(files).includes(SUMMARY)) {
    return "";
  }
  return readFileSync(path.join(files, SUMMARY), "utf8");
};

/** @hime5 ecosystems.test.telemetry-step.start */
const START = `COLLECTOR=""
if [ "$RUNNING" = true ]; then
  env --default-signal=INT sleep 60 > /dev/null 2>&1 &
  COLLECTOR="$!"
fi
export COLLECTOR
`;

const placeIn = (root: string, versions: readonly string[]): void => {
  for (const [name, text] of Object.entries(TOOLS)) {
    writeFileSync(path.join(root, name), text, { mode: EXECUTABLE });
  }
  for (const [seconds, version] of versions.entries()) {
    const cache = path.join(root, "node_modules/.vite/task-cache", version);
    const summary = path.join(cache, "last-summary.json");
    mkdirSync(cache, { recursive: true });
    writeFileSync(summary, version);
    utimesSync(summary, seconds, seconds);
  }
};

const collected = (isRunning: boolean, versions: readonly string[]): Ended => {
  using directory = mkdtempDisposableSync(path.join(tmpdir(), "telemetry-step-"));
  const files = path.join(directory.path, "otel");
  placeIn(directory.path, versions);
  const command = `${START}${stepOf("collect")}`;
  const { status, stdout } = spawnSync(
    "bash",
    ["--noprofile", "--norc", "-eo", "pipefail", "-c", command],
    {
      cwd: directory.path,
      encoding: "utf8",
      env: {
        OTEL_FILES: files,
        PATH: [directory.path, process.env["PATH"]].join(path.delimiter),
        RUNNING: String(isRunning),
      },
    },
  );
  return { status, stdout, kept: readdirSync(files).toSorted(), summary: summaryIn(files) };
};

test("keeps the summary of the run, not the one that a restored cache of another vp holds", () => {
  const { status, summary } = collected(true, ["v9", "v24", "v10"]);

  expect(status).toBe(EXIT_SUCCESS);
  expect(summary).toBe("v10");
});

test("fails, and keeps the other files, when vp left no summary", () => {
  const { status, stdout, kept } = collected(true, []);

  expect(status).toBe(EXIT_FAILURE);
  expect(stdout).toBe("::error::vp left no run summary\n");
  expect(kept).toStrictEqual(["blocked.txt", "processes.txt"]);
});

test("fails, and keeps the summary, when the collector was not running", () => {
  const { status, stdout, summary } = collected(false, ["v24"]);

  expect(status).toBe(EXIT_FAILURE);
  expect(stdout).toContain("::error::the OpenTelemetry Collector was not running");
  expect(summary).toBe("v24");
});
