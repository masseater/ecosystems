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

/**
 * Package ecosystems Dependabot accepts in package-ecosystem.
 * @hime5 fu4.dependabot-decode.package-ecosystems
 */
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

/**
 * Schedule intervals Dependabot accepts for checking updates.
 * @hime5 fu4.dependabot-decode.schedule-intervals
 */
const INTERVALS = [
  "daily",
  "weekly",
  "monthly",
  "quarterly",
  "semiannually",
  "yearly",
  "cron",
] as const;

/**
 * Weekdays a weekly Dependabot schedule may run on.
 * @hime5 fu4.dependabot-decode.schedule-days
 */
const DAYS = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
] as const;

/**
 * Kinds of dependency that allow rules and groups can select.
 * @hime5 fu4.dependabot-decode.dependency-types
 */
const DEPENDENCY_TYPES = ["direct", "indirect", "all", "production", "development"] as const;

/**
 * Smallest value a count in a Dependabot config may take.
 * @hime5 fu4.dependabot-decode.minimum-count
 */
const MINIMUM = 0;

/**
 * Default open pull request limit used when the config sets none.
 * @hime5 fu4.dependabot-decode.default-open-pull-requests-limit
 */
const NO_LIMIT = 0;

/**
 * Pattern of a version given as text that still counts as a whole number.
 * @hime5 fu4.dependabot-decode.digits
 */
const DIGITS = /^\d+$/u;

/** Empty list used when an optional list field is absent. */
const noStrings = (): readonly string[] => [];

/** Empty mapping used when an optional mapping field is absent. */
const noEntries = <Value>(): ReadonlyMap<string, Value> => new Map();

/** A number read from YAML together with whether it was written as an integer. */
interface Counted {
  readonly value: number;
  readonly isInteger: boolean;
}

/** Accepts only a non-negative integer, as Dependabot's unsigned fields require. */
const u64 = ({ value, isInteger }: Counted): Result.Result<number, string> =>
  Result.liftPredicate(
    value,
    (each) => isInteger && each >= MINIMUM,
    () => "expected u64",
  );

/**
 * Builds a decoder for a non-negative integer from a reader and a way to tell whether its value is
 * integral.
 */
const unsignedFrom =
  <Read>(read: Decoder<Read>, counted: (value: Read, tag: string) => Counted): Decoder<number> =>
  (node) =>
    pipe(
      read(node),
      Result.flatMap((value) => u64(counted(value, node.tag))),
    );

/** Reads a non-negative integer that YAML tags as an integer. */
const unsigned = unsignedFrom(number, (value, tag) => ({ value, isInteger: tag === "!!int" }));

/** Reads a non-negative integer that may also be written as text, as the version field allows. */
const lenientUnsigned = unsignedFrom(anyScalar, (text) => ({
  value: Number(text),
  isInteger: DIGITS.test(text),
}));

/** Reads a list of strings. */
const strings = sequence(string);

/** Accepts one of the schedule intervals. */
const intervals = literal(INTERVALS);

/** Accepts one of the schedule weekdays. */
const days = literal(DAYS);

/** Accepts one of the dependency kinds. */
const dependencyTypes = literal(DEPENDENCY_TYPES);

/** Reads a list of semver update levels a group covers. */
const updateTypes = sequence(literal(["major", "minor", "patch"]));

/** Accepts allow or deny for insecure external code execution. */
const insecureModes = literal(ALLOW_DENY);

/** Accepts one of the package ecosystems. */
const ecosystems = literal(ECOSYSTEMS);

/** Accepts whether Dependabot rebases its pull requests. */
const rebaseStrategies = literal(["auto", "disabled"]);

/** Reads the registries an update may use, given as one name or a list. */
const registries = scalarOrVector(string);

/** Accepts one of the ways Dependabot may change version requirements. */
const versioningStrategies = literal([
  "auto",
  "increase",
  "increase-if-necessary",
  "lockfile-only",
  "widen",
]);

/** Reads when Dependabot checks for updates. */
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

/** Reads the prefixes and scope of Dependabot commit messages. */
const commitMessage = struct((fields) =>
  Result.all([
    optional("prefix")(string)(fields),
    optional("prefix-development")(string)(fields),
    optional("include")(string)(fields),
  ]),
);

/** Reads the separator of Dependabot pull request branch names. */
const branchName = struct((fields) => optional("separator")(string)(fields));

/** Reads how many days Dependabot waits after a release before proposing it, by semver level. */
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

/** Reads one group of dependencies that are updated in a single pull request. */
const group = struct((fields) =>
  Result.all([
    optional("dependency-type")(dependencyTypes)(fields),
    defaulted("patterns")(strings)(noStrings)(fields),
    defaulted("exclude-patterns")(strings)(noStrings)(fields),
    defaulted("update-types")(updateTypes)(() => [])(fields),
  ]),
);

/** Reads the rules that pick which dependencies are updated. */
const allowEntries = sequence(
  struct((each) =>
    Result.all([
      optional("dependency-name")(string)(each),
      optional("dependency-type")(dependencyTypes)(each),
    ]),
  ),
);

/** Reads the dependency groups keyed by name. */
const groups = record(group);

/** Checks the optional fields of an updates entry that the model does not keep. */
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

/**
 * Fields of an updates entry that decide where it applies and whether it may join a multi-ecosystem
 * group.
 */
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

/** Reads the placement fields of an updates entry. */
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

/**
 * Tells whether an entry in a multi-ecosystem group lacks patterns or sets a field the group itself
 * owns.
 */
const conflictsWithGroup = (placement: Placement): boolean =>
  Option.isNone(placement.patterns) ||
  Option.isSome(placement.milestone) ||
  Option.isSome(placement.targetBranch) ||
  Option.isSome(placement.commitMessage) ||
  Option.isSome(placement.branchName);

/** Requires a directory and rejects a multi-ecosystem group whose entry conflicts with it. */
const checkPlacement = (placement: Placement): Result.Result<Option.Option<string>, string> => {
  if (Option.isNone(placement.directory) && Option.isNone(placement.directories)) {
    return Result.fail("missing directory");
  }
  if (Option.isSome(placement.multiEcosystemGroup) && conflictsWithGroup(placement)) {
    return Result.fail("invalid multi-ecosystem-group");
  }
  return Result.succeed(placement.multiEcosystemGroup);
};

/** Reads one updates entry into the model the audit checks. */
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

/** Reads one multi-ecosystem group with its schedule and pull request settings. */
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

/** Reads the multi-ecosystem groups keyed by name. */
const multiGroups = record(multiGroup);

/** Reads the list of updates entries. */
const updates = sequence(update);

/** Reads a Dependabot config file into the model the audit checks. */
export const decodeDependabot: Decoder<DependabotModel> = struct((fields) =>
  Result.gen(function* decode() {
    yield* required("version")(lenientUnsigned)(fields);
    yield* defaulted("enable-beta-ecosystems")(boolean)(() => false)(fields);
    yield* defaulted("multi-ecosystem-groups")(multiGroups)(noEntries)(fields);
    const decoded = yield* required("updates")(updates)(fields);
    return { updates: decoded };
  }),
);
