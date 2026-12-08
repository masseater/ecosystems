import { Match } from "effect";

import type { Setting, Severity } from "./setting.ts";

/** Severity a finding is printed with, since a rule that runs is never off. */
export const reportedSeverity = (setting: Setting): Exclude<Severity, "off"> =>
  Match.value(setting.severity).pipe(
    Match.when("warn", (): Exclude<Severity, "off"> => "warn"),
    Match.orElse((): Exclude<Severity, "off"> => "error"),
  );
