import { Array as Arr, Option, Predicate, Record as Rec, pipe } from "effect";
import { minimatch } from "minimatch";
import { parse } from "yaml";

import type { Fu4Config } from "#/config/index.ts";

import { actionlint } from "./presets.ts";

/**
 * Per-path setting in a project's actionlint.yaml, listing message patterns to ignore for files
 * matching a glob.
 */
interface PathRule {
  readonly ignore?: readonly string[];
}

/**
 * fu4 configuration equivalent to a project's actionlint.yaml together with a test for findings
 * that file suppresses.
 */
export interface ProjectConfig {
  readonly config: Fu4Config;
  readonly ignored: (file: string, message: string) => boolean;
}

/** Treats a parsed YAML value as an object, or as empty when it is not one. */
const recordOf = (value: unknown): Readonly<Record<string, unknown>> => {
  if (Predicate.isObject(value) && !Arr.isArray(value)) {
    return value;
  }
  return {};
};

/** Gives the ignore patterns of every path glob in actionlint.yaml that matches a file. */
const patternsFor =
  (paths: Readonly<Record<string, unknown>>) =>
  (file: string): readonly RegExp[] =>
    pipe(
      Rec.toEntries(paths),
      Arr.filter(([glob]) => minimatch(file, glob)),
      Arr.flatMap(([, rule]) => (recordOf(rule) as PathRule).ignore ?? []),
      Arr.map((source) => new RegExp(source, "u")),
    );

/**
 * Turns a project's actionlint.yaml into the fu4 actionlint preset with the same settings and its
 * path-based ignores, so upstream projects can be compared.
 */
export const projectConfigOf = (text: Option.Option<string>): ProjectConfig => {
  const raw = pipe(
    text,
    Option.map((found): unknown => parse(found)),
    Option.getOrUndefined,
    recordOf,
  );
  const { paths, ...settings } = raw;
  const patterns = patternsFor(recordOf(paths));
  return {
    config: { ...actionlint(), settings: { actionlint: settings } },
    ignored: (file, message) =>
      pipe(
        patterns(file),
        Arr.some((pattern) => pattern.test(message)),
      ),
  };
};
