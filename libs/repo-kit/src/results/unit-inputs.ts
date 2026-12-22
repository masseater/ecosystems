import { Array as Arr, Record as Rec, Schema, pipe } from "effect";

import { uniqueByKey } from "#/syntax.ts";

/** @hime5 repo-kit.unit-inputs.probe-kind */
export const PROBE_KIND = {
  exists: "exists",
  realPath: "realPath",
  isDirectory: "isDirectory",
  listing: "listing",
  walk: "walk",
  size: "size",
  link: "link",
  generated: "generated",
  entries: "entries",
  sources: "sources",
} as const;

export const PROBE_KINDS = Rec.values(PROBE_KIND);

export type ProbeKind = (typeof PROBE_KINDS)[number];

/** @hime5 repo-kit.unit-inputs.probe */
export interface Probe {
  readonly kind: ProbeKind;
  readonly path: string;
  readonly answer: string;
}

/** @hime5 repo-kit.unit-inputs.unit-inputs */
export interface UnitInputs {
  readonly files: readonly string[];
  readonly probes: readonly Probe[];
  readonly fileSet: boolean;
}

/** @hime5 repo-kit.unit-inputs.no-inputs */
export const NO_INPUTS: UnitInputs = { files: [], probes: [], fileSet: false };

/** @hime5 repo-kit.unit-inputs.key-separator */
const KEY_SEPARATOR = "\n";

/** @hime5 repo-kit.unit-inputs.probe-schema */
export const ProbeSchema = Schema.Struct({
  kind: Schema.Literals(PROBE_KINDS),
  path: Schema.String,
  answer: Schema.String,
});

/** @hime5 repo-kit.unit-inputs.unit-inputs-json */
export const UnitInputsJson = Schema.fromJsonString(
  Schema.Struct({
    files: Schema.Array(Schema.String),
    probes: Schema.Array(ProbeSchema),
    fileSet: Schema.Boolean,
  }),
);

export const encodeInputs = Schema.encodeEffect(UnitInputsJson);

export const decodeInputs = Schema.decodeUnknownOption(UnitInputsJson);

export const probeKeyOf = (probe: Pick<Probe, "kind" | "path">): string =>
  `${probe.kind}${KEY_SEPARATOR}${probe.path}`;

export const mergeInputs = (inputs: readonly UnitInputs[]): UnitInputs => ({
  files: [
    ...new Set(
      pipe(
        inputs,
        Arr.flatMap((input) => input.files),
      ),
    ),
  ],
  probes: uniqueByKey<Probe>(probeKeyOf)(
    pipe(
      inputs,
      Arr.flatMap((input) => input.probes),
    ),
  ),
  fileSet: pipe(
    inputs,
    Arr.some((input) => input.fileSet),
  ),
});
