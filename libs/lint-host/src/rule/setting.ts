import { Array as Arr, Match, Option, Record as Rec, pipe } from "effect";

/** @hime5 lint-host.setting.severity */
export type Severity = "off" | "warn" | "error";

/** @hime5 lint-host.setting.rule-options */
export type RuleOptions = Readonly<Record<string, unknown>>;

/** @hime5 lint-host.setting.rule-entry */
export type RuleEntry = Severity | readonly [Severity] | readonly [Severity, RuleOptions];

/** @hime5 lint-host.setting.setting */
export interface Setting {
  readonly severity: Severity;
  readonly options: RuleOptions;
}

/** @hime5 lint-host.setting.no-options */
const NO_OPTIONS: RuleOptions = {};

export const settingOf = (entry: RuleEntry): Setting =>
  Match.value(entry).pipe(
    Match.when(Match.string, (severity): Setting => ({ severity, options: NO_OPTIONS })),
    Match.orElse(([severity, options]): Setting => ({
      severity,
      options: options ?? NO_OPTIONS,
    })),
  );

const optionsOf = (entry: RuleEntry): Option.Option<RuleOptions> =>
  Match.value(entry).pipe(
    Match.when(Match.string, () => Option.none()),
    Match.orElse(([, options]) => Option.fromUndefinedOr(options)),
  );

const overridden = (earlier: RuleEntry, later: RuleEntry): RuleEntry =>
  pipe(
    optionsOf(later),
    Option.orElse(() => optionsOf(earlier)),
    Option.match({
      onNone: () => later,
      onSome: (options): RuleEntry => [settingOf(later).severity, options],
    }),
  );

export const mergedRules = (
  layers: readonly (Readonly<Record<string, RuleEntry>> | undefined)[],
): Readonly<Record<string, RuleEntry>> => {
  const merged: Record<string, RuleEntry> = {};
  for (const [name, later] of pipe(
    layers,
    Arr.flatMap((layer) => Rec.toEntries(layer ?? {})),
  )) {
    merged[name] = pipe(
      Rec.get(merged, name),
      Option.match({
        onNone: () => later,
        onSome: (earlier) => overridden(earlier, later),
      }),
    );
  }
  return merged;
};
