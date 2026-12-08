import { Array as Arr, Option, pipe } from "effect";

import type { Drafts } from "#/presets/audit-workflows/audit.ts";
import type { ControlOrigin, Usage } from "#/presets/audit-workflows/coordinate-model.ts";
import { SEVERITY } from "#/presets/audit-workflows/finding-model.ts";
import type { SymbolicLocation } from "#/presets/audit-workflows/finding-model.ts";
import { at, confidence, finding, severity } from "#/presets/audit-workflows/finding.ts";
import type { WorkflowInput } from "#/presets/audit-workflows/input-model.ts";
import { annotated, hidden, primary, withKeys } from "#/presets/audit-workflows/location.ts";
import type { StepView } from "#/presets/audit-workflows/step.ts";
import { workflowLocation } from "#/presets/audit-workflows/workflow.ts";

import { cacheUsage } from "./cache-poisoning-control.ts";
import type { Scenario } from "./cache-poisoning-control.ts";

/**
 * Identity and summary of the audit that flags cache-using steps in workflows that publish runtime
 * artifacts.
 * @hime5 fu4.cache-poisoning-locations.meta
 */
export const meta = {
  ident: "cache-poisoning",
  desc: "runtime artifacts potentially vulnerable to a cache poisoning attack",
} as const;

/**
 * Points at the with key or input that turns caching on for a step, annotated, or at nothing for
 * other origins.
 */
const originLocation =
  (step: StepView, annotation: string) =>
  (origin: ControlOrigin): readonly SymbolicLocation[] => {
    if (origin.type === "input") {
      return [annotated(annotation)(withKeys("with", origin.field)(step.location))];
    }
    if (origin.type === "with-expression") {
      return [annotated(annotation)(withKeys("with")(step.location))];
    }
    return [];
  };

/** Collects the annotated locations of every explicit origin that enables caching for a step. */
const originLocations = (
  step: StepView,
  origins: readonly ControlOrigin[],
  annotation: string,
): readonly SymbolicLocation[] => pipe(origins, Arr.flatMap(originLocation(step, annotation)));

/** Tells whether caching depends on which version of the action is used. */
const usesRefOrigin = (origins: readonly ControlOrigin[]): boolean =>
  pipe(
    origins,
    Arr.some((origin) => origin.type === "uses-ref"),
  );

/** Annotates the uses key when the action version may decide whether caching happens. */
const versionNote =
  (origins: readonly ControlOrigin[]) =>
  (uses: SymbolicLocation): SymbolicLocation => {
    if (usesRefOrigin(origins)) {
      return annotated("action version may enable caching")(uses);
    }
    return uses;
  };

/**
 * Suffix that limits the default-caching note to the current action version when the version
 * matters.
 */
const qualifierOf = (origins: readonly ControlOrigin[]): string => {
  if (usesRefOrigin(origins)) {
    return " for this action version";
  }
  return "";
};

/** Names, quoted as code, the field whose default enables caching, if the origin is a default. */
const defaultField = (origin: ControlOrigin): readonly string[] => {
  if (origin.type === "default") {
    return [`\`${origin.field}\``];
  }
  return [];
};

/** Tells whether caching is turned on by something written in the step rather than by a default. */
const isExplicit = (origin: ControlOrigin): boolean =>
  origin.type === "input" || origin.type === "with-expression";

/**
 * Explains why caching is on: by default, or because the listed fields are omitted, or nothing when
 * it is explicit.
 */
const enabledNote = (origins: readonly ControlOrigin[]): Option.Option<string> => {
  const defaults = pipe(origins, Arr.flatMap(defaultField));
  if (Arr.isReadonlyArrayEmpty(defaults)) {
    return Option.liftPredicate(
      "enables caching by default",
      () => !pipe(origins, Arr.some(isExplicit)),
    );
  }
  const fields = pipe(defaults, Arr.join(" and "));
  return Option.some(`omitting ${fields} enables caching${qualifierOf(origins)}`);
};

/**
 * Locations to report for a step's cache usage, from always restoring to conditional or
 * default-enabled caching.
 */
export const locationsOf =
  (step: StepView) =>
  (usage: Usage): readonly SymbolicLocation[] => {
    const uses = withKeys("uses")(primary(step.location));
    if (usage.type === "always") {
      return [annotated("always restores from cache")(uses)];
    }
    const { origins } = usage;
    if (usage.type === "conditional") {
      return [
        versionNote(origins)(uses),
        ...originLocations(step, origins, "may enable caching here"),
      ];
    }
    const head = Option.match(enabledNote(origins), {
      onNone: () => uses,
      onSome: (text) => annotated(text)(uses),
    });
    return [head, ...originLocations(step, origins, "enables caching explicitly here")];
  };

/**
 * Points at the triggers or the publishing step that make cached artifacts dangerous in this
 * workflow.
 */
export const scenarioLocation =
  (workflow: WorkflowInput) =>
  (scenario: Scenario): SymbolicLocation => {
    if (scenario.type === "triggers") {
      return pipe(
        workflowLocation(workflow),
        withKeys("on"),
        annotated("generally used when publishing artifacts generated at runtime"),
      );
    }
    return pipe(
      scenario.publisher.location,
      withKeys("uses"),
      annotated("runtime artifacts usually published here"),
    );
  };

/**
 * Reports a high-severity, low-confidence cache-poisoning finding when a step in a publishing
 * scenario uses a cache.
 */
export const cacheAware =
  (workflow: WorkflowInput) =>
  (scenario: Scenario) =>
  (step: StepView): Drafts => {
    const origin = scenarioLocation(workflow)(scenario);
    return pipe(
      cacheUsage(step)(scenario),
      Option.map((usage) =>
        pipe(
          finding(meta),
          confidence(SEVERITY.low),
          severity(SEVERITY.high),
          at(origin),
          at(...locationsOf(step)(usage)),
          at(hidden(step.location)),
        ),
      ),
      Option.toArray,
    );
  };
