import { Array as Arr, Option, Record as Rec, String as Str, pipe } from "effect";

import runners from "#/presets/upstream/runners.json" with { type: "json" };

/** @hime5 fu4.runners.hosted-type */
interface Hosted {
  readonly label: string;
  readonly os: string;
  readonly image: string;
}

/** @hime5 fu4.runners.compat */
export type Compat = readonly string[];

/** @hime5 fu4.runners.invalid */
export const INVALID: Compat = [];

/** @hime5 fu4.runners.hosted */
const HOSTED: readonly Hosted[] = runners.hosted;

/** @hime5 fu4.runners.self-os */
const SELF_OS: readonly string[] = runners.selfHosted.os;

/** @hime5 fu4.runners.self-other */
export const SELF_OTHER: readonly string[] = runners.selfHosted.other;

/** @hime5 fu4.runners.known-labels */
export const KNOWN_LABELS: readonly string[] = [
  ...pipe(
    HOSTED,
    Arr.map((hosted) => hosted.label),
  ),
  ...SELF_OTHER,
  ...SELF_OS,
];

/** @hime5 fu4.runners.hosted-compats */
const hostedCompats: Readonly<Record<string, Compat>> = Rec.fromEntries(
  pipe(
    HOSTED,
    Arr.map((hosted) => [Str.toLowerCase(hosted.label), [hosted.image]] as const),
  ),
);

/** @hime5 fu4.runners.os-compats */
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
