import { Array as Arr, Record as Rec, pipe } from "effect";

import type { Fail } from "#/presets/check-workflows/workflow-rule.ts";
import { quote, sortedQuotes } from "#/presets/text/index.ts";
import type { WorkflowCall, ReusableMetadata } from "#/presets/workflow/index.ts";
import type { Text } from "#/presets/yaml/index.ts";

/** An input or secret as a reusable workflow declares it, with whether callers must give it. */
interface Declared {
  readonly name: string;
  readonly required: boolean;
}

/**
 * Inputs or secrets declared by a reusable workflow next to those its caller passes, compared as
 * one group.
 */
interface Section {
  readonly kind: "input" | "secret";
  readonly declared: Readonly<Record<string, Declared>>;
  readonly given: WorkflowCall["inputs"];
}

/**
 * Count of declared names at which the hint uses the singular wording.
 * @hime5 fu4.reusable-call.single
 */
const SINGLE = 1;

/**
 * Hint listing the inputs or secrets a reusable workflow does define, added to the error about an
 * unknown one.
 */
const note = (kind: string, names: readonly string[]): string => {
  if (Arr.isReadonlyArrayEmpty(names)) {
    return `no ${kind} is defined`;
  }
  if (names.length === SINGLE) {
    return `defined ${kind} is ${sortedQuotes(names)}`;
  }
  return `defined ${kind}s are ${sortedQuotes(names)}`;
};

/**
 * Reports required inputs or secrets the caller leaves out and the ones it passes that the reusable
 * workflow does not declare.
 */
const checkSection =
  (fail: Fail, uses: Text) =>
  (section: Section): void => {
    const spec = quote(uses.value);
    for (const [id, declared] of Rec.toEntries(section.declared)) {
      if (declared.required && !Rec.has(section.given, id)) {
        fail(
          uses,
          `${section.kind} ${quote(declared.name)} is required by ${spec} reusable workflow`,
        );
      }
    }
    const names = pipe(
      Rec.values(section.declared),
      Arr.map((declared) => declared.name),
    );
    for (const [id, value] of Rec.toEntries(section.given)) {
      if (!Rec.has(section.declared, id)) {
        fail(
          value.name,
          `${section.kind} ${quote(value.name.value)} is not defined in ${spec} reusable workflow. ${note(section.kind, names)}`,
        );
      }
    }
  };

/**
 * Checks a job calling a reusable workflow against what that workflow declares, skipping secrets
 * when they are inherited.
 */
export const checkReusableCall =
  ({ fail, uses }: { readonly fail: Fail; readonly uses: Text }) =>
  (call: WorkflowCall, metadata: ReusableMetadata): void => {
    const check = checkSection(fail, uses);
    check({ kind: "input", declared: metadata.inputs, given: call.inputs });
    if (!call.inheritSecrets) {
      check({ kind: "secret", declared: metadata.secrets, given: call.secrets });
    }
  };
