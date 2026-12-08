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

/** @hime5 fu4.adhoc-packages.meta Identifier and summary of the audit for packages installed in a step outside a lockfile. */
const meta = { ident: "adhoc-packages", desc: "ad-hoc installation of packages" } as const;

type Installer = (args: readonly string[]) => boolean;

/** @hime5 fu4.adhoc-packages.value-options Options of each package manager that take a separate value, so that value is not mistaken for the subcommand. */
const VALUE_OPTIONS: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  ["pnpm", new Set(["-C", "--dir", "-F", "--filter", "--filter-prod"])],
  ["yarn", new Set(["--cwd", "--mutex", "--cache-folder"])],
]);

/** @hime5 fu4.adhoc-packages.wrappers Subcommands of each package manager that wrap another subcommand, such as `yarn global add`. */
const WRAPPERS: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  ["yarn", new Set(["global"])],
  ["pnpm", new Set(["recursive", "multi", "m"])],
]);

/** @hime5 fu4.adhoc-packages.npm-installs Spellings npm accepts for its install command, including its typo aliases. */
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

const listed =
  (table: ReadonlyMap<string, ReadonlySet<string>>, name: string) =>
  (value: string): boolean =>
    Option.exists(Option.fromNullishOr(table.get(name)), (values) => values.has(value));

const skipsValue = (name: string, option: string): boolean =>
  !Str.includes("=")(option) && listed(VALUE_OPTIONS, name)(option);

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

const addsPackage =
  (name: string): Installer =>
  (args) =>
    Option.exists(
      scopedSubcommand(name)(args),
      ({ value, rest }) => value === "add" && pipe(rest, Arr.some(isOperand)),
    );

const npm: Installer = (args) =>
  Option.exists(
    take(isOperand)(args),
    ({ value, rest }) => NPM_INSTALLS.has(value) && pipe(rest, Arr.some(isOperand)),
  );

/** @hime5 fu4.adhoc-packages.installers Package manager commands mapped to the test that recognizes an ad hoc install with them. */
const INSTALLERS: ReadonlyMap<string, Installer> = new Map([
  ["gem", reaches(is("install", "i"), isOperand)],
  ["bundle", reaches(is("add"), isOperand)],
  ["npm", npm],
  ["yarn", addsPackage("yarn")],
  ["pnpm", addsPackage("pnpm")],
]);

export const isAdhocInstall =
  (name: string) =>
  (args: readonly string[]): boolean =>
    Option.exists(Option.fromNullishOr(INSTALLERS.get(name)), (installer) => installer(args));

export const installCommands = matchingCommands((command) =>
  isAdhocInstall(command.name)(command.args),
);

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

/** @hime5 fu4.adhoc-packages.audit Audit that flags run steps installing packages without a lockfile, which leaves their versions unpinned. */
export const adhocPackages: Audit = { ...meta, step: check, compositeStep: check };
