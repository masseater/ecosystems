import { Array as Arr, Option, Record as Rec, String as Str, pipe } from "effect";

import { isPorted, kindOf, sameLines } from "./actionlint-expected.test.support.ts";
import { actionlint } from "./presets.ts";

/** @hime5 fu4.test.actionlint-harness.comment Marker that starts a comment on a line of the known-failures list. */
const COMMENT = " #";

/** @hime5 fu4.test.actionlint-harness.fields Separator between the fixture id and the rule kind on a known-failures line. */
const FIELDS = " ";

/** @hime5 fu4.test.actionlint-harness.fixtures Directory of the fixtures copied from actionlint's test suite. */
export const FIXTURES = "fixtures/actionlint";

/** @hime5 fu4.test.actionlint-harness.prefix Prefix of the ported rule names in the preset. */
export const PREFIX = "actionlint/";

/** @hime5 fu4.test.actionlint-harness.ported Rules of the actionlint port in the fu4 preset, which the expected findings are filtered to. */
export const PORTED = pipe(
  Rec.get(actionlint().plugins ?? {}, "actionlint"),
  Option.map((plugin) => Rec.keys(plugin.rules)),
  Option.getOrElse((): readonly string[] => []),
);

interface Known {
  readonly id: string;
  readonly kind: string;
}

export interface Outcome {
  readonly id: string;
  readonly want: readonly string[];
  readonly have: readonly string[];
}

const knownOf = (line: string): readonly Known[] => {
  const [entry] = Str.split(COMMENT)(line);
  const [id, kind = ""] = Str.split(FIELDS)(Str.trim(entry));
  if (Str.isEmpty(id)) {
    return [];
  }
  return [{ id, kind }];
};

export const lines = (text: string): readonly string[] => Str.split("\n")(text);

export const expectedOf = (text: string): readonly string[] =>
  pipe(
    lines(text),
    Arr.filter((line) => Option.exists(kindOf(line), isPorted(PORTED))),
  );

const differs = (outcome: Outcome): boolean => !sameLines(outcome.have)(outcome.want);

const report = (outcome: Outcome): string =>
  Arr.join([outcome.id, "  want", ...outcome.want, "  have", ...outcome.have], "\n");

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

/** @hime5 fu4.test.actionlint-harness.known File listing the fixtures expected to fail. */
export const KNOWN = "fixtures/actionlint-known-failures.txt";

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

/** @hime5 fu4.test.actionlint-harness.config-name How the port names its config in messages, which is rewritten to actionlint's wording before comparing. */
const CONFIG_NAME = "the fu4 section of vite.config.ts";

export const normalize = (message: string): string =>
  pipe(
    message,
    Str.replaceAll(`variables in ${CONFIG_NAME} are`, "variables in actionlint.yaml are"),
    Str.replaceAll(`is empty in ${CONFIG_NAME}.`, "is empty in actionlint.yaml."),
    Str.replaceAll(CONFIG_NAME, "actionlint.yaml config file"),
  );
