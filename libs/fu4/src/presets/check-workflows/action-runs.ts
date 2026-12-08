import { baseName } from "@r_masseater/path-kit";
import { Array as Arr, Option, Order, Record as Rec, String as Str, pipe } from "effect";

import type { Project } from "#/config/index.ts";
import { cleanJoin, joinPath } from "#/presets/action/index.ts";
import type { ActionRuns, LocalAction } from "#/presets/action/index.ts";
import type { Fail } from "#/presets/check-workflows/workflow-rule.ts";
import { quote } from "#/presets/text/index.ts";
import data from "#/presets/upstream/action.json" with { type: "json" };
import type { Text } from "#/presets/yaml/index.ts";

/**
 * GitHub documentation page on action metadata, linked from messages about the runs section.
 * @hime5 fu4.action-runs.docs-url
 */
export const DOCS =
  "https://docs.github.com/en/actions/creating-actions/metadata-syntax-for-github-actions";

/**
 * Node.js runner names GitHub accepts in runs.using, taken from upstream data.
 * @hime5 fu4.action-runs.runtimes
 */
const RUNTIMES: readonly string[] = data.runtimes;

/**
 * Prefixes of a Docker image that is pulled from a registry rather than built from a local file.
 * @hime5 fu4.action-runs.registries
 */
const REGISTRIES: readonly string[] = [
  "docker://",
  "gcr.io/",
  "pkg.dev/",
  "ghcr.io/",
  "docker.io/",
];

/**
 * File name a local image of a Docker action must have.
 * @hime5 fu4.action-runs.dockerfile
 */
const DOCKERFILE = "Dockerfile";

/** Key of a setting in the runs section. */
type Prop = keyof ActionRuns;

/**
 * Runs section keys as written in action.yml, paired with where the decoded metadata keeps them.
 * @hime5 fu4.action-runs.props
 */
const PROPS: readonly (readonly [string, Prop])[] = [
  ["main", "main"],
  ["pre", "pre"],
  ["pre-if", "preIf"],
  ["post", "post"],
  ["post-if", "postIf"],
  ["steps", "steps"],
  ["image", "image"],
  ["pre-entrypoint", "preEntrypoint"],
  ["entrypoint", "entrypoint"],
  ["post-entrypoint", "postEntrypoint"],
  ["args", "args"],
  ["env", "env"],
];

/**
 * Runs section keys a Docker action may not set.
 * @hime5 fu4.action-runs.docker-invalid
 */
const DOCKER_INVALID: readonly string[] = ["main", "pre", "pre-if", "post", "post-if", "steps"];

/**
 * Runs section keys a composite action may not set.
 * @hime5 fu4.action-runs.composite-invalid
 */
const COMPOSITE_INVALID: readonly string[] = [
  "main",
  "pre",
  "pre-if",
  "post",
  "post-if",
  "image",
  "pre-entrypoint",
  "entrypoint",
  "post-entrypoint",
  "args",
  "env",
];

/**
 * Runs section keys a JavaScript action may not set.
 * @hime5 fu4.action-runs.javascript-invalid
 */
const JAVASCRIPT_INVALID: readonly string[] = [
  "steps",
  "image",
  "pre-entrypoint",
  "entrypoint",
  "post-entrypoint",
  "args",
  "env",
];

/**
 * What checking a local action's runs section needs: the failure reporter, the project, the action
 * and the uses value that refers to it.
 */
export interface Local {
  readonly fail: Fail;
  readonly project: Project;
  readonly action: LocalAction;
  readonly uses: Text;
}

/**
 * Count of the final item kept apart when listing runner names with a closing and.
 * @hime5 fu4.action-runs.last-count
 */
const LAST = 1;

/**
 * Step count at or below which a composite action has no steps.
 * @hime5 fu4.action-runs.no-steps
 */
const NONE = 0;

/** Joins names into an English list with a closing and. */
const listed = (rest: readonly string[], last: string): string => {
  if (Arr.isReadonlyArrayEmpty(rest)) {
    return last;
  }
  return `${Arr.join(rest, ", ")}, and ${last}`;
};

/** Lists every valid runner name, quoted and sorted, for the unknown runner message. */
export const runtimes = (): string => {
  const quoted = pipe(Arr.sort(["composite", "docker", ...RUNTIMES], Order.String), Arr.map(quote));
  return Option.match(Arr.last(quoted), {
    onNone: () => "",
    onSome: (last) => listed(Arr.dropRight(quoted, LAST), last),
  });
};

/** Tells whether a runs section setting holds a value. */
const isSet = (runs: ActionRuns, prop: Prop): boolean => {
  const value = runs[prop];
  if (typeof value === "boolean") {
    return value;
  }
  if (typeof value === "string") {
    return Str.isNonEmpty(value);
  }
  return Option.exists(value, (count) => count > NONE);
};

/** Quoted action name for messages. */
const name = (local: Local): string => quote(local.action.metadata.name);

/** Quoted path of the action's directory for messages. */
const dir = (local: Local): string => quote(local.action.shown);

