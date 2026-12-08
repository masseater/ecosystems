import { escapeXml, validateGeneratedSet } from "ableton-als";
import { Array as Arr, Effect, Option, String as Str, pipe } from "effect";

import { withMix } from "./als-mix.test.support.ts";
import type { MixSpec } from "./als-mix.test.support.ts";
import { FIRST, indexIn, timeOf } from "./als-xml.test.support.ts";

/**
 * A MIDI note to place in a generated Ableton Live set, with optional velocity, release and enabled
 * state.
 */
export interface NoteSpec {
  readonly time: number;
  readonly duration: number;
  readonly key: number;
  readonly velocity?: number;
  readonly off?: number;
  readonly enabled?: boolean;
}

/** A MIDI clip of a generated Live set: its arrangement span, loop region and notes. */
export interface ClipSpec {
  readonly start: number;
  readonly end: number;
  readonly loopStart: number;
  readonly loopEnd: number;
  readonly startRelative?: number;
  readonly loopOn: boolean;
  readonly disabled?: boolean;
  readonly notes: readonly NoteSpec[];
}

/** A MIDI track of a generated Live set with its clips and optional name and mixer settings. */
export interface TrackSpec {
  readonly name?: string;
  readonly clips: readonly ClipSpec[];
  readonly mix?: MixSpec;
}

/** A tempo change at a beat in a generated Live set. */
export interface TempoSpec {
  readonly beat: number;
  readonly bpm: number;
}

/** A time signature change at a beat in a generated Live set. */
export interface MeterSpec {
  readonly beat: number;
  readonly numerator: number;
  readonly denominator: number;
}

/** A named arrangement marker at a beat in a generated Live set. */
export interface LocatorSpec {
  readonly beat: number;
  readonly name: string;
}

/**
 * Description of a whole Live set for conversion tests: tracks plus optional tempo, meter and
 * locator lists.
 */
export interface SetSpec {
  readonly tracks: readonly TrackSpec[];
  readonly tempo?: readonly TempoSpec[];
  readonly meters?: readonly MeterSpec[];
  readonly locators?: readonly LocatorSpec[];
}

/**
 * Gzipped empty Ableton Live 11 set that fixtures are generated from.
 * @hime5 fumx.test.als-to-fumx.live-eleven-template
 */
export const LIVE_ELEVEN_TEMPLATE = "./convert-als/fixtures/als-parser/live11-template.als";

/**
 * Envelope target reference of the master tempo automation in the template.
 * @hime5 fumx.test.als-to-fumx.tempo-envelope
 */
const TEMPO_ENVELOPE = '<PointeeId Value="8" />';

/**
 * Envelope target reference of the time signature automation in the template.
 * @hime5 fumx.test.als-to-fumx.meter-envelope
 */
const METER_ENVELOPE = '<PointeeId Value="10" />';

/**
 * Matches the empty arrangement event list that clips are inserted into.
 * @hime5 fumx.test.als-to-fumx.empty-events
 */
const EMPTY_EVENTS = /<Events \/>/u;

/**
 * Matches the opening tag of each MIDI track in the template.
 * @hime5 fumx.test.als-to-fumx.midi-track
 */
const MIDI_TRACK = /<MidiTrack Id="\d+">/gu;

/**
 * Matches a track's name elements while the user has not named it, so a given name can replace
 * them.
 * @hime5 fumx.test.als-to-fumx.unnamed
 */
const UNNAMED = /<EffectiveName Value="[^"]*" \/>\s*<UserName Value="" \/>/u;

/**
 * Empty locator list of the template that generated markers replace.
 * @hime5 fumx.test.als-to-fumx.empty-locators
 */
const EMPTY_LOCATORS = "<Locators>\n\t\t\t<Locators />";

/**
 * Velocity a fixture note gets when the spec gives none.
 * @hime5 fumx.test.als-to-fumx.default-velocity
 */
const DEFAULT_VELOCITY = 100;

/**
 * Zero used for an absent release velocity or clip start offset.
 * @hime5 fumx.test.als-to-fumx.no-offset
 */
const NO_OFFSET = 0;

