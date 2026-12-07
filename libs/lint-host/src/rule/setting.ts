import { Array as Arr, Match, Option, Record as Rec, pipe } from "effect";

/** How seriously a rule's findings count, or that it does not run. */
export type Severity = "off" | "warn" | "error";

/** Options a rule is configured with. */
export type RuleOptions = Readonly<Record<string, unknown>>;

/** A rule as written in a config: a severity, alone or with options. */
export type RuleEntry = Severity | readonly [Severity] | readonly [Severity, RuleOptions];

/** A rule's severity and options, read from its entry. */
export interface Setting {
  readonly severity: Severity;
  readonly options: RuleOptions;
}

/**
 * Options of a rule configured without any.
 * @hime5 lint-host.setting.no-options
 */
const NO_OPTIONS: RuleOptions = {};

/** Reads the severity and options of a rule entry. */
export const settingOf = (entry: RuleEntry): Setting =>
  Match.value(entry).pipe(
    Match.when(Match.string, (severity): Setting => ({ severity, options: NO_OPTIONS })),
    Match.orElse(([severity, options]): Setting => ({
      severity,
      options: options ?? NO_OPTIONS,
    })),
  );

/** Reads the options of a rule entry, if it has any. */
const optionsOf = (entry: RuleEntry): Option.Option<RuleOptions> =>
  Match.value(entry).pipe(
    Match.when(Match.string, () => Option.none()),
    Match.orElse(([, options]) => Option.fromUndefinedOr(options)),
  );

/** Applies a later rule entry over an earlier one, keeping options the later one leaves out. */
const overridden = (earlier: RuleEntry, later: RuleEntry): RuleEntry =>
  pipe(
    optionsOf(later),
    Option.orElse(() => optionsOf(earlier)),
    Option.match({
      onNone: () => later,
      onSome: (options): RuleEntry => [settingOf(later).severity, options],
    }),
  );

/** Merges rule entries from config layers, later layers winning. */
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
