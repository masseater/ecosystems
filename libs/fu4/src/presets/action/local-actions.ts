import { Array as Arr, Option, Result, String as Str, pipe } from "effect";

import type { Project } from "#/config/index.ts";
import type { ActionMetadata } from "#/presets/action/types.ts";
import { projectCache } from "#/presets/project-cache/index.ts";
import { quote } from "#/presets/text/index.ts";
import { localPath } from "#/presets/uses/index.ts";

import { decodeAction } from "./decode.ts";

export interface LocalAction {
  readonly metadata: ActionMetadata;
  readonly dir: string;
  readonly shown: string;
  readonly file: string;
  readonly cached: boolean;
}

export type Loaded = Option.Option<Result.Result<LocalAction, string>>;

/** @hime5 fu4.local-actions.metadata-files Metadata file names GitHub looks for in an action directory, in order. */
const FILES: readonly string[] = ["action.yaml", "action.yml"];

/** @hime5 fu4.local-actions.parent-segment Path segment that goes up one directory. */
const PARENT = "..";

/** @hime5 fu4.local-actions.skipped-segments Path segments that do not change the directory and are dropped when normalizing. */
const SKIPPED: readonly string[] = ["", "."];

/** @hime5 fu4.local-actions.cache Local actions already loaded in each project, so each action.yml is parsed once per run. */
const actions = projectCache<Option.Option<LocalAction>>();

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

export const joinPath =
  (dir: string) =>
  (file: string): string => {
    if (Str.isEmpty(dir)) {
      return file;
    }
    return `${dir}/${file}`;
  };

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