/**
 * Lowest id Live gives a note, which also offsets meter enum values.
 * @hime5 fumx.test.als-to-fumx.first-id
 */
const FIRST_ID = 1;

/**
 * Count of numerator values Live's meter enum holds per power-of-two denominator.
 * @hime5 fumx.test.als-to-fumx.meter-ids-per-denominator
 */
const METER_IDS_PER_DENOMINATOR = 99;

/** Renders a note as Live's MidiNoteEvent element. */
const noteXml = (note: NoteSpec, id: number): string =>
  `<MidiNoteEvent Time="${String(note.time)}" Duration="${String(note.duration)}" Velocity="${String(note.velocity ?? DEFAULT_VELOCITY)}" VelocityDeviation="0" OffVelocity="${String(note.off ?? NO_OFFSET)}" Probability="1" IsEnabled="${String(note.enabled ?? true)}" NoteId="${String(id)}" />`;

/** Renders the KeyTrack element holding a clip's notes of one MIDI key. */
const keyTrackXml =
  (notes: readonly NoteSpec[]) =>
  (key: number, index: number): string => {
    const events = pipe(
      notes,
      Arr.map((note, position) => ({ note, id: position + FIRST_ID })),
      Arr.filter(({ note }) => note.key === key),
      Arr.map(({ note, id }) => noteXml(note, id)),
      Arr.join(""),
    );
    return `<KeyTrack Id="${String(index)}"><Notes>${events}</Notes><MidiKey Value="${String(key)}" /></KeyTrack>`;
  };

/** Renders one KeyTrack per distinct key among a clip's notes. */
const keyTracksXml = (notes: readonly NoteSpec[]): string =>
  pipe(
    notes,
    Arr.map((note) => note.key),
    Arr.dedupe,
    Arr.map(keyTrackXml(notes)),
    Arr.join(""),
  );

/** Renders a full Live MidiClip element with its loop settings and notes. */
const clipXml = (clip: ClipSpec, id: number): string =>
  Arr.join(
    [
      `<MidiClip Id="${String(id)}" Time="${String(clip.start)}">`,
      '<LomId Value="0" /><LomIdView Value="0" />',
      `<CurrentStart Value="${String(clip.start)}" /><CurrentEnd Value="${String(clip.end)}" />`,
      `<Loop><LoopStart Value="${String(clip.loopStart)}" /><LoopEnd Value="${String(clip.loopEnd)}" />`,
      `<StartRelative Value="${String(clip.startRelative ?? NO_OFFSET)}" /><LoopOn Value="${String(clip.loopOn)}" />`,
      `<OutMarker Value="${String(clip.loopEnd)}" /><HiddenLoopStart Value="${String(clip.loopStart)}" />`,
      `<HiddenLoopEnd Value="${String(clip.loopEnd)}" /></Loop>`,
      '<Name Value="" /><Annotation Value="" /><Color Value="1" /><LaunchMode Value="0" />',
      '<LaunchQuantisation Value="0" /><TimeSignature><TimeSignatures><RemoteableTimeSignature Id="0">',
      '<Numerator Value="4" /><Denominator Value="4" /><Time Value="0" /></RemoteableTimeSignature>',
      "</TimeSignatures></TimeSignature><Envelopes><Envelopes /></Envelopes>",
      '<ScrollerTimePreserver><LeftTime Value="0" /><RightTime Value="8" /></ScrollerTimePreserver>',
      '<TimeSelection><AnchorTime Value="0" /><OtherTime Value="0" /></TimeSelection>',
      '<Legato Value="false" /><Ram Value="false" /><GrooveSettings><GrooveId Value="-1" /></GrooveSettings>',
      `<Disabled Value="${String(clip.disabled ?? false)}" /><VelocityAmount Value="0" />`,
      '<FollowAction><FollowTime Value="4" /><IsLinked Value="true" /><LoopIterations Value="1" />',
      '<FollowActionA Value="4" /><FollowActionB Value="0" /><FollowChanceA Value="100" />',
      '<FollowChanceB Value="0" /><JumpIndexA Value="1" /><JumpIndexB Value="1" />',
      '<FollowActionEnabled Value="false" /></FollowAction>',
      '<Grid><FixedNumerator Value="1" /><FixedDenominator Value="16" /><GridIntervalPixel Value="20" />',
      '<Ntoles Value="2" /><SnapToGrid Value="true" /><Fixed Value="false" /></Grid>',
      '<FreezeStart Value="0" /><FreezeEnd Value="0" /><IsWarped Value="true" /><TakeId Value="1" />',
      `<Notes><KeyTracks>${keyTracksXml(clip.notes)}</KeyTracks>`,
      "<PerNoteEventStore><EventLists /></PerNoteEventStore>",
      `<NoteIdGenerator><NextId Value="${String(clip.notes.length + FIRST_ID)}" /></NoteIdGenerator></Notes>`,
      '<BankSelectCoarse Value="-1" /><BankSelectFine Value="-1" /><ProgramChange Value="-1" />',
      '<NoteEditorFoldInZoom Value="-1" /><NoteEditorFoldInScroll Value="0" />',
      '<NoteEditorFoldOutZoom Value="575" /><NoteEditorFoldOutScroll Value="0" />',
      '<NoteEditorFoldScaleZoom Value="-1" /><NoteEditorFoldScaleScroll Value="0" />',
      '<ScaleInformation><RootNote Value="0" /><Name Value="Major" /></ScaleInformation>',
      '<IsInKey Value="false" /><NoteSpellingPreference Value="0" /><PreferFlatRootNote Value="false" />',
      '<ExpressionGrid><FixedNumerator Value="1" /><FixedDenominator Value="16" />',
      '<GridIntervalPixel Value="20" /><Ntoles Value="2" /><SnapToGrid Value="false" />',
      '<Fixed Value="false" /></ExpressionGrid></MidiClip>',
    ],
    "",
  );

