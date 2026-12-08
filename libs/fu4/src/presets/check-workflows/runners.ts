import { Array as Arr, Option, Record as Rec, String as Str, pipe } from "effect";

import runners from "#/presets/upstream/runners.json" with { type: "json" };

interface Hosted {
  readonly label: string;
  readonly os: string;
  readonly image: string;
}

export type Compat = readonly string[];

/** @hime5 fu4.runners.invalid Runner images of a label that matches no machine. */
export const INVALID: Compat = [];

/** @hime5 fu4.runners.hosted GitHub-hosted runner labels from the upstream runner list. */
const HOSTED: readonly Hosted[] = runners.hosted;

/** @hime5 fu4.runners.self-os Operating system labels a self-hosted runner carries. */
const SELF_OS: readonly string[] = runners.selfHosted.os;

/** @hime5 fu4.runners.self-other Self-hosted runner labels that are not an operating system, such as self-hosted and the architectures. */
export const SELF_OTHER: readonly string[] = runners.selfHosted.other;

/** @hime5 fu4.runners.known-labels Every runner label GitHub knows, so an unknown one can be reported unless it is configured as custom. */
export const KNOWN_LABELS: readonly string[] = [
  ...pipe(
    HOSTED,
    Arr.map((hosted) => hosted.label),
  ),
  ...SELF_OTHER,
  ...SELF_OS,
];

/** @hime5 fu4.runners.hosted-compats Image each GitHub-hosted label runs on, keyed by the lowercased label. */
const hostedCompats: Readonly<Record<string, Compat>> = Rec.fromEntries(
  pipe(
    HOSTED,
    Arr.map((hosted) => [Str.toLowerCase(hosted.label), [hosted.image]] as const),
  ),
);

/** @hime5 fu4.runners.os-compats Images of each self-hosted operating system label, gathered from the hosted runners of that system. */
const osCompats: Readonly<Record<string, Compat>> = Rec.fromEntries(
  pipe(
    SELF_OS,
    Arr.map(
      (os) =>
        [
          os,
          pipe(
            HOSTED,
            Arr.filter((hosted) => hosted.os === os),
            Arr.map((hosted) => hosted.image),
            Arr.dedupe,
          ),
        ] as const,
    ),
  ),
);

export const compatOf = (label: string): Option.Option<Compat> =>
  Option.orElse(Rec.get(hostedCompats, Str.toLowerCase(label)), () =>
    Rec.get(osCompats, Str.toLowerCase(label)),
  );

export const overlaps =
  (left: Compat) =>
  (right: Compat): boolean =>
    pipe(
      left,
      Arr.some((image) => Arr.contains(right, image)),
    );
