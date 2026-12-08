import { Option, Result, String as Str, pipe } from "effect";

import type { Project } from "#/config/index.ts";
import { projectCache } from "#/presets/project-cache/index.ts";
import { quote } from "#/presets/text/index.ts";
import { localPath } from "#/presets/uses/index.ts";
import type { ReusableMetadata } from "#/presets/workflow/reusable-model.ts";

import { containsExpression } from "./expression-text.ts";
import { reusableOf } from "./reusable.ts";

export type Found = Result.Result<ReusableMetadata, string>;

/** @hime5 fu4.local-workflows.reusables Per-project cache of local reusable workflows already read, keyed by the uses spec. */
const reusables = projectCache<Option.Option<Found>>();

const unreadable = (spec: string, relative: string): Found =>
  Result.fail(
    `could not read reusable workflow file for ${quote(spec)}: open ${relative}: no such file or directory`,
  );

const load = (project: Project, spec: string, relative: string): Found =>
  Option.match(project.parse(relative), {
    onNone: () => unreadable(spec, relative),
    onSome: (source) =>
      Result.mapError(
        reusableOf(source),
        (message) =>
          `error while parsing reusable workflow ${quote(spec)}: ${Str.replaceAll("\n", " ")(message)}`,
      ),
  });

export const findReusable =
  (project: Project) =>
  (spec: string): Option.Option<Found> => {
    const relative = Option.filter(localPath(spec), () => !containsExpression(spec));
    if (Option.isNone(relative)) {
      return Option.none();
    }
    const hit = reusables.get(project)(spec);
    if (Option.isSome(hit)) {
      return hit.value;
    }
    const loaded = Option.some(load(project, spec, relative.value));
    reusables.set(project)(
      spec,
      pipe(
        loaded,
        Option.filter((found) => Result.isSuccess(found)),
      ),
    );
    return loaded;
  };

export const skipReusable =
  (project: Project) =>
  (spec: string): void => {
    reusables.set(project)(spec, Option.none());
  };
