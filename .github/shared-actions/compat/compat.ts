import { spawnSync } from "node:child_process";

import { EXIT_FAILURE, env } from "#shared/runner.ts";

/** @hime5 ecosystems.compat.passed */
const PASSED = 0;

const passes = (workspace: string): boolean => {
  console.log(`::group::${workspace}`);
  const { status } = spawnSync("vp", ["run", "--ignore-depends-on", `compat:${workspace}`], {
    stdio: "inherit",
  });
  console.log("::endgroup::");
  return status === PASSED;
};

if (import.meta.main) {
  const failed = env("WORKSPACES")
    .split(" ")
    .filter((workspace) => !passes(workspace));

  for (const workspace of failed) {
    console.log(`::error::${workspace} does not work with what it says it supports`);
    process.exitCode = EXIT_FAILURE;
  }
}
