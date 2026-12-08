import { Array as Arr, Option, String as Str, pipe } from "effect";

import {
  is,
  isNot,
  reaches,
  reachesWithout,
  startsWith,
  take,
} from "#/presets/audit-workflows/args.ts";
import type { Predicate, Taken } from "#/presets/audit-workflows/args.ts";
import type { Audit, AuditContext, Drafts } from "#/presets/audit-workflows/audit.ts";
import type { Coordinate } from "#/presets/audit-workflows/coordinate-model.ts";
import { all, configurable, field, not, usageOf } from "#/presets/audit-workflows/coordinate.ts";
import {
  at,
  atPath,
  confidence,
  finding,
  severity,
  SEVERITY,
} from "#/presets/audit-workflows/finding.ts";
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
import { hasIdToken } from "#/presets/audit-workflows/workflow.ts";

/** @hime5 fu4.use-trusted-publishing.meta Identifier and summary of the audit recommending trusted publishing over stored credentials. */
const meta = {
  ident: "use-trusted-publishing",
  desc: "prefer trusted publishing for authentication",
} as const;

/** @hime5 fu4.use-trusted-publishing.manual-login-note Annotation on the input that carries a hand-configured publishing credential. */
const MANUAL_LOGIN_NOTE = "uses a manually-configured credential instead of Trusted Publishing";

/** @hime5 fu4.use-trusted-publishing.python-indices PyPI upload endpoints that support trusted publishing. */
const PYTHON_INDICES = ["https://upload.pypi.org/legacy/", "https://test.pypi.org/legacy/"];

/** @hime5 fu4.use-trusted-publishing.ruby-indices RubyGems servers that support trusted publishing. */
const RUBY_INDICES = ["https://rubygems.org"];

/** @hime5 fu4.use-trusted-publishing.npm-indices npm registry addresses that support trusted publishing. */
const NPM_INDICES = ["https://registry.npmjs.org", "https://registry.npmjs.org/"];

/** @hime5 fu4.use-trusted-publishing.free-string Input kind accepting any string value. */
const FREE = { type: "free-string" } as const;

/** @hime5 fu4.use-trusted-publishing.boolean Input kind accepting true or false. */
const BOOLEAN = { type: "boolean" } as const;

const exact = (items: readonly string[]) => ({ type: "exact", items }) as const;

const optIn = field("opt-in");

/** @hime5 fu4.use-trusted-publishing.pypi-password Condition met when the PyPI publish action is given a password. */
const PYPI_PASSWORD = optIn("password")(FREE)(false);

/** @hime5 fu4.use-trusted-publishing.pypi-index Condition met when the PyPI publish action targets a trusted-publishing index under either input spelling. */
const PYPI_INDEX = all(
  optIn("repository-url")(exact(PYTHON_INDICES))(true),
  optIn("repository_url")(exact(PYTHON_INDICES))(true),
);

/** @hime5 fu4.use-trusted-publishing.ruby-trusted Condition met when the gem release action sets up a trusted publisher. */
const RUBY_TRUSTED = optIn("setup-trusted-publisher")(BOOLEAN)(true);

/** @hime5 fu4.use-trusted-publishing.ruby-token Condition met when RubyGems credentials are configured with an API token. */
const RUBY_TOKEN = optIn("api-token")(FREE)(false);

/** @hime5 fu4.use-trusted-publishing.ruby-server Condition met when RubyGems credentials target the public gem server. */
const RUBY_SERVER = optIn("gem-server")(exact(RUBY_INDICES))(true);

/** @hime5 fu4.use-trusted-publishing.npm-registry Condition met when setup-node points at the public npm registry. */
const NPM_REGISTRY = optIn("registry-url")(exact(NPM_INDICES))(true);

/** @hime5 fu4.use-trusted-publishing.npm-auth Condition met when setup-node turns on always-auth. */
const NPM_AUTH = optIn("always-auth")(BOOLEAN)(false);

/** @hime5 fu4.use-trusted-publishing.actions Publishing actions configured with a manual credential, each with the input to point at in a finding. */
const ACTIONS: readonly (readonly [Coordinate, readonly string[]])[] = [
  [
    configurable("pypa/gh-action-pypi-publish")(all(PYPI_PASSWORD, PYPI_INDEX)),
    ["with", "password"],
  ],
  [configurable("rubygems/release-gem")(not(RUBY_TRUSTED)), ["with", "setup-trusted-publisher"]],
  [
    configurable("rubygems/configure-rubygems-credentials")(all(RUBY_TOKEN, RUBY_SERVER)),
    ["with", "api-token"],
  ],
  [configurable("actions/setup-node")(all(NPM_REGISTRY, NPM_AUTH)), ["with", "always-auth"]],
];

