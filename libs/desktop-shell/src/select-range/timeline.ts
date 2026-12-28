import { TrackArea } from "@r_masseater/dorvelin/behaviors";
import { clock } from "@r_masseater/quinvaro";
import { Array as Arr, Number as Num, Option, pipe } from "effect";
import { Mount } from "effect/ui";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { Position } from "#/player.ts";
import { HEAD, MARK_LANE, PLAY_LANE, WHOLE_LANE } from "#/select-range/lanes.ts";
import type { Lane } from "#/select-range/lanes.ts";
import type { Range, Span, Tone } from "#/select-range/range.ts";

/** @hime5 desktop-shell.timeline.whole-percent */
const WHOLE = 100;

/** @hime5 desktop-shell.timeline.none */
const NONE = 0;

/** @hime5 desktop-shell.timeline.full */
const FULL = 1;

/** @hime5 desktop-shell.timeline.short-song-seconds */
const SHORT_SONG = 600;

/** @hime5 desktop-shell.timeline.short-step */
const SHORT_STEP = 30;

/** @hime5 desktop-shell.timeline.double */
const DOUBLE = 2;

/** @hime5 desktop-shell.timeline.tone-lane */
const TONE_LANE: Readonly<Record<Tone, Lane>> = {
  plain: MARK_LANE,
  warn: MARK_LANE,
  faint: MARK_LANE,
  guess: PLAY_LANE,
  "guess-warn": PLAY_LANE,
};

/**
 * @hime5 desktop-shell.timeline.pull
 * @internal
 */
export type Pull = Readonly<{ x: number; phase: "start" | "move" | "end" | "cancel" }>;

const percent = (seconds: number, duration: number): number => {
  if (duration <= NONE) {
    return NONE;
  }
  return Num.clamp(seconds / duration, { minimum: NONE, maximum: FULL }) * WHOLE;
};

const rect = <Msg>(
  html: Html.H<Msg>,
  {
    key,
    from,
    to,
    duration,
    lane,
    look,
  }: Readonly<{
    key: string;
    from: number;
    to: number;
    duration: number;
    lane: Lane;
    look: string;
  }>,
): View.Content<Msg> =>
  html.rect.key(key).attrs({
    x: `${percent(from, duration)}%`,
    width: `${Math.max(percent(to, duration) - percent(from, duration), NONE)}%`,
    y: lane.y,
    height: lane.height,
    "data-look": look,
  });

const stepFor = (duration: number): number =>
  SHORT_STEP * DOUBLE ** Math.max(Math.ceil(Math.log2(duration / SHORT_SONG)), NONE);

const ruler = <Msg>(html: Html.H<Msg>, duration: number): View.Input<Msg> => {
  if (duration <= NONE) {
    return false;
  }
  const step = stepFor(duration);
  const count = Math.floor(duration / step);
  const labels = pipe(
    Arr.range(NONE, count),
    Arr.map((index) => index * step),
    Arr.map((seconds) =>
      html.svgText
        .key(String(seconds))
        .attrs({ x: `${(seconds / duration) * WHOLE}%`, y: "75%" })
        .children(clock(seconds)),
    ),
  );
  return html.svg.class("dsh-ruler").attrs({ "aria-hidden": "true" }).children(labels);
};

const track = <Msg>(
  html: Html.H<Msg>,
  {
    position,
    spans,
    range,
  }: Readonly<{ position: Position; spans: readonly Span[]; range: Option.Option<Range> }>,
): View.Content<Msg> => {
  const { duration, current } = position;
  const saved = pipe(
    spans,
    Arr.map((span) =>
      rect(html, { ...span, duration, lane: TONE_LANE[span.tone], look: span.tone }),
    ),
  );
  const selected = Option.match(range, {
    onNone: () => false as const,
    onSome: ({ from, to }) =>
      rect(html, {
        key: "range",
        from,
        to: Math.max(to, from + HEAD),
        duration,
        lane: WHOLE_LANE,
        look: "range",
      }),
  });
  return html.svg.attrs({ "aria-hidden": "true" }).children(
    rect(html, {
      key: "track",
      from: NONE,
      to: duration,
      duration,
      lane: PLAY_LANE,
      look: "track",
    }),
    ...saved,
    selected,
    rect(html, {
      key: "head",
      from: current,
      to: current + HEAD,
      duration,
      lane: WHOLE_LANE,
      look: "head",
    }),
  );
};

/**
 * The timeline of the opened media: the saved spans, the selected range and
 * the play head, with a pointer and arrow keys that tell where it was pulled.
 *
 * @internal
 */
export const Timeline = <Msg>(
  html: Html.H<Msg>,
  {
    position,
    spans,
    range,
    pulled,
  }: Readonly<{
    position: Position;
    spans: readonly Span[];
    range: Option.Option<Range>;
    pulled: (pull: Pull) => Msg;
  }>,
): View.Content<Msg> => {
  const { duration, current } = position;
  const area = pipe(
    TrackArea({ x: percent(current, duration) / WHOLE, y: NONE, disabled: duration <= NONE }),
    Mount.map(({ x, phase }) => pulled({ x, phase })),
  );
  const slider = {
    role: "slider",
    tabindex: "0",
    "aria-label": "再生位置",
    "aria-valuemin": "0",
    "aria-valuemax": String(Math.round(duration)),
    "aria-valuenow": String(Math.round(current)),
    "aria-valuetext": clock(current),
  } as const;
  return html.div
    .class("dsh-timeline")
    .children(
      html.div
        .class("dsh-track")
        .attrs(slider)
        .onMount(area)
        .children(track(html, { position, spans, range })),
      ruler(html, duration),
    );
};
