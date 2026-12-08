import { Array as Arr, Option, String as Str, pipe } from "effect";

import { is, isOperand, next, reaches, take } from "#/presets/audit-workflows/args.ts";
import type { Taken } from "#/presets/audit-workflows/args.ts";
import type { Audit, AuditContext, Drafts } from "#/presets/audit-workflows/audit.ts";
import { SEVERITY } from "#/presets/audit-workflows/finding-model.ts";
import { at, atPath, confidence, finding, severity } from "#/presets/audit-workflows/finding.ts";
import {
  annotated,
  hidden,
  keyOnly,
  primary,
  withinAt,
  withKeys,
} from "#/presets/audit-workflows/location.ts";
import { matchingCommands, scriptDialectOf } from "#/presets/audit-workflows/script.ts";
import type { StepView } from "#/presets/audit-workflows/step.ts";

/**
 * Identifier and summary of the audit for packages installed in a step outside a lockfile.
 * @hime5 fu4.adhoc-packages.meta
 */
const meta = { ident: "adhoc-packages", desc: "ad-hoc installation of packages" } as const;

/** Tells whether the arguments of a package manager command add a package. */
type Installer = (args: readonly string[]) => boolean;

/**
 * Options of each package manager that take a separate value, so that value is not mistaken for the
 * subcommand.
 * @hime5 fu4.adhoc-packages.value-options
 */
const VALUE_OPTIONS: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  ["pnpm", new Set(["-C", "--dir", "-F", "--filter", "--filter-prod"])],
  ["yarn", new Set(["--cwd", "--mutex", "--cache-folder"])],
]);

/**
 * Subcommands of each package manager that wrap another subcommand, such as `yarn global add`.
 * @hime5 fu4.adhoc-packages.wrappers
 */
const WRAPPERS: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  ["yarn", new Set(["global"])],
  ["pnpm", new Set(["recursive", "multi", "m"])],
]);

/**
 * Spellings npm accepts for its install command, including its typo aliases.
 * @hime5 fu4.adhoc-packages.npm-installs
 */
const NPM_INSTALLS = new Set([
  "install",
  "i",
  "in",
  "ins",
  "inst",
  "insta",
  "instal",
  "isnt",
  "isnta",
  "isntal",
  "isntall",
  "add",
]);

/** Tells whether a value appears in a package manager's entry of a lookup table. */
const listed =
  (table: ReadonlyMap<string, ReadonlySet<string>>, name: string) =>
  (value: string): boolean =>
    Option.exists(Option.fromNullishOr(table.get(name)), (values) => values.has(value));

/** Tells whether an option consumes the following argument as its value. */
const skipsValue = (name: string, option: string): boolean =>
  !Str.includes("=")(option) && listed(VALUE_OPTIONS, name)(option);

/** Finds the first operand of a command line, stepping over options and their values. */
const subcommand =
  (name: string) =>
  (args: readonly string[]): Option.Option<Taken> =>
    Option.flatMap(next(args), ({ value, rest }) => {
      if (value === "--") {
        return next(rest);
      }
      if (isOperand(value)) {
        return Option.some({ value, rest });
      }
      if (!skipsValue(name, value)) {
        return subcommand(name)(rest);
      }
      return Option.flatMap(next(rest), (skipped) => subcommand(name)(skipped.rest));
    });

/** Finds the effective subcommand behind yarn workspace scopes and wrapper subcommands. */
const scopedSubcommand =
  (name: string) =>
  (args: readonly string[]): Option.Option<Taken> =>
    Option.flatMap(subcommand(name)(args), (first) => {
      if (name === "yarn" && first.value === "workspace") {
        return Option.flatMap(next(first.rest), (scope) => subcommand(name)(scope.rest));
      }
      if (listed(WRAPPERS, name)(first.value)) {
        return subcommand(name)(first.rest);
      }
      return Option.some(first);
    });

/** Recognizes a yarn or pnpm invocation that adds at least one named package. */
const addsPackage =
  (name: string): Installer =>
  (args) =>
    Option.exists(
      scopedSubcommand(name)(args),
      ({ value, rest }) => value === "add" && pipe(rest, Arr.some(isOperand)),
    );

/** Recognizes an npm invocation that installs at least one named package. */
const npm: Installer = (args) =>
  Option.exists(
    take(isOperand)(args),
    ({ value, rest }) => NPM_INSTALLS.has(value) && pipe(rest, Arr.some(isOperand)),
  );

/**
 * Package manager commands mapped to the test that recognizes an ad hoc install with them.
 * @hime5 fu4.adhoc-packages.installers
 */
const INSTALLERS: ReadonlyMap<string, Installer> = new Map([
  ["gem", reaches(is("install", "i"), isOperand)],
  ["bundle", reaches(is("add"), isOperand)],
  ["npm", npm],
  ["yarn", addsPackage("yarn")],
  ["pnpm", addsPackage("pnpm")],
]);

/** Tells whether a command installs a package directly rather than from a lockfile. */
export const isAdhocInstall =
  (name: string) =>
  (args: readonly string[]): boolean =>
    Option.exists(Option.fromNullishOr(INSTALLERS.get(name)), (installer) => installer(args));

/** Finds the commands of a run script that install packages ad hoc. */
export const installCommands = matchingCommands((command) =>
  isAdhocInstall(command.name)(command.args),
);

/** Low-severity findings at each ad hoc install command in a run step. */
const check = (step: StepView, context: AuditContext): Drafts => {
  const { body } = step;
  if (body.type !== "run") {
    return [];
  }
  return pipe(
    Option.toArray(scriptDialectOf(step)),
    Arr.flatMap((dialect) => installCommands(context.parseScript)(dialect, body.run)),
    Arr.map((command) =>
      pipe(
        finding(meta),
        severity(SEVERITY.low),
        confidence(SEVERITY.high),
        at(hidden(step.location)),
        atPath(step.location, withKeys("run"), keyOnly, annotated("this step")),
        atPath(
          step.location,
          primary,
          withKeys("run"),
          withinAt(command.start)(command.text),
          annotated("installs a package outside of a lockfile"),
        ),
      ),
    ),
  );
};

/**
 * Audit that flags run steps installing packages without a lockfile, which leaves their versions
 * unpinned.
 * @hime5 fu4.adhoc-packages.audit
 */
export const adhocPackages: Audit = { ...meta, step: check, compositeStep: check };
