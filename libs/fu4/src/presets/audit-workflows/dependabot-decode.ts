import { Option, Result, pipe } from "effect";

import { ALLOW_DENY } from "#/presets/audit-workflows/config-model.ts";
import type { DependabotModel, UpdateModel } from "#/presets/audit-workflows/dependabot-model.ts";

import {
  anyScalar,
  boolean,
  defaulted,
  literal,
  number,
  optional,
  record,
  required,
  scalarOrVector,
  sequence,
  string,
  struct,
} from "./decode.ts";
import type { Decoder, Fields } from "./decode.ts";

/** @hime5 fu4.dependabot-decode.package-ecosystems Package ecosystems Dependabot accepts in package-ecosystem. */
const ECOSYSTEMS = [
  "apm",
  "bazel",
  "bun",
  "bundler",
  "cargo",
  "composer",
  "conda",
  "deno",
  "devcontainers",
  "docker",
  "docker-compose",
  "dotnet-sdk",
  "helm",
  "julia",
  "elm",
  "gitsubmodule",
  "github-actions",
  "gomod",
  "gradle",
  "maven",
  "mix",
  "nix",
  "npm",
  "nuget",
  "opentofu",
  "pip",
  "pre-commit",
  "pub",
  "rust-toolchain",
  "sbt",
  "swift",
  "terraform",
  "uv",
  "vcpkg",
] as const;

/** @hime5 fu4.dependabot-decode.schedule-intervals Schedule intervals Dependabot accepts for checking updates. */
const INTERVALS = [
  "daily",
  "weekly",
  "monthly",
  "quarterly",
  "semiannually",
  "yearly",
  "cron",
] as const;

/** @hime5 fu4.dependabot-decode.schedule-days Weekdays a weekly Dependabot schedule may run on. */
const DAYS = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
] as const;

/** @hime5 fu4.dependabot-decode.dependency-types Kinds of dependency that allow rules and groups can select. */
const DEPENDENCY_TYPES = ["direct", "indirect", "all", "production", "development"] as const;

/** @hime5 fu4.dependabot-decode.minimum-count Smallest value a count in a Dependabot config may take. */
const MINIMUM = 0;

/** @hime5 fu4.dependabot-decode.default-open-pull-requests-limit Default open pull request limit used when the config sets none. */
const NO_LIMIT = 0;

/** @hime5 fu4.dependabot-decode.digits Pattern of a version given as text that still counts as a whole number. */
const DIGITS = /^\d+$/u;

const noStrings = (): readonly string[] => [];

const noEntries = <Value>(): ReadonlyMap<string, Value> => new Map();

interface Counted {
  readonly value: number;
  readonly isInteger: boolean;
}

const u64 = ({ value, isInteger }: Counted): Result.Result<number, string> =>
  Result.liftPredicate(
    value,
    (each) => isInteger && each >= MINIMUM,
    () => "expected u64",
  );

const unsignedFrom =
  <Read>(read: Decoder<Read>, counted: (value: Read, tag: string) => Counted): Decoder<number> =>
  (node) =>
    pipe(
      read(node),
      Result.flatMap((value) => u64(counted(value, node.tag))),
    );

const unsigned = unsignedFrom(number, (value, tag) => ({ value, isInteger: tag === "!!int" }));

const lenientUnsigned = unsignedFrom(anyScalar, (text) => ({
  value: Number(text),
  isInteger: DIGITS.test(text),
}));

const strings = sequence(string);

const intervals = literal(INTERVALS);

const days = literal(DAYS);

const dependencyTypes = literal(DEPENDENCY_TYPES);

const updateTypes = sequence(literal(["major", "minor", "patch"]));

const insecureModes = literal(ALLOW_DENY);

const ecosystems = literal(ECOSYSTEMS);

const rebaseStrategies = literal(["auto", "disabled"]);

const registries = scalarOrVector(string);

const versioningStrategies = literal([
  "auto",
  "increase",
  "increase-if-necessary",
  "lockfile-only",
  "widen",
]);

const schedule = struct((fields) =>
  Result.gen(function* decode() {
    const interval = yield* required("interval")(intervals)(fields);
    yield* optional("day")(days)(fields);
    yield* optional("time")(string)(fields);
    yield* optional("timezone")(string)(fields);
    const cronjob = yield* optional("cronjob")(string)(fields);
    if ((interval === "cron") !== Option.isSome(cronjob)) {
      return yield* Result.fail("invalid schedule");
    }
    return interval;
  }),
);

const commitMessage = struct((fields) =>
  Result.all([
    optional("prefix")(string)(fields),
    optional("prefix-development")(string)(fields),
    optional("include")(string)(fields),
  ]),
);

const branchName = struct((fields) => optional("separator")(string)(fields));

const cooldown = struct((fields) =>
  Result.gen(function* decode() {
    const defaultDays = yield* optional("default-days")(unsigned)(fields);
    const semverMajorDays = yield* optional("semver-major-days")(unsigned)(fields);
    const semverMinorDays = yield* optional("semver-minor-days")(unsigned)(fields);
    const semverPatchDays = yield* optional("semver-patch-days")(unsigned)(fields);
    yield* defaulted("include")(strings)(noStrings)(fields);
    yield* defaulted("exclude")(strings)(noStrings)(fields);
    return { defaultDays, semverMajorDays, semverMinorDays, semverPatchDays };
  }),
);

