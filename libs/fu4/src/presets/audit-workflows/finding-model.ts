import type { Option } from "effect";

import type { Subfeature } from "#/presets/subfeature/index.ts";
import type { Point, Route } from "#/presets/yamlpath/index.ts";

/** @hime5 fu4.finding-model.persona-by-name Audiences a finding can be meant for keyed by themselves, so a rule names the audience of a finding rather than spelling it. */
export const PERSONA = { auditor: "auditor", pedantic: "pedantic", regular: "regular" } as const;

/** @hime5 fu4.finding-model.personas Audiences a finding can be meant for, from the strict auditor down to everyday users, so noisier findings can be hidden by default. Ordered from the most to the least findings. */
export const PERSONAS = [PERSONA.auditor, PERSONA.pedantic, PERSONA.regular] as const;

export type Persona = (typeof PERSONAS)[number];

/** @hime5 fu4.finding-model.severity-by-name Steps of the harm scale keyed by themselves, so a rule rates a finding by naming a step rather than spelling it. */
export const SEVERITY = {
  informational: "informational",
  low: "low",
  medium: "medium",
  high: "high",
} as const;

/** @hime5 fu4.finding-model.severities Ordered scale of how much harm a finding can cause, from merely informational up to high, used to rank and filter findings. */
export const SEVERITIES = [
  SEVERITY.informational,
  SEVERITY.low,
  SEVERITY.medium,
  SEVERITY.high,
] as const;

export type Severity = (typeof SEVERITIES)[number];

export type Confidence = Exclude<Severity, "informational">;

export type FeatureKind =
  | { readonly type: "normal" }
  | { readonly type: "subfeature"; readonly subfeature: Subfeature }
  | { readonly type: "key-only" };

export type LocationKind = "primary" | "related" | "hidden";

export interface SymbolicLocation {
  readonly annotation: string;
  readonly link: Option.Option<string>;
  readonly route: Route;
  readonly feature: FeatureKind;
  readonly kind: LocationKind;
}

export interface Comment {
  readonly raw: string;
  readonly start: Point;
  readonly offset: number;
}

export interface ConcreteFeature {
  readonly start: Point;
  readonly end: Point;
  readonly startOffset: number;
  readonly endOffset: number;
  readonly text: string;
  readonly comments: readonly Comment[];
}

export interface Location {
  readonly symbolic: SymbolicLocation;
  readonly concrete: ConcreteFeature;
}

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
