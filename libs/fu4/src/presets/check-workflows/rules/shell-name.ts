import { Array as Arr, Option, Order, String as Str, pipe } from "effect";

import { defaultShell } from "#/presets/check-workflows/shellcheck.ts";
import { runOf } from "#/presets/check-workflows/step.ts";
import { NOOP, workflowRule } from "#/presets/check-workflows/workflow-rule.ts";
import type { Fail, Visitor } from "#/presets/check-workflows/workflow-rule.ts";
import { quote, sortedQuotes } from "#/presets/text/index.ts";
import shells from "#/presets/upstream/shells.json" with { type: "json" };
import { containsExpression } from "#/presets/workflow/index.ts";
import type { Runner } from "#/presets/workflow/index.ts";
import type { Text } from "#/presets/yaml/index.ts";

/** @hime5 fu4.shell-name.platform */
export type Platform = "any" | "unix" | "windows";

/** @hime5 fu4.shell-name.upstream-shells */
const SHELLS: Readonly<Record<Exclude<Platform, "any">, readonly string[]>> = shells;

/** @hime5 fu4.shell-name.available-shells */
const AVAILABLE: Readonly<Record<Platform, readonly string[]>> = {
  unix: Arr.dedupe(Arr.sort(SHELLS.unix, Order.String)),
  windows: Arr.dedupe(Arr.sort(SHELLS.windows, Order.String)),
  any: Arr.dedupe(Arr.sort([...SHELLS.unix, ...SHELLS.windows], Order.String)),
};

/** @hime5 fu4.shell-name.platform-suffix */
const ON: Readonly<Record<Platform, string>> = {
  any: "",
  unix: " on macOS or Linux",
  windows: " on Windows",
};

/** @hime5 fu4.shell-name.unix-exact-labels */
const UNIX_EXACT = new Set(["macos", "linux"]);

/** @hime5 fu4.shell-name.unix-prefixes */
const UNIX_PREFIXES: readonly string[] = ["macos-", "ubuntu-"];

const isWindows = (lower: string): boolean =>
  lower === "windows" || Str.startsWith("windows-")(lower);

const isUnix = (lower: string): boolean =>
  UNIX_EXACT.has(lower) ||
  pipe(
    UNIX_PREFIXES,
    Arr.some((prefix) => Str.startsWith(prefix)(lower)),
  );

const kindOf = (label: Text): Option.Option<Platform> => {
  const lower = Str.toLowerCase(label.value);
  if (isWindows(lower)) {
    return Option.some("windows");
  }
  if (isUnix(lower)) {
    return Option.some("unix");
  }
  return Option.none();
};

export const platformOf = (runner: Runner): Platform => {
  let found: Platform = "any";
  const kinds = pipe(
    runner.labels,
    Arr.map((label) => kindOf(label)),
    Arr.getSomes,
  );
  for (const kind of kinds) {
    if (found !== "any" && found !== kind) {
      return "any";
    }
    found = kind;
  }
  return found;
};

const isAccepted = (value: string, names: readonly string[]): boolean =>
  Str.includes("{0}")(value) ||
  containsExpression(value) ||
  Arr.contains(names, Str.toLowerCase(value));

const check =
  (fail: Fail, platform: Platform) =>
  (shell: Text | undefined): void => {
    const invalid = pipe(
      Option.fromNullishOr(shell),
      Option.filter((found) => !isAccepted(found.value, AVAILABLE[platform])),
    );
    for (const found of Option.toArray(invalid)) {
      const name = Str.toLowerCase(found.value);
      const names = AVAILABLE[platform];
      const on = pipe(
        ON[platform],
        Option.liftPredicate(() => Arr.contains(AVAILABLE.any, name)),
        Option.getOrElse(() => ""),
      );
      fail(
        found,
        `shell name ${quote(found.value)} is invalid${on}. available names are ${sortedQuotes(names)}`,
      );
    }
  };

/** @hime5 fu4.check-shell-name.rule */
export const shellName = workflowRule({
  description: "Reports shell names that the runner does not provide",
  docs: "https://github.com/rhysd/actionlint/blob/main/docs/checks.md#check-shell-names",
  visitor: (fail): Visitor => {
    let platform: Platform = "any";
    return {
      ...NOOP,
      workflowPre: (workflow): void => {
        defaultShell(workflow.defaults).pipe(Option.getOrUndefined, check(fail, platform));
      },
      jobPre: (job): void => {
        for (const runner of Option.toArray(Option.fromNullishOr(job.runsOn))) {
          platform = platformOf(runner);
          defaultShell(job.defaults).pipe(Option.getOrUndefined, check(fail, platform));
        }
      },
      step: (step): void => {
        for (const run of Option.toArray(runOf(step))) {
          check(fail, platform)(run.shell);
        }
      },
      jobPost: (): void => {
        platform = "any";
      },
    };
  },
});
