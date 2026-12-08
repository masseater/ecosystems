import { Array as Arr, Option, Record as Rec, String as Str, pipe } from "effect";

import { isPorted, kindOf, sameLines } from "./actionlint-expected.test.support.ts";
import { actionlint } from "./presets.ts";

/**
 * Marker that starts a comment on a line of the known-failures list.
 * @hime5 fu4.test.actionlint-harness.comment
 */
const COMMENT = " #";

/**
 * Separator between the fixture id and the rule kind on a known-failures line.
 * @hime5 fu4.test.actionlint-harness.fields
 */
const FIELDS = " ";

/**
 * Directory of the fixtures copied from actionlint's test suite.
 * @hime5 fu4.test.actionlint-harness.fixtures
 */
export const FIXTURES = "fixtures/actionlint";

/**
 * Prefix of the ported rule names in the preset.
 * @hime5 fu4.test.actionlint-harness.prefix
 */
export const PREFIX = "actionlint/";

/**
 * Rules of the actionlint port in the fu4 preset, which the expected findings are filtered to.
 * @hime5 fu4.test.actionlint-harness.ported
 */
export const PORTED = pipe(
  Rec.get(actionlint().plugins ?? {}, "actionlint"),
  Option.map((plugin) => Rec.keys(plugin.rules)),
  Option.getOrElse((): readonly string[] => []),
);

/** Fixture listed as a known failure, with the rule kind it fails on. */
interface Known {
  readonly id: string;
  readonly kind: string;
}

/** Expected and actual findings of one fixture. */
export interface Outcome {
  readonly id: string;
  readonly want: readonly string[];
  readonly have: readonly string[];
}

/** Reads a known-failures line into its entry, ignoring comments and blank lines. */
const knownOf = (line: string): readonly Known[] => {
  const [entry] = Str.split(COMMENT)(line);
  const [id, kind = ""] = Str.split(FIELDS)(Str.trim(entry));
  if (Str.isEmpty(id)) {
    return [];
  }
  return [{ id, kind }];
};

/** Splits text at newlines. */
export const lines = (text: string): readonly string[] => Str.split("\n")(text);

/** Keeps the expected findings of a fixture that belong to ported rules. */
export const expectedOf = (text: string): readonly string[] =>
  pipe(
    lines(text),
    Arr.filter((line) => Option.exists(kindOf(line), isPorted(PORTED))),
  );

/** Tells whether a fixture's findings differ from what actionlint expects. */
const differs = (outcome: Outcome): boolean => !sameLines(outcome.have)(outcome.want);

/** Formats a failing fixture with its wanted and actual findings. */
const report = (outcome: Outcome): string =>
  Arr.join([outcome.id, "  want", ...outcome.want, "  have", ...outcome.have], "\n");

/** Reports failing fixtures missing from the known-failures list. */
const unexpectedOf = (failing: readonly Outcome[], listed: readonly Known[]): readonly string[] => {
  const ids = pipe(
    listed,
    Arr.map((entry) => entry.id),
  );
  return pipe(
    failing,
    Arr.filter((outcome) => !Arr.contains(ids, outcome.id)),
    Arr.map(report),
  );
};

/**
 * Lists known failures of ported rules that were checked and now pass, so they can leave the list.
 */
const fixedOf =
  (failing: readonly Outcome[], checked: readonly Outcome[]) =>
  (listed: readonly Known[]): readonly string[] => {
    const failed = pipe(
      failing,
      Arr.map((outcome) => outcome.id),
    );
    const ids = pipe(
      checked,
      Arr.map((outcome) => outcome.id),
    );
    return pipe(
      listed,
      Arr.filter(
        (entry) =>
          Arr.contains(PORTED, entry.kind) &&
          Arr.contains(ids, entry.id) &&
          !Arr.contains(failed, entry.id),
      ),
      Arr.map((entry) => entry.id),
    );
  };

/**
 * File listing the fixtures expected to fail.
 * @hime5 fu4.test.actionlint-harness.known
 */
export const KNOWN = "fixtures/actionlint-known-failures.txt";

/**
 * Compares fixture outcomes with the known-failures list, giving the new failures and the entries
 * that now pass.
 */
export const verdictOf =
  (known: string) =>
  (
    outcomes: readonly Outcome[],
  ): { readonly unexpected: readonly string[]; readonly fixed: readonly string[] } => {
    const listed = pipe(lines(known), Arr.flatMap(knownOf));
    const failing = pipe(outcomes, Arr.filter(differs));
    return {
      unexpected: unexpectedOf(failing, listed),
      fixed: fixedOf(failing, outcomes)(listed),
    };
  };

/**
 * How the port names its config in messages, which is rewritten to actionlint's wording before
 * comparing.
 * @hime5 fu4.test.actionlint-harness.config-name
 */
const CONFIG_NAME = "the fu4 section of vite.config.ts";

/** Rewrites the port's config wording in a message to actionlint's, so messages compare equal. */
export const normalize = (message: string): string =>
  pipe(
    message,
    Str.replaceAll(`variables in ${CONFIG_NAME} are`, "variables in actionlint.yaml are"),
    Str.replaceAll(`is empty in ${CONFIG_NAME}.`, "is empty in actionlint.yaml."),
    Str.replaceAll(CONFIG_NAME, "actionlint.yaml config file"),
  );