const group = struct((fields) =>
  Result.all([
    optional("dependency-type")(dependencyTypes)(fields),
    defaulted("patterns")(strings)(noStrings)(fields),
    defaulted("exclude-patterns")(strings)(noStrings)(fields),
    defaulted("update-types")(updateTypes)(() => [])(fields),
  ]),
);

const allowEntries = sequence(
  struct((each) =>
    Result.all([
      optional("dependency-name")(string)(each),
      optional("dependency-type")(dependencyTypes)(each),
    ]),
  ),
);

const groups = record(group);

const validateUpdate = (fields: Fields): Result.Result<unknown, string> =>
  Result.all([
    defaulted("allow")(allowEntries)(() => [])(fields),
    defaulted("assignees")(strings)(noStrings)(fields),
    defaulted("groups")(groups)(noEntries)(fields),
    defaulted("open-pull-requests-limit")(unsigned)(() => NO_LIMIT)(fields),
    defaulted("rebase-strategy")(rebaseStrategies)(() => "auto" as const)(fields),
    defaulted("registries")(registries)(noStrings)(fields),
    defaulted("reviewers")(strings)(noStrings)(fields),
    optional("schedule")(schedule)(fields),
    defaulted("vendor")(boolean)(() => false)(fields),
    optional("versioning-strategy")(versioningStrategies)(fields),
    optional("exclude-paths")(strings)(fields),
  ]);

interface Placement {
  readonly directory: Option.Option<string>;
  readonly directories: Option.Option<readonly string[]>;
  readonly multiEcosystemGroup: Option.Option<string>;
  readonly patterns: Option.Option<readonly string[]>;
  readonly milestone: Option.Option<number>;
  readonly targetBranch: Option.Option<string>;
  readonly commitMessage: Option.Option<unknown>;
  readonly branchName: Option.Option<unknown>;
}

const placementOf = (fields: Fields): Result.Result<Placement, string> =>
  Result.all({
    directory: optional("directory")(string)(fields),
    directories: optional("directories")(strings)(fields),
    multiEcosystemGroup: optional("multi-ecosystem-group")(string)(fields),
    patterns: optional("patterns")(strings)(fields),
    milestone: optional("milestone")(unsigned)(fields),
    targetBranch: optional("target-branch")(string)(fields),
    commitMessage: optional("commit-message")(commitMessage)(fields),
    branchName: optional("pull-request-branch-name")(branchName)(fields),
  });

const conflictsWithGroup = (placement: Placement): boolean =>
  Option.isNone(placement.patterns) ||
  Option.isSome(placement.milestone) ||
  Option.isSome(placement.targetBranch) ||
  Option.isSome(placement.commitMessage) ||
  Option.isSome(placement.branchName);

const checkPlacement = (placement: Placement): Result.Result<Option.Option<string>, string> => {
  if (Option.isNone(placement.directory) && Option.isNone(placement.directories)) {
    return Result.fail("missing directory");
  }
  if (Option.isSome(placement.multiEcosystemGroup) && conflictsWithGroup(placement)) {
    return Result.fail("invalid multi-ecosystem-group");
  }
  return Result.succeed(placement.multiEcosystemGroup);
};

const update: Decoder<UpdateModel> = struct((fields) =>
  Result.gen(function* decode() {
    yield* validateUpdate(fields);
    const multiEcosystemGroup = yield* pipe(placementOf(fields), Result.flatMap(checkPlacement));
    const packageEcosystem = yield* required("package-ecosystem")(ecosystems)(fields);
    const insecureExternalCodeExecution = yield* defaulted("insecure-external-code-execution")(
      insecureModes,
    )(() => "deny" as const)(fields);
    const cooldownOf = yield* optional("cooldown")(cooldown)(fields);
    return {
      packageEcosystem,
      insecureExternalCodeExecution,
      cooldown: cooldownOf,
      multiEcosystemGroup,
    };
  }),
);

const multiGroup = struct((fields) =>
  Result.all([
    required("schedule")(schedule)(fields),
    defaulted("labels")(strings)(noStrings)(fields),
    optional("milestone")(unsigned)(fields),
    defaulted("assignees")(strings)(noStrings)(fields),
    optional("target-branch")(string)(fields),
    optional("commit-message")(commitMessage)(fields),
    optional("pull-request-branch-name")(branchName)(fields),
  ]),
);

const multiGroups = record(multiGroup);

const updates = sequence(update);

export const decodeDependabot: Decoder<DependabotModel> = struct((fields) =>
  Result.gen(function* decode() {
    yield* required("version")(lenientUnsigned)(fields);
    yield* defaulted("enable-beta-ecosystems")(boolean)(() => false)(fields);
    yield* defaulted("multi-ecosystem-groups")(multiGroups)(noEntries)(fields);
    const decoded = yield* required("updates")(updates)(fields);
    return { updates: decoded };
  }),
);
