import { Array as Arr, Option, pipe } from "effect";

import type { Audit, Drafts } from "#/presets/audit-workflows/audit.ts";
import { extractAllFenced, parseBare } from "#/presets/audit-workflows/expressions.ts";
import {
  at,
  atPath,
  confidence,
  finding,
  persona,
  severity,
  SEVERITY,
} from "#/presets/audit-workflows/finding.ts";
import { annotated, hidden, primary, withSubfeature } from "#/presets/audit-workflows/location.ts";
import type { StepView } from "#/presets/audit-workflows/step.ts";
import { dataflowContexts } from "#/presets/expression-tree/index.ts";
import { subfeatureOf } from "#/presets/subfeature/index.ts";
import type { Subfeature } from "#/presets/subfeature/index.ts";

import { scriptsOf } from "./template-injection-sinks.ts";
import { classify } from "./template-injection-verdict.ts";
import type { Verdict } from "./template-injection-verdict.ts";

/** @hime5 fu4.template-injection.meta Identifier and summary of the audit for expressions expanded into code. */
const meta = {
  ident: "template-injection",
  desc: "code injection via template expansion",
} as const;

const injectable = (text: string, view: StepView): readonly (readonly [Subfeature, Verdict])[] =>
  Arr.flatMap(extractAllFenced(text), (fenced) =>
    Arr.flatMap(Option.toArray(parseBare(fenced.expr.raw)), (parsed) => {
      const bad = Arr.flatMap(dataflowContexts(parsed), ({ context, spanned }) =>
        classify(view)(context).pipe(
          Option.toArray,
          Arr.map(
            (verdict) =>
              [
                subfeatureOf(fenced.start + spanned.origin.start)(spanned.origin.raw),
                verdict,
              ] as const,
          ),
        ),
      );
      if (Arr.isReadonlyArrayEmpty(bad)) {
        return [
          [
            subfeatureOf(fenced.start)(parsed.origin.raw),
            ["low", SEVERITY.high, "pedantic"] as Verdict,
          ] as const,
        ];
      }
      return bad;
    }),
  );

const step = (view: StepView): Drafts =>
  Arr.flatMap(scriptsOf(view), (script) =>
    Arr.map(injectable(script.text, view), ([subfeature, [level, certainty, who]]) =>
      pipe(
        finding(meta),
        severity(level),
        confidence(certainty),
        persona(who),
        at(hidden(view.location)),
        atPath(
          script.location,
          primary,
          withSubfeature(subfeature),
          annotated("may expand into attacker-controllable code"),
        ),
        at(...script.related),
      ),
    ),
  );

/** @hime5 fu4.template-injection.audit Audit that flags `${{ }}` expressions expanded into run scripts or script inputs, where untrusted text becomes code. */
export const templateInjection: Audit = { ...meta, step, compositeStep: step };