/** Gives a track its user name when the spec names it. */
const withName = (rest: string, name: Option.Option<string>): string =>
  Option.match(name, {
    onNone: () => rest,
    onSome: (given) =>
      pipe(
        rest,
        Str.replace(
          UNNAMED,
          `<EffectiveName Value="${escapeXml(given)}" /><UserName Value="${escapeXml(given)}" />`,
        ),
      ),
  });

/** Fills the MIDI track at an index of the template with the spec's name, mix and clips. */
const withTrack = (xml: string, track: TrackSpec, index: number): string => {
  const opening = pipe(
    Arr.fromIterable(Str.matchAll(MIDI_TRACK)(xml)),
    Arr.get(index),
    Option.flatMap((match) => Option.fromUndefinedOr(match.index)),
    Option.getOrThrowWith(() => new Error(`The template has no MIDI track ${String(index)}`)),
  );
  const rest = pipe(xml, Str.slice(opening));
  const renamed = withName(rest, Option.fromUndefinedOr(track.name));
  const named = withMix({ xml: renamed, mix: Option.fromUndefinedOr(track.mix) });
  const timeable = indexIn({ text: named, search: "<ClipTimeable>", from: FIRST });
  const clips = pipe(track.clips, Arr.map(clipXml), Arr.join(""));
  const filled = pipe(
    named,
    Str.slice(timeable),
    Str.replace(EMPTY_EVENTS, `<Events>${clips}</Events>`),
  );
  return `${pipe(xml, Str.slice(FIRST, opening))}${pipe(named, Str.slice(FIRST, timeable))}${filled}`;
};

/** Replaces the events of an automation envelope found by its target. */
const withEnvelope = (xml: string, target: string, events: readonly string[]): string => {
  const found = indexIn({ text: xml, search: target, from: FIRST });
  const start = indexIn({ text: xml, search: "<Events>", from: found });
  const end = indexIn({ text: xml, search: "</Events>", from: start });
  return `${pipe(xml, Str.slice(FIRST, start))}<Events>${Arr.join(events, "")}${pipe(xml, Str.slice(end))}`;
};

/** Converts a time signature into the enum value Live stores for it. */
const meterId = (numerator: number, denominator: number): number =>
  METER_IDS_PER_DENOMINATOR * Math.log2(denominator) + numerator - FIRST_ID;

