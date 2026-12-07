import { Array as Arr, Option, Result, String as Str, pipe } from "effect";

import { splitOnce } from "#/presets/audit-workflows/common.ts";
import type {
  RemoteTarget,
  RemoteUrl,
  PreCommitConfigModel,
  PreCommitHooksModel,
  RepoModel,
} from "#/presets/audit-workflows/pre-commit-model.ts";

import { anyScalar, required, sequence, string, struct } from "./decode.ts";
import type { Decoder } from "./decode.ts";

/**
 * Repository names in a pre-commit config that refer to built-in hook sources instead of a remote
 * repository.
 * @hime5 fu4.pre-commit-decode.special-repos
 */
const SPECIAL = new Set(["local", "meta", "builtin"]);

/** Builds a decoder for a list that must hold at least one item. */
const nonEmpty =
  <Value>(item: Decoder<Value>): Decoder<readonly Value[]> =>
  (node) =>
    Result.flatMap(sequence(item)(node), (items) =>
      Result.liftPredicate(
        items,
        (each) => Arr.isReadonlyArrayNonEmpty(each),
        () => "expected at least one item in list",
      ),
    );

/** Reads one hook entry of a repository, which must give its id. */
const hook = struct((fields) => required("id")(string)(fields));

/** Parses a repository address as a URL, keeping the parts the audit needs. */
const parseUrl = (text: string): Result.Result<RemoteUrl, string> =>
  Result.try({
    try: (): RemoteUrl => {
      const { href, protocol, hostname, pathname } = new URL(text);
      return { href, protocol, hostname, pathname };
    },
    catch: () => `invalid URL: ${text}`,
  });

/** Message for a repository address in SCP form that is malformed. */
const invalidScp = (raw: string): string => `invalid SCP Git target: ${raw}`;

/** Strips the user part of an SCP-style Git address, rejecting an empty user or host. */
const scpRest = (raw: string): Result.Result<string, string> =>
  Option.match(splitOnce(raw, "@"), {
    onNone: () => Result.succeed(raw),
    onSome: ([user, rest]) =>
      Result.liftPredicate(
        rest,
        () => Str.isNonEmpty(user),
        () => invalidScp(raw),
      ),
  });

/** Reads an SCP-style Git address into its host and path. */
const scpOf = (raw: string): Result.Result<RemoteTarget, string> =>
  Result.flatMap(scpRest(raw), (rest) =>
    pipe(
      splitOnce(rest, ":"),
      Option.filter(([host, path]) => Str.isNonEmpty(host) && Str.isNonEmpty(path)),
      Option.map(([host, path]): RemoteTarget => ({ type: "scp", raw, host, path })),
      Result.fromOption(() => invalidScp(raw)),
    ),
  );

/** Reads a repository address as a URL, an SCP address or a local path. */
const targetOf = (text: string): Result.Result<RemoteTarget, string> =>
  Result.match(parseUrl(text), {
    onSuccess: (url) => Result.succeed<RemoteTarget>({ type: "url", url }),
    onFailure: () =>
      Result.orElse(scpOf(text), () =>
        Result.map(parseUrl(`file://${text}`), (url): RemoteTarget => ({
          type: "path",
          path: text,
          url,
        })),
      ),
  });

/** Reads one repos entry, either a special source or a remote repository with its rev and hooks. */
const repo: Decoder<RepoModel> = struct((fields) =>
  Result.flatMap(required("repo")(string)(fields), (name): Result.Result<RepoModel, string> => {
    if (SPECIAL.has(name)) {
      return Result.succeed({ type: "special", repo: name });
    }
    return Result.gen(function* decode() {
      const target = yield* targetOf(name);
      const rev = yield* required("rev")(string)(fields);
      yield* required("hooks")(nonEmpty(hook))(fields);
      return { type: "remote", repo: name, target, rev };
    });
  }),
);

/** Reads a pre-commit config file into the model the audit checks. */
export const decodePreCommitConfig: Decoder<PreCommitConfigModel> = struct((fields) =>
  Result.map(required("repos")(nonEmpty(repo))(fields), (repos) => ({ repos })),
);

/** Reads one hook a hooks manifest defines, which must give its id, name, entry and language. */
const hookDefinition = struct((fields) =>
  Result.gen(function* decode() {
    const id = yield* required("id")(anyScalar)(fields);
    yield* required("name")(anyScalar)(fields);
    yield* required("entry")(anyScalar)(fields);
    yield* required("language")(anyScalar)(fields);
    return id;
  }),
);

/** Reads a pre-commit hooks manifest into the hooks it defines. */
export const decodePreCommitHooks: Decoder<PreCommitHooksModel> = (node) =>
  Result.map(nonEmpty(hookDefinition)(node), (hooks) => ({ hooks }));