/** Reports a runs section key the action kind requires but the action leaves out. */
const missingProp = (local: Local, prop: string, kind: string): void => {
  local.fail(
    local.uses,
    `${quote(prop)} is required in "runs" section because ${name(local)} is a ${kind} action. the action is defined at ${dir(local)}`,
  );
};

/** Reports runs section keys that the action kind does not allow. */
const invalidProps = (local: Local, kind: string, props: readonly string[]): void => {
  const { runs } = local.action.metadata;
  for (const [prop, key] of PROPS) {
    if (Arr.contains(props, prop) && isSet(runs, key)) {
      local.fail(
        local.uses,
        `${quote(prop)} is not allowed in "runs" section because ${name(local)} is a ${kind} action. the action is defined at ${dir(local)}`,
      );
    }
  }
};

/** Reports a file named in the runs section that is missing from the action's directory. */
const fileExists = (local: Local, file: string, prop: string): void => {
  if (Str.isEmpty(file) || local.project.exists(cleanJoin(joinPath(local.action.dir)(file)))) {
    return;
  }
  local.fail(
    local.uses,
    `file ${quote(file)} does not exist in ${dir(local)}. it is specified at ${quote(prop)} key in "runs" section in ${name(local)} action`,
  );
};

/** Tells whether an image is pulled from a registry instead of built locally. */
const isOnRegistry = (image: string): boolean =>
  pipe(
    REGISTRIES,
    Arr.some((prefix) => Str.startsWith(prefix)(image)),
  );

/**
 * Requires a Docker action's image and checks that a local image is an existing file named
 * Dockerfile.
 */
const checkImage = (local: Local, image: string): void => {
  if (Str.isEmpty(image)) {
    missingProp(local, "image", "Docker");
    return;
  }
  if (isOnRegistry(image)) {
    return;
  }
  fileExists(local, image, "image");
  if (baseName(image) !== DOCKERFILE) {
    local.fail(
      local.uses,
      `the local file ${quote(image)} referenced from "image" key must be named "Dockerfile" in ${name(local)} action. the action is defined at ${dir(local)}`,
    );
  }
};

/** Checks the runs section of a Docker action: its image, entrypoint files and disallowed keys. */
const checkDocker = (local: Local): void => {
  const { runs } = local.action.metadata;
  checkImage(local, runs.image);
  fileExists(local, runs.preEntrypoint, "pre-entrypoint");
  fileExists(local, runs.entrypoint, "entrypoint");
  fileExists(local, runs.postEntrypoint, "post-entrypoint");
  invalidProps(local, "Docker", DOCKER_INVALID);
};

/** Checks that a composite action has steps and no keys meant for other kinds. */
const checkComposite = (local: Local): void => {
  if (Option.isNone(local.action.metadata.runs.steps)) {
    missingProp(local, "steps", "Composite");
  }
  invalidProps(local, "Composite", COMPOSITE_INVALID);
};

/** Checks a pre or post script file exists and is given whenever its condition is. */
const checkHook =
  (local: Local) =>
  (file: string, condition: string, prop: string): void => {
    fileExists(local, file, prop);
    if (Str.isEmpty(file) && Str.isNonEmpty(condition)) {
      local.fail(
        local.uses,
        `"${prop}" is required when "${prop}-if" is specified in "runs" section in ${name(local)} action. the action is defined at ${dir(local)}`,
      );
    }
  };

/** Checks a JavaScript action's main, pre and post scripts and disallowed keys. */
const checkJavaScript = (local: Local): void => {
  const { runs } = local.action.metadata;
  if (Str.isEmpty(runs.main)) {
    missingProp(local, "main", "JavaScript");
  } else {
    fileExists(local, runs.main, "main");
  }
  checkHook(local)(runs.pre, runs.preIf, "pre");
  checkHook(local)(runs.post, runs.postIf, "post");
  invalidProps(local, "JavaScript", JAVASCRIPT_INVALID);
};

/**
 * Reports an invalid runner and still checks it as JavaScript when it looks like a Node.js version.
 */
const checkUnknownRunner = (local: Local, using: string): void => {
  local.fail(
    local.uses,
    `invalid runner name ${quote(using)} at runs.using in ${name(local)} action defined at ${dir(local)}. valid runners are ${runtimes()}. see ${DOCS}#runs`,
  );
  if (Str.startsWith("node")(using)) {
    checkJavaScript(local);
  }
};

/**
 * Check to run for each runner name in runs.using.
 * @hime5 fu4.action-runs.runners
 */
const RUNNERS: Readonly<Record<string, (local: Local) => void>> = {
  ...Rec.fromIterableWith(RUNTIMES, (runtime) => [runtime, checkJavaScript]),
  docker: checkDocker,
  composite: checkComposite,
};

/** Checks a local action's runs section against the rules of its runner, as actionlint does. */
export const checkRuns = (local: Local): void => {
  const { using } = local.action.metadata.runs;
  if (Str.isEmpty(using)) {
    local.fail(
      local.uses,
      `"runs.using" is missing in local action ${name(local)} defined at ${dir(local)}`,
    );
    return;
  }
  Option.match(Rec.get(RUNNERS, using), {
    onNone: () => {
      checkUnknownRunner(local, using);
    },
    onSome: (run) => {
      run(local);
    },
  });
};
