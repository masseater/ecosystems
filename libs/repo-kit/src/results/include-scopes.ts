import { Array as Arr, Effect, Option, Schema, String as Str, pipe } from "effect";
import type { API } from "tsrs/sync";

import { RepositoryFiles } from "#/repository-files.ts";

import { answerOf } from "./recorded-files.ts";
import { walkedSources } from "./source-listing.ts";
import { PROBE_KIND, probeKeyOf } from "./unit-inputs.ts";
import type { Probe } from "./unit-inputs.ts";

/** @hime5 repo-kit.include-scopes.default-include */
const DEFAULT_INCLUDE = "**/*";

/** @hime5 repo-kit.include-scopes.config-dir */
const CONFIG_DIR = Arr.join(["$", "{configDir}"], "");

/** @hime5 repo-kit.include-scopes.path-separator */
const PATH_SEPARATOR = "/";

/** @hime5 repo-kit.include-scopes.any-characters */
const ANY_CHARACTERS = "*";

/** @hime5 repo-kit.include-scopes.any-character */
const ANY_CHARACTER = "?";

/** @hime5 repo-kit.include-scopes.extension-mark */
const EXTENSION_MARK = ".";

/** @hime5 repo-kit.include-scopes.answer-concurrency */
const ANSWER_CONCURRENCY = 16;

/** @hime5 repo-kit.include-scopes.spec-list */
const SpecList = Schema.Array(Schema.String).pipe(Schema.optionalKey);

/** @hime5 repo-kit.include-scopes.include-config */
const IncludeConfig = Schema.Struct({ include: SpecList, files: SpecList });

/** @hime5 repo-kit.include-scopes.config-specs */
interface ConfigSpecs {
  readonly include: Option.Option<readonly string[]>;
  readonly files: Option.Option<readonly string[]>;
}

type AskedProbe = Pick<Probe, "kind" | "path">;

const resolvedSpecs = (
  files: RepositoryFiles["Service"],
  configPath: string,
  leaf: string,
): ((specs: readonly string[]) => readonly string[]) => {
  const base = files.dirname(configPath);
  const leafDirectory = files.dirname(leaf);
  return Arr.map((spec) => files.resolve(base, Str.replaceAll(CONFIG_DIR, leafDirectory)(spec)));
};

const specsOf =
  (api: API, files: RepositoryFiles["Service"], leaf: string) =>
  (configPath: string): Option.Option<ConfigSpecs> =>
    pipe(
      Schema.decodeUnknownOption(IncludeConfig)(api.readConfigFile(configPath).config),
      Option.map((raw) => {
        const resolved = resolvedSpecs(files, configPath, leaf);
        return {
          include: Option.map(Option.fromUndefinedOr(raw.include), resolved),
          files: Option.map(Option.fromUndefinedOr(raw.files), resolved),
        };
      }),
    );

const hasWildcard = (segment: string): boolean =>
  Str.includes(ANY_CHARACTERS)(segment) || Str.includes(ANY_CHARACTER)(segment);

const wildcardProbe = (segments: readonly string[], index: number): AskedProbe => {
  const path = Arr.join(Arr.take(segments, index), PATH_SEPARATOR);
  const [, ...below] = Arr.drop(segments, index);
  if (Arr.isReadonlyArrayNonEmpty(below)) {
    return { kind: PROBE_KIND.sources, path };
  }
  return { kind: PROBE_KIND.entries, path };
};

const askedForInclude = (path: string): AskedProbe => {
  const segments = Str.split(path, PATH_SEPARATOR);
  const wildcard = Arr.findFirstIndex(segments, hasWildcard);
  if (Option.isSome(wildcard)) {
    return wildcardProbe(segments, wildcard.value);
  }
  const named = pipe(Arr.last(segments), Option.exists(Str.includes(EXTENSION_MARK)));
  if (named) {
    return { kind: PROBE_KIND.exists, path };
  }
  return { kind: PROBE_KIND.sources, path };
};

const includesOf = (
  specs: readonly ConfigSpecs[],
  files: RepositoryFiles["Service"],
  leaf: string,
): readonly string[] => {
  const include = pipe(
    specs,
    Arr.flatMap((each) => Option.getOrElse(each.include, (): readonly string[] => [])),
  );
  const declared = pipe(
    specs,
    Arr.some((each) => Option.isSome(each.include) || Option.isSome(each.files)),
  );
  if (declared) {
    return include;
  }
  return [files.resolve(files.dirname(leaf), DEFAULT_INCLUDE)];
};

const askedFor = (
  specs: readonly ConfigSpecs[],
  files: RepositoryFiles["Service"],
  leaf: string,
): readonly AskedProbe[] => {
  const listed = pipe(
    specs,
    Arr.flatMap((each) => Option.getOrElse(each.files, (): readonly string[] => [])),
    Arr.map((path): AskedProbe => ({ kind: PROBE_KIND.exists, path })),
  );
  const asked = [...pipe(includesOf(specs, files, leaf), Arr.map(askedForInclude)), ...listed];
  const keyed = pipe(
    asked,
    Arr.map((probe) => [probeKeyOf(probe), probe] as const),
  );
  return [...new Map(keyed).values()];
};

/** @hime5 repo-kit.include-scopes.scoped-probe */
interface ScopedProbe {
  readonly probe: Probe;
  readonly directories: readonly string[];
}

/** @hime5 repo-kit.include-scopes.include-scope */
export interface IncludeScope {
  readonly probes: readonly Probe[];
  readonly directories: readonly string[];
}

const answered =
  (files: RepositoryFiles["Service"]) =>
  (asked: AskedProbe): Effect.Effect<ScopedProbe, never, RepositoryFiles> => {
    if (asked.kind === PROBE_KIND.sources) {
      return walkedSources(asked.path).pipe(
        Effect.map(({ answer, directories }) => ({ probe: { ...asked, answer }, directories })),
      );
    }
    return answerOf(files)(asked).pipe(
      Effect.map((answer) => ({
        probe: { ...asked, answer },
        directories: [files.dirname(asked.path)],
      })),
    );
  };

export const includeProbes = (
  api: API,
  leaf: string,
  configs: readonly string[],
): Effect.Effect<Option.Option<IncludeScope>, never, RepositoryFiles> =>
  Effect.gen(function* includeScopes() {
    const files = yield* RepositoryFiles;
    const each = pipe(configs, Arr.map(specsOf(api, files, leaf)));
    const specs = Option.all(each);
    if (Option.isNone(specs)) {
      return Option.none();
    }
    const scoped = yield* Effect.forEach(askedFor(specs.value, files, leaf), answered(files), {
      concurrency: ANSWER_CONCURRENCY,
    });
    return Option.some({
      probes: pipe(
        scoped,
        Arr.map(({ probe }) => probe),
      ),
      directories: pipe(
        scoped,
        Arr.flatMap(({ directories }) => directories),
      ),
    });
  });
