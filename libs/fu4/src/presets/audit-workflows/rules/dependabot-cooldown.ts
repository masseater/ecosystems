import { Array as Arr, Option, pipe } from "effect";

import type { Audit } from "#/presets/audit-workflows/audit.ts";
import type { UpdateModel } from "#/presets/audit-workflows/dependabot-model.ts";
import {
  updateLocation,
  updateLocationWithGrip,
  updatesOf,
} from "#/presets/audit-workflows/dependabot.ts";
import type { UpdateView } from "#/presets/audit-workflows/dependabot.ts";
import type { FindingDraft, SymbolicLocation } from "#/presets/audit-workflows/finding-model.ts";
import { at, confidence, finding, severity } from "#/presets/audit-workflows/finding.ts";
import { annotated, primary, withKeys } from "#/presets/audit-workflows/location.ts";

const meta = {
  ident: "dependabot-cooldown",
  desc: "insufficient cooldown in Dependabot updates",
} as const;

const DEFAULT_DAYS = 3;

const defaultDays = (update: UpdateModel): number =>
  Option.getOrElse(
    pipe(
      update.cooldown,
      Option.flatMap((cooldown) => cooldown.defaultDays),
    ),
    () => DEFAULT_DAYS,
  );

const implicit = (minimum: number): string =>
  `insufficient implicit default-days (less than ${String(minimum)})`;

const locationOf =
  (minimum: number) =>
  (update: UpdateView, model: UpdateModel): SymbolicLocation => {
    const base = updateLocation(update);
    return Option.match(model.cooldown, {
      onNone: () => annotated(implicit(minimum))(primary(updateLocationWithGrip(update))),
      onSome: (cooldown) =>
        Option.match(cooldown.defaultDays, {
          onNone: () => annotated(implicit(minimum))(primary(withKeys("cooldown")(base))),
          onSome: () =>
            annotated(`insufficient default-days configured (less than ${String(minimum)})`)(
              primary(withKeys("cooldown", "default-days")(base)),
            ),
        }),
    });
  };

const draftOf =
  (minimum: number) =>
  (update: UpdateView): Option.Option<FindingDraft> =>
    pipe(
      Arr.get(update.input.model.updates, update.index),
      Option.filter((model) => defaultDays(model) < minimum),
      Option.map((model) =>
        pipe(
          finding(meta),
          at(locationOf(minimum)(update, model)),
          confidence("high"),
          severity("medium"),
        ),
      ),
    );

export const dependabotCooldown: Audit = {
  ...meta,
  dependabot: (dependabot, context) =>
    pipe(
      updatesOf(dependabot),
      Arr.map(draftOf(context.config.cooldownDays)),
      Arr.takeWhile(Option.isSome),
      Arr.flatMap(Option.toArray),
    ),
};
