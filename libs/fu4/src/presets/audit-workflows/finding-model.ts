import type { Option } from "effect";

import type { Subfeature } from "#/presets/subfeature/index.ts";
import type { Point, Route } from "#/presets/yamlpath/index.ts";

/** @hime5 fu4.finding-model.persona-by-name */
export const PERSONA = { auditor: "auditor", pedantic: "pedantic", regular: "regular" } as const;

/** @hime5 fu4.finding-model.personas */
export const PERSONAS = [PERSONA.auditor, PERSONA.pedantic, PERSONA.regular] as const;

export type Persona = (typeof PERSONAS)[number];

/** @hime5 fu4.finding-model.severity-by-name */
export const SEVERITY = {
  informational: "informational",
  low: "low",
  medium: "medium",
  high: "high",
} as const;

/** @hime5 fu4.finding-model.severities */
export const SEVERITIES = [
  SEVERITY.informational,
  SEVERITY.low,
  SEVERITY.medium,
  SEVERITY.high,
] as const;

export type Severity = (typeof SEVERITIES)[number];

/** @hime5 fu4.finding-model.confidence */
export type Confidence = Exclude<Severity, "informational">;

/** @hime5 fu4.finding-model.feature-kind */
export type FeatureKind =
  | { readonly type: "normal" }
  | { readonly type: "subfeature"; readonly subfeature: Subfeature }
  | { readonly type: "key-only" };

/** @hime5 fu4.finding-model.location-kind */
export type LocationKind = "primary" | "related" | "hidden";

/** @hime5 fu4.finding-model.symbolic-location */
export interface SymbolicLocation {
  readonly annotation: string;
  readonly link: Option.Option<string>;
  readonly route: Route;
  readonly feature: FeatureKind;
  readonly kind: LocationKind;
}

/** @hime5 fu4.finding-model.comment */
export interface Comment {
  readonly raw: string;
  readonly start: Point;
  readonly offset: number;
}

/** @hime5 fu4.finding-model.concrete-feature */
export interface ConcreteFeature {
  readonly start: Point;
  readonly end: Point;
  readonly startOffset: number;
  readonly endOffset: number;
  readonly text: string;
  readonly comments: readonly Comment[];
}

/** @hime5 fu4.finding-model.location */
export interface Location {
  readonly symbolic: SymbolicLocation;
  readonly concrete: ConcreteFeature;
}

/** @hime5 fu4.finding-model.finding-draft */
export interface FindingDraft {
  readonly ident: string;
  readonly desc: string;
  readonly url: string;
  readonly severity: Severity;
  readonly confidence: Confidence;
  readonly persona: Persona;
  readonly locations: readonly SymbolicLocation[];
  readonly rawLocations: readonly Location[];
  readonly tip: Option.Option<string>;
}

/** @hime5 fu4.finding-model.finding */
export interface Finding {
  readonly ident: string;
  readonly desc: string;
  readonly url: string;
  readonly severity: Severity;
  readonly confidence: Confidence;
  readonly persona: Persona;
  readonly locations: readonly Location[];
  readonly tip: Option.Option<string>;
  readonly ignored: boolean;
}
