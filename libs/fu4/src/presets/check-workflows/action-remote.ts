import { Array as Arr, Option, String as Str, pipe } from "effect";

import { OUTDATED, popular } from "#/presets/action/index.ts";
import type { Fail } from "#/presets/check-workflows/workflow-rule.ts";
import { quote } from "#/presets/text/index.ts";
import type { ExecAction } from "#/presets/workflow/index.ts";
import type { Text } from "#/presets/yaml/index.ts";

import { checkInputs } from "./action-inputs.ts";

/**
 * Prefix of an action reference that runs a Docker image.
 * @hime5 fu4.action-remote.docker-prefix
 */
const DOCKER = "docker://";

/**
 * Offset past a separator to the text after it.
 * @hime5 fu4.action-remote.next
 */
const NEXT = 1;

/**
 * Index where text begins, the start of the part before a separator.
 * @hime5 fu4.action-remote.start
 */
const START = 0;

/**
 * Reports an action reference that does not follow the owner, repo and ref format, with the reason.
 */
const invalidFormat = (fail: Fail, uses: Text, why: string): void => {
  fail(
    uses,
    `specifying action ${quote(uses.value)} in invalid format because ${why}. available formats are "{owner}/{repo}@{ref}" or "{owner}/{repo}/{path}@{ref}"`,
  );
};

/** Splits text at the first separator into the parts before and after it. */
const splitOnce =
  (separator: string) =>
  (text: string): Option.Option<readonly [string, string]> =>
    Option.map(Str.indexOf(separator)(text), (index) => [
      Str.slice(START, index)(text),
      Str.slice(index + NEXT)(text),
    ]);

/** Repository name of an action path, the part before any subdirectory. */
const repoOf = (rest: string): string =>
  pipe(
    Str.split("/")(rest),
    Arr.head,
    Option.getOrElse(() => ""),
  );

/** Reason an action path and ref are malformed, such as a missing owner or an empty repo. */
const ownedProblem = (path: string, reference: string): Option.Option<string> =>
  Option.match(splitOnce("/")(path), {
    onNone: () => Option.some("owner is missing"),
    onSome: ([owner, rest]) =>
      Option.liftPredicate(
        "owner and repo and ref should not be empty",
        () => Str.isEmpty(owner) || Str.isEmpty(repoOf(rest)) || Str.isEmpty(reference),
      ),
  });

/** Reason an action reference is malformed, starting with a missing ref. */
const formatProblem = (spec: string): Option.Option<string> =>
  Option.match(splitOnce("@")(spec), {
    onNone: () => Option.some("ref is missing"),
    onSome: ([path, reference]) => ownedProblem(path, reference),
  });

/**
 * Reporter and the uses value of a step calling an action from another repository or a Docker
 * image.
 */
export interface Remote {
  readonly fail: Fail;
  readonly uses: Text;
}

/**
 * Checks a step's action from another repository: its reference format, whether it is too old to
 * run, and its inputs for well-known actions.
 */
export const checkRepo =
  ({ fail, uses }: Remote) =>
  (exec: ExecAction): void => {
    for (const why of Option.toArray(formatProblem(uses.value))) {
      invalidFormat(fail, uses, why);
    }
    const metadata = popular(uses.value);
    if (Option.isNone(metadata)) {
      if (OUTDATED.has(uses.value)) {
        fail(
          uses,
          `the runner of ${quote(uses.value)} action is too old to run on GitHub Actions. update the action's version to fix this issue`,
        );
      }
      return;
    }
    if (!metadata.value.skipInputs) {
      checkInputs({ fail, uses, describe: quote(uses.value) })(metadata.value, exec);
    }
  };

/** Tells whether an action reference runs a Docker image instead of a repository action. */
export const isDocker = (spec: string): boolean => Str.startsWith(DOCKER)(spec);

/** Reports a Docker action reference whose tag after the colon is empty. */
export const checkDocker = ({ fail, uses }: Remote): void => {
  const rest = Str.slice(DOCKER.length)(uses.value);
  const tagged = splitOnce(":")(rest);
  for (const [image, tag] of Option.toArray(tagged)) {
    if (Str.isEmpty(tag)) {
      fail(uses, `tag of Docker action should not be empty: ${quote(`${DOCKER}${image}`)}`);
    }
  }
};
