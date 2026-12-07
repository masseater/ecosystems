import type { Option } from "effect";

import type { Subfeature } from "#/presets/subfeature/index.ts";
import type { Point, Route } from "#/presets/yamlpath/index.ts";

/**
 * Audience a finding is meant for, from the strict auditor down to everyday users, so noisier
 * findings can be hidden by default.
 */
export type Persona = "auditor" | "pedantic" | "regular";

/**
 * Ordered scale of how much harm a finding can cause, from merely informational up to high, used to
 * rank and filter findings.
 * @hime5 fu4.finding-model.severities
 */
export const SEVERITIES = ["informational", "low", "medium", "high"] as const;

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
