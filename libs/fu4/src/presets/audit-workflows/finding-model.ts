import type { Option } from "effect";

import type { Subfeature } from "#/presets/subfeature/index.ts";
import type { Point, Route } from "#/presets/yamlpath/index.ts";

/**
 * Audiences a finding can be meant for keyed by themselves, so a rule names the audience of a
 * finding rather than spelling it.
 * @hime5 fu4.finding-model.persona-by-name
 */
export const PERSONA = { auditor: "auditor", pedantic: "pedantic", regular: "regular" } as const;

/**
 * Audiences a finding can be meant for, from the strict auditor down to everyday users, so noisier
 * findings can be hidden by default. Ordered from the most to the least findings.
 * @hime5 fu4.finding-model.personas
 */
export const PERSONAS = [PERSONA.auditor, PERSONA.pedantic, PERSONA.regular] as const;

/** Audience one finding is meant for. */
export type Persona = (typeof PERSONAS)[number];

/**
 * Steps of the harm scale keyed by themselves, so a rule rates a finding by naming a step rather than spelling it.
 * @hime5 fu4.finding-model.severity-by-name
 */
export const SEVERITY = {
  informational: "informational",
  low: "low",
  medium: "medium",
  high: "high",
} as const;

/**
 * Ordered scale of how much harm a finding can cause, from merely informational up to high, used to
 * rank and filter findings.
 * @hime5 fu4.finding-model.severities
 */
export const SEVERITIES = [
  SEVERITY.informational,
  SEVERITY.low,
  SEVERITY.medium,
  SEVERITY.high,
] as const;

/** One step of the harm scale a finding is rated on. */
export type Severity = (typeof SEVERITIES)[number];

/**
 * How sure an audit is that a finding is real, on the same scale as harm but without the
 * informational step.
 */
export type Confidence = Exclude<Severity, "informational">;

/**
 * Which part of the YAML a location points at: the whole node, a substring inside it, or only its
 * key.
 */
export type FeatureKind =
  | { readonly type: "normal" }
  | { readonly type: "subfeature"; readonly subfeature: Subfeature }
  | { readonly type: "key-only" };

/**
 * Role a location plays in a finding: where the problem is, context around it, or a place kept only
 * for ignore comments.
 */
export type LocationKind = "primary" | "related" | "hidden";

/**
 * Place in a document described by its YAML route and annotation, before it is resolved to concrete
 * offsets.
 */
export interface SymbolicLocation {
  readonly annotation: string;
  readonly link: Option.Option<string>;
  readonly route: Route;
  readonly feature: FeatureKind;
  readonly kind: LocationKind;
}

/** YAML comment found near a location, kept so inline ignore markers can be read. */
export interface Comment {
  readonly raw: string;
  readonly start: Point;
  readonly offset: number;
}

/**
 * Text span a location resolves to in the file, with its line and column positions, offsets and
 * nearby comments.
 */
export interface ConcreteFeature {
  readonly start: Point;
  readonly end: Point;
  readonly startOffset: number;
  readonly endOffset: number;
  readonly text: string;
  readonly comments: readonly Comment[];
}

/**
 * Place in a document as both its route and the text span it resolves to, so a report can show it.
 */
export interface Location {
  readonly symbolic: SymbolicLocation;
  readonly concrete: ConcreteFeature;
}

/** Finding as an audit produces it, with symbolic places not yet resolved against the document. */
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

/** Reported problem with resolved places and whether an ignore comment or config suppressed it. */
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
