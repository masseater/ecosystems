import { spawnSync } from "node:child_process";
import { mkdtempDisposableSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { expect, test } from "vite-plus/test";

import { EXIT_FAILURE } from "#shared/runner.ts";

/** @hime5 ecosystems.test.prune-step.executable */
const EXECUTABLE = 0o755;

/** @hime5 ecosystems.test.prune-step.exit-success */
const EXIT_SUCCESS = 0;

/** @hime5 ecosystems.test.prune-step.gh */
const GH = `#!/usr/bin/env node
const { readFileSync, writeFileSync } = require("node:fs");
const args = process.argv.slice(2);
const caches = JSON.parse(readFileSync(process.env.CACHES, "utf8"));
if (args.includes("DELETE")) {
  const id = Number(args.at(-1).split("/").at(-1));
  const answer = process.env[\`ANSWER_\${id}\`];
  if (answer !== "refused") {
    writeFileSync(process.env.CACHES, JSON.stringify(caches.filter((cache) => cache.id !== id)));
  }
  process.exit(answer === "deleted" ? 0 : 1);
}
console.log(JSON.stringify([{ actions_caches: caches }]));
`;

/** @hime5 ecosystems.test.prune-step.ended */
interface Ended {
  readonly status: number | null;
  readonly stdout: string;
}

const prunedWhen = (first: string, second: string): Ended => {
  using directory = mkdtempDisposableSync(path.join(tmpdir(), "prune-caches-"));
  const inside = (name: string): string => path.join(directory.path, name);
  const caches = ["first", "second"].map((key, id) => ({
    id,
    key,
    ref: "refs/pull/1/merge",
    size_in_bytes: 0,
    created_at: "2026-12-25T09:30:00Z",
    last_accessed_at: "2026-12-25T09:30:00Z",
  }));
  writeFileSync(inside("gh"), GH, { mode: EXECUTABLE });
  writeFileSync(inside("caches.json"), JSON.stringify(caches));
  const { status, stdout } = spawnSync(
    process.execPath,
    [path.join(import.meta.dirname, "prune-caches.ts")],
    {
      encoding: "utf8",
      env: {
        ANSWER_0: first,
        ANSWER_1: second,
        CACHES: inside("caches.json"),
        DEFAULT_BRANCH: "main",
        GH_TOKEN: "token",
        GITHUB_REPOSITORY: "owner/name",
        PATH: [directory.path, path.dirname(process.execPath)].join(path.delimiter),
      },
    },
  );
  return { status, stdout };
};

test("a run that deletes every outdated entry ends well", () => {
  const { status, stdout } = prunedWhen("deleted", "deleted");

  expect(status).toBe(EXIT_SUCCESS);
  expect(stdout).toContain("0 caches, 0MB, after removing 2 caches, 0MB");
});

test("an entry that GitHub evicted in the meantime counts as deleted", () => {
  const { status, stdout } = prunedWhen("evicted", "deleted");

  expect(status).toBe(EXIT_SUCCESS);
  expect(stdout).toContain("after removing 2 caches");
});

test("a run that GitHub refuses one entry deletes the others and fails", () => {
  const { status, stdout } = prunedWhen("refused", "deleted");

  expect(status).toBe(EXIT_FAILURE);
  expect(stdout).toContain("1 caches, 0MB, after removing 1 caches, 0MB");
  expect(stdout).toContain("::error::GitHub did not delete 1 caches, 0MB: first\n");
});
