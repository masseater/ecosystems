import { Array as Arr, Option, Result, String as Str, pipe } from "effect";

import type { Project } from "#/config/index.ts";
import type { ActionMetadata } from "#/presets/action/types.ts";
import { projectCache } from "#/presets/project-cache/index.ts";
import { quote } from "#/presets/text/index.ts";
import { localPath } from "#/presets/uses/index.ts";

import { decodeAction } from "./decode.ts";

/**
 * An action defined in the repository, with its metadata, its directory, the path shown in messages
 * and whether it came from the cache.
 */
export interface LocalAction {
  readonly metadata: ActionMetadata;
  readonly dir: string;
  readonly shown: string;
  readonly file: string;
  readonly cached: boolean;
}

/**
 * Result of looking for a local action: none when the spec is not local or no metadata file exists,
 * otherwise the action or a parse error.
 */
export type Loaded = Option.Option<Result.Result<LocalAction, string>>;

/**
 * Metadata file names GitHub looks for in an action directory, in order.
 * @hime5 fu4.local-actions.metadata-files
 */
const FILES: readonly string[] = ["action.yaml", "action.yml"];

/**
 * Path segment that goes up one directory.
 * @hime5 fu4.local-actions.parent-segment
 */
const PARENT = "..";

/**
 * Path segments that do not change the directory and are dropped when normalizing.
 * @hime5 fu4.local-actions.skipped-segments
 */
const SKIPPED: readonly string[] = ["", "."];

/**
 * Local actions already loaded in each project, so each action.yml is parsed once per run.
 * @hime5 fu4.local-actions.cache
 */
const actions = projectCache<Option.Option<LocalAction>>();

/**
 * Normalizes a relative path by resolving parent segments and dropping empty and current-directory
 * ones.
 */
export const cleanJoin = (relative: string): string => {
  const parts: string[] = [];
  for (const part of Str.split("/")(relative)) {
    if (part === PARENT) {
      parts.pop();
    } else if (!Arr.contains(SKIPPED, part)) {
      parts.push(part);
    }
  }
  return Arr.join(parts, "/");
};

/** Puts a file under a directory, leaving it as is when the directory is the root. */
export const joinPath =
  (dir: string) =>
  (file: string): string => {
    if (Str.isEmpty(dir)) {
      return file;
    }
    return `${dir}/${file}`;
  };

/**
 * Reads and decodes the metadata file of an action directory, reporting a parse failure with the
 * shown path.
 */
const load = (project: Project, dir: string): Loaded => {
  const shown = joinPath(project.root)(dir);
  return pipe(
    FILES,
    Arr.findFirst((file) =>
      Option.map(project.parse(joinPath(dir)(file)), (source) => ({ source, file })),
    ),
    Option.map(({ source, file }) =>
      Result.mapBoth(decodeAction(source), {
        onFailure: (message) => `could not parse action metadata in ${quote(shown)}: ${message}`,
        onSuccess: (metadata): LocalAction => ({ metadata, dir, shown, file, cached: false }),
      }),
    ),
  );
};

/**
 * Finds the local action a uses spec points to, reading it once and serving later lookups from the
 * cache.
 */
export const findAction =
  (project: Project) =>
  (spec: string): Loaded => {
    const relative = localPath(spec);
    if (Option.isNone(relative)) {
      return Option.none();
    }
    const hit = actions.get(project)(spec);
    if (Option.isSome(hit)) {
      return pipe(
        hit.value,
        Option.map((action) => Result.succeed({ ...action, cached: true })),
      );
    }
    const loaded = load(project, cleanJoin(relative.value));
    actions.set(project)(spec, pipe(loaded, Option.flatMap(Result.getSuccess)));
    return loaded;
  };