type Publisher = (args: readonly string[]) => boolean;

const DRY_RUN = isNot("--dry-run");

const NOT_DRY_RUN_OR_N = isNot("--dry-run", "-n");

const withoutDryRun = reachesWithout(DRY_RUN);

const withoutDryRunOrN = reachesWithout(NOT_DRY_RUN_OR_N);

const firstOf =
  (...values: readonly string[]) =>
  (args: readonly string[]): Option.Option<Taken> =>
    take(is(...values))(args);

const uv: Publisher = (args) =>
  Option.exists(firstOf("publish", "run")(args), ({ value, rest }) => {
    if (value === "publish") {
      return pipe(rest, Arr.every(DRY_RUN));
    }
    return reaches(is("twine"), is("upload"))(rest);
  });

const yarn: Publisher = (args) =>
  Option.exists(firstOf("publish", "npm")(args), ({ value, rest }) => {
    if (value === "publish") {
      return true;
    }
    return withoutDryRunOrN(is("publish"))(rest);
  });

const isNpm: Predicate = (arg) => arg === "npm" || Str.startsWith("npm@")(arg);

const bunx: Publisher = (args) =>
  Option.exists(take(isNpm)(args), ({ rest }) => withoutDryRun(is("publish"))(rest));

/** @hime5 fu4.use-trusted-publishing.publishers Publishing command recognizers keyed by the executable name. */
const PUBLISHERS: ReadonlyMap<string, Publisher> = new Map([
  ["cargo", withoutDryRunOrN(is("publish"))],
  ["uv", uv],
  ["uvx", reaches(startsWith("twine"), is("upload"))],
  ["hatch", reaches(is("publish"))],
  ["pdm", reaches(is("publish"))],
  ["poetry", withoutDryRun(is("publish"))],
  ["twine", reaches(is("upload"))],
  ["pipx", reaches(is("run"), startsWith("twine"), is("upload"))],
  ["gem", reaches(is("push"))],
  ["bundle", reaches(is("exec"), is("gem"), is("push"))],
  ["npm", withoutDryRun(is("publish"))],
  ["yarn", yarn],
  ["pnpm", withoutDryRun(is("publish"))],
  ["bunx", bunx],
  ["bun", withoutDryRun(is("publish"))],
  ["nuget", reaches(is("push"))],
  ["nuget.exe", reaches(is("push"))],
  ["dotnet", reaches(is("nuget"), is("push"))],
]);

const pythonPublishes = reaches(is("-m"), is("twine"), is("upload"));

export const isPublishCommand =
  (name: string) =>
  (args: readonly string[]): boolean =>
    Option.match(Option.fromNullishOr(PUBLISHERS.get(name)), {
      onSome: (publisher) => publisher(args),
      onNone: () => Str.startsWith("python")(name) && pythonPublishes(args),
    });

export const publishCommands = matchingCommands((command) =>
  isPublishCommand(command.name)(command.args),
);

const actionFindings = (step: StepView): Drafts =>
  pipe(
    ACTIONS,
    Arr.flatMap(([coordinate, keys]) => {
      if (Option.isNone(usageOf(coordinate)(step))) {
        return [];
      }
      return [
        pipe(
          finding(meta),
          severity(SEVERITY.informational),
          confidence(SEVERITY.high),
          at(hidden(step.location)),
          atPath(step.location, primary, withKeys("uses"), annotated("this step")),
          atPath(step.location, primary, withKeys(...keys), annotated(MANUAL_LOGIN_NOTE)),
        ),
      ];
    }),
  );

const commandFindings = (step: StepView, run: string, context: AuditContext): Drafts =>
  pipe(
    Option.toArray(scriptDialectOf(step)),
    Arr.flatMap((dialect) => publishCommands(context.parseScript)(dialect, run)),
    Arr.map((command) =>
      pipe(
        finding(meta),
        severity(SEVERITY.informational),
        confidence(SEVERITY.high),
        at(hidden(step.location)),
        atPath(step.location, withKeys("run"), keyOnly, annotated("this step")),
        atPath(
          step.location,
          primary,
          withKeys("run"),
          withinAt(command.start)(command.text),
          annotated("this command"),
        ),
      ),
    ),
  );

/** @hime5 fu4.use-trusted-publishing.audit Audit pointing out publishing steps that could use OIDC trusted publishing instead of a long-lived credential. */
export const useTrustedPublishing: Audit = {
  ...meta,
  step: (step, context) => {
    const { body } = step;
    if (body.type !== "run" || Option.exists(step.job, hasIdToken)) {
      return actionFindings(step);
    }
    return [...actionFindings(step), ...commandFindings(step, body.run, context)];
  },
  compositeStep: actionFindings,
};
