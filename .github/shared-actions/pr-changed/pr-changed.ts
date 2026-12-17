import { appendTo, env, run } from "#shared/runner.ts";
import type { RunOptions } from "#shared/runner.ts";

/** @hime5 ecosystems.pr-changed.input */
export interface PrChangedInput {
  readonly repo: string;
  readonly number: string;
  readonly file: string;
  readonly token: string;
}

/** @hime5 ecosystems.pr-changed.deps */
export interface PrChangedDeps {
  readonly runCommand?: (command: string, args: readonly string[], options?: RunOptions) => string;
  readonly writeOutput?: (variable: string, entries: Readonly<Record<string, string>>) => void;
}

export const hasChangedFile = (output: string, file: string): boolean =>
  output.split("\n").includes(file);

export const runPrChanged = (input: PrChangedInput, deps: PrChangedDeps = {}): boolean => {
  const runCommand = deps.runCommand ?? run;
  const writeOutput = deps.writeOutput ?? appendTo;
  const output = runCommand(
    "gh",
    [
      "api",
      `repos/${input.repo}/pulls/${input.number}/files`,
      "--paginate",
      "--jq",
      ".[].filename",
    ],
    { env: { GH_TOKEN: input.token } },
  );
  const changed = hasChangedFile(output, input.file);
  if (changed) {
    writeOutput("GITHUB_OUTPUT", { changed: "true" });
  }
  return changed;
};

if (import.meta.main) {
  runPrChanged({
    repo: env("REPO"),
    number: env("NUMBER"),
    file: env("FILE"),
    token: env("GH_TOKEN"),
  });
}