/** Renders a tempo change as a float automation event. */
const tempoEvent = (tempo: TempoSpec, id: number): string =>
  `<FloatEvent Id="${String(id)}" Time="${String(timeOf({ beat: tempo.beat, id }))}" Value="${String(tempo.bpm)}" />`;

/** Renders a time signature change as an enum automation event. */
const meterEvent = (meter: MeterSpec, id: number): string =>
  `<EnumEvent Id="${String(id)}" Time="${String(timeOf({ beat: meter.beat, id }))}" Value="${String(meterId(meter.numerator, meter.denominator))}" />`;

/** Renders an arrangement marker as Live's Locator element. */
const locatorXml = (locator: LocatorSpec, id: number): string =>
  `<Locator Id="${String(id)}"><LomId Value="0" /><Time Value="${String(locator.beat)}" /><Name Value="${escapeXml(locator.name)}" /><Annotation Value="" /><IsSongStart Value="false" /></Locator>`;

/**
 * Builds a step that writes a list of items into one automation envelope when the spec gives them.
 */
const withEvents =
  <Item>(target: string, eventOf: (item: Item, id: number) => string) =>
  (xml: string, items: Option.Option<readonly Item[]>): string =>
    Option.match(items, {
      onNone: () => xml,
      onSome: (given) => withEnvelope(xml, target, pipe(given, Arr.map(eventOf))),
    });

/** Writes the spec's markers into the template's locator list when given. */
const withLocators = (xml: string, locators: Option.Option<readonly LocatorSpec[]>): string =>
  Option.match(locators, {
    onNone: () => xml,
    onSome: (given) => {
      const events = pipe(given, Arr.map(locatorXml), Arr.join(""));
      return pipe(
        xml,
        Str.replace(EMPTY_LOCATORS, `<Locators>\n\t\t\t<Locators>${events}</Locators>`),
      );
    },
  });

/** Writes the spec's tempo changes into the tempo envelope. */
const withTempo = withEvents(TEMPO_ENVELOPE, tempoEvent);

/** Writes the spec's time signature changes into the meter envelope. */
const withMeters = withEvents(METER_ENVELOPE, meterEvent);

/** Builds the set XML from the template text by applying every part of the spec. */
const xmlOf = (template: string, spec: SetSpec): string => {
  let xml = template;
  for (const [index, track] of Arr.zip(Arr.range(FIRST, spec.tracks.length), spec.tracks)) {
    xml = withTrack(xml, track, index);
  }
  const tempo = withTempo(xml, Option.fromUndefinedOr(spec.tempo));
  const meters = withMeters(tempo, Option.fromUndefinedOr(spec.meters));
  return withLocators(meters, Option.fromUndefinedOr(spec.locators));
};

/** Decompresses gzip bytes into text. */
const textOfGzip = (bytes: Uint8Array): Effect.Effect<string> =>
  Effect.promise(() =>
    new Response(
      new Blob([Uint8Array.from(bytes)]).stream().pipeThrough(new DecompressionStream("gzip")),
    ).text(),
  );

/** Compresses text into gzip bytes as Live stores sets. */
const gzipOf = (text: string): Effect.Effect<Uint8Array> =>
  pipe(
    Effect.promise(() =>
      new Response(
        new Blob([text]).stream().pipeThrough(new CompressionStream("gzip")),
      ).arrayBuffer(),
    ),
    Effect.map((buffer) => new Uint8Array(buffer)),
  );

/** Generates a gzipped Live 11 set from a spec, dying when the result fails Live set validation. */
export const liveElevenSet = Effect.fn("liveElevenSet")(function* liveElevenSet(
  gzippedTemplate: Uint8Array,
  spec: SetSpec,
) {
  const template = yield* textOfGzip(gzippedTemplate);
  const xml = xmlOf(template, spec);
  const problems = validateGeneratedSet(xml);
  if (Arr.isReadonlyArrayNonEmpty(problems)) {
    const details = pipe(
      problems,
      Arr.map((problem) => problem.detail),
      Arr.join("\n"),
    );
    return yield* Effect.die(new Error(details));
  }
  return yield* gzipOf(xml);
});
