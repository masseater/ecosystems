import { Array as Arr, Option, Record as Rec, String as Str, pipe } from "effect";

import runners from "#/presets/upstream/runners.json" with { type: "json" };

/** A GitHub-hosted runner label with the operating system and image it runs on. */
interface Hosted {
  readonly label: string;
  readonly os: string;
  readonly image: string;
}

/**
 * Runner images a label can run on, used to tell whether labels of one job can match the same
 * machine.
 */
export type Compat = readonly string[];

/**
 * Runner images of a label that matches no machine.
 * @hime5 fu4.runners.invalid
 */
export const INVALID: Compat = [];

/**
 * GitHub-hosted runner labels from the upstream runner list.
 * @hime5 fu4.runners.hosted
 */
const HOSTED: readonly Hosted[] = runners.hosted;

/**
 * Operating system labels a self-hosted runner carries.
 * @hime5 fu4.runners.self-os
 */
const SELF_OS: readonly string[] = runners.selfHosted.os;

/**
 * Self-hosted runner labels that are not an operating system, such as self-hosted and the
 * architectures.
 * @hime5 fu4.runners.self-other
 */
export const SELF_OTHER: readonly string[] = runners.selfHosted.other;

/**
 * Every runner label GitHub knows, so an unknown one can be reported unless it is configured as
 * custom.
 * @hime5 fu4.runners.known-labels
 */
export const KNOWN_LABELS: readonly string[] = [
  ...pipe(
    HOSTED,
    Arr.map((hosted) => hosted.label),
  ),
  ...SELF_OTHER,
  ...SELF_OS,
];

/**
 * Image each GitHub-hosted label runs on, keyed by the lowercased label.
 * @hime5 fu4.runners.hosted-compats
 */
const hostedCompats: Readonly<Record<string, Compat>> = Rec.fromEntries(
  pipe(
    HOSTED,
    Arr.map((hosted) => [Str.toLowerCase(hosted.label), [hosted.image]] as const),
  ),
);

/**
 * Images of each self-hosted operating system label, gathered from the hosted runners of that
 * system.
 * @hime5 fu4.runners.os-compats
 */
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

/** Images a runner label can run on, if the label is a hosted or operating system label. */
export const compatOf = (label: string): Option.Option<Compat> =>
  Option.orElse(Rec.get(hostedCompats, Str.toLowerCase(label)), () =>
    Rec.get(osCompats, Str.toLowerCase(label)),
  );

/**
 * Tells whether two labels can run on a common image, so a job asking for both can be satisfied.
 */
export const overlaps =
  (left: Compat) =>
  (right: Compat): boolean =>
    pipe(
      left,
      Arr.some((image) => Arr.contains(right, image)),
    );
