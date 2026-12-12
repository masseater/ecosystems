import { NodeFileSystem, NodePath } from "@effect/platform-node-shared";
import { expect, layer } from "@effect/vitest";
import { escapeXml, validateGeneratedSet } from "ableton-als";
import {
  Array as Arr,
  Effect,
  Exit,
  FileSystem,
  Layer,
  Option,
  Path,
  String as Str,
  pipe,
} from "effect";

import { convertLiveSetFile } from "./als-to-fumx.ts";

/** @hime5 fumx.test.als-xml.song-start */
const SONG_START = -63_072_000;

/** @hime5 fumx.test.als-xml.first */
const FIRST = 0;

/** @hime5 fumx.test.als-xml.search */
type Search = Readonly<{ text: string; search: string; from: number }>;

const indexIn = ({ text, search, from }: Search): number =>
  pipe(
    text,
    Str.slice(from),
    Str.indexOf(search),
    Option.map((found) => found + from),
    Option.getOrThrowWith(() => new Error(`The template has no ${search}`)),
  );

/** @hime5 fumx.test.als-xml.timed */
type Timed = Readonly<{ beat: number; id: number }>;

const timeOf = ({ beat, id }: Timed): number => {
  if (id === FIRST) {
    return SONG_START;
  }
  return beat;
};

/** @hime5 fumx.test.als-mix.gain-point */
interface GainPoint {
  readonly beat: number;
  readonly gain: number;
}

/** @hime5 fumx.test.als-mix.mix-spec */
interface MixSpec {
  readonly volume: number;
  readonly pan: number;
  readonly send: number;
  readonly automation: readonly GainPoint[];
}

const withManual = (xml: string, element: string, value: number): string => {
  const start = indexIn({ text: xml, search: element, from: FIRST });
  const at = indexIn({ text: xml, search: "<Manual Value=", from: start });
  const end = indexIn({ text: xml, search: "/>", from: at });
  return `${pipe(xml, Str.slice(FIRST, at))}<Manual Value="${String(value)}" ${pipe(xml, Str.slice(end))}`;
};

/** @hime5 fumx.test.als-mix.target-id-prefix */
const TARGET_ID_PREFIX = '<AutomationTarget Id="';

const floatEvent = (point: GainPoint, event: number): string => {
  const time = timeOf({ beat: point.beat, id: event });
  return `<FloatEvent Id="${String(event)}" Time="${String(time)}" Value="${String(point.gain)}" />`;
};

const withAutomation = (xml: string, points: readonly GainPoint[]): string => {
  const volume = indexIn({ text: xml, search: "<Volume>", from: FIRST });
  const idStart =
    indexIn({ text: xml, search: TARGET_ID_PREFIX, from: volume }) + TARGET_ID_PREFIX.length;
  const idEnd = indexIn({ text: xml, search: '">', from: idStart });
  const id = Str.slice(idStart, idEnd)(xml);
  const events = pipe(points, Arr.map(floatEvent), Arr.join(""));
  const envelope = `<Envelopes><AutomationEnvelope Id="0"><EnvelopeTarget><PointeeId Value="${id}" /></EnvelopeTarget><Automation><Events>${events}</Events><AutomationTransformViewState><IsTransformPending Value="false" /><TimeAndValueTransforms /></AutomationTransformViewState></Automation></AutomationEnvelope></Envelopes>`;
  return pipe(xml, Str.replace("<Envelopes />", envelope));
};

const mixed =
  (xml: string) =>
  (given: MixSpec): string => {
    const loud = withManual(xml, "<Volume>", given.volume);
    const panned = withManual(loud, "<Pan>", given.pan);
    const sent = withManual(panned, "<Send>", given.send);
    return withAutomation(sent, given.automation);
  };

/** @hime5 fumx.test.als-mix.mixing */
type Mixing = Readonly<{ xml: string; mix: Option.Option<MixSpec> }>;

const withMix = ({ xml, mix }: Mixing): string =>
  Option.match(mix, { onNone: () => xml, onSome: mixed(xml) });

/** @hime5 fumx.test.als-to-fumx.note-spec */
interface NoteSpec {
  readonly time: number;
  readonly duration: number;
  readonly key: number;
  readonly velocity?: number;
  readonly off?: number;
  readonly enabled?: boolean;
}

/** @hime5 fumx.test.als-to-fumx.clip-spec */
interface ClipSpec {
  readonly start: number;
  readonly end: number;
  readonly loopStart: number;
  readonly loopEnd: number;
  readonly startRelative?: number;
  readonly loopOn: boolean;
  readonly disabled?: boolean;
  readonly notes: readonly NoteSpec[];
}

/** @hime5 fumx.test.als-to-fumx.track-spec */
interface TrackSpec {
  readonly name?: string;
  readonly clips: readonly ClipSpec[];
  readonly mix?: MixSpec;
}

/** @hime5 fumx.test.als-to-fumx.tempo-spec */
interface TempoSpec {
  readonly beat: number;
  readonly bpm: number;
}

/** @hime5 fumx.test.als-to-fumx.meter-spec */
interface MeterSpec {
  readonly beat: number;
  readonly numerator: number;
  readonly denominator: number;
}

/** @hime5 fumx.test.als-to-fumx.locator-spec */
interface LocatorSpec {
  readonly beat: number;
  readonly name: string;
}

/** @hime5 fumx.test.als-to-fumx.set-spec */
interface SetSpec {
  readonly tracks: readonly TrackSpec[];
  readonly tempo?: readonly TempoSpec[];
  readonly meters?: readonly MeterSpec[];
  readonly locators?: readonly LocatorSpec[];
}

/** @hime5 fumx.test.als-to-fumx.live-eleven-template */
const LIVE_ELEVEN_TEMPLATE = "./convert-als/fixtures/als-parser/live11-template.als";

/** @hime5 fumx.test.als-to-fumx.tempo-envelope */
const TEMPO_ENVELOPE = '<PointeeId Value="8" />';

/** @hime5 fumx.test.als-to-fumx.meter-envelope */
const METER_ENVELOPE = '<PointeeId Value="10" />';

/** @hime5 fumx.test.als-to-fumx.empty-events */
const EMPTY_EVENTS = "<Events />";

/** @hime5 fumx.test.als-to-fumx.midi-track-prefix */
const MIDI_TRACK_PREFIX = '<MidiTrack Id="';

/** @hime5 fumx.test.als-to-fumx.effective-name-prefix */
const EFFECTIVE_NAME_PREFIX = '<EffectiveName Value="';

/** @hime5 fumx.test.als-to-fumx.empty-user-name */
const EMPTY_USER_NAME = '<UserName Value="" />';

/** @hime5 fumx.test.als-to-fumx.empty-locators */
const EMPTY_LOCATORS = "<Locators>\n\t\t\t<Locators />";

/** @hime5 fumx.test.als-to-fumx.default-velocity */
const DEFAULT_VELOCITY = 100;

/** @hime5 fumx.test.als-to-fumx.no-offset */
const NO_OFFSET = 0;

/** @hime5 fumx.test.als-to-fumx.first-id */
const FIRST_ID = 1;

/** @hime5 fumx.test.als-to-fumx.meter-ids-per-denominator */
const METER_IDS_PER_DENOMINATOR = 99;

const noteXml = (note: NoteSpec, id: number): string =>
  `<MidiNoteEvent Time="${String(note.time)}" Duration="${String(note.duration)}" Velocity="${String(note.velocity ?? DEFAULT_VELOCITY)}" VelocityDeviation="0" OffVelocity="${String(note.off ?? NO_OFFSET)}" Probability="1" IsEnabled="${String(note.enabled ?? true)}" NoteId="${String(id)}" />`;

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

const keyTracksXml = (notes: readonly NoteSpec[]): string =>
  pipe(
    notes,
    Arr.map((note) => note.key),
    Arr.dedupe,
    Arr.map(keyTrackXml(notes)),
    Arr.join(""),
  );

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

const withName = (rest: string, name: Option.Option<string>): string =>
  Option.match(name, {
    onNone: () => rest,
    onSome: (given) => {
      const start = indexIn({ text: rest, search: EFFECTIVE_NAME_PREFIX, from: FIRST });
      const userNameStart = indexIn({ text: rest, search: EMPTY_USER_NAME, from: start });
      const end = userNameStart + EMPTY_USER_NAME.length;
      const replacement = `<EffectiveName Value="${escapeXml(given)}" /><UserName Value="${escapeXml(given)}" />`;
      return `${pipe(rest, Str.slice(FIRST, start))}${replacement}${pipe(rest, Str.slice(end))}`;
    },
  });

const nthMidiTrack = (xml: string, index: number): number => {
  let offset = FIRST;
  for (let current = FIRST; current <= index; current += FIRST_ID) {
    const found = Str.indexOf(MIDI_TRACK_PREFIX)(Str.slice(offset)(xml));
    if (Option.isNone(found)) {
      throw new Error(`The template has no MIDI track ${String(index)}`);
    }
    if (current === index) {
      return offset + found.value;
    }
    offset = offset + found.value + MIDI_TRACK_PREFIX.length;
  }
  throw new Error(`The template has no MIDI track ${String(index)}`);
};

const withTrack = (xml: string, track: TrackSpec, index: number): string => {
  const opening = nthMidiTrack(xml, index);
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

const withEnvelope = (xml: string, target: string, events: readonly string[]): string => {
  const found = indexIn({ text: xml, search: target, from: FIRST });
  const start = indexIn({ text: xml, search: "<Events>", from: found });
  const end = indexIn({ text: xml, search: "</Events>", from: start });
  return `${pipe(xml, Str.slice(FIRST, start))}<Events>${Arr.join(events, "")}${pipe(xml, Str.slice(end))}`;
};

const meterId = (numerator: number, denominator: number): number =>
  METER_IDS_PER_DENOMINATOR * Math.log2(denominator) + numerator - FIRST_ID;

const tempoEvent = (tempo: TempoSpec, id: number): string =>
  `<FloatEvent Id="${String(id)}" Time="${String(timeOf({ beat: tempo.beat, id }))}" Value="${String(tempo.bpm)}" />`;

const meterEvent = (meter: MeterSpec, id: number): string =>
  `<EnumEvent Id="${String(id)}" Time="${String(timeOf({ beat: meter.beat, id }))}" Value="${String(meterId(meter.numerator, meter.denominator))}" />`;

const locatorXml = (locator: LocatorSpec, id: number): string =>
  `<Locator Id="${String(id)}"><LomId Value="0" /><Time Value="${String(locator.beat)}" /><Name Value="${escapeXml(locator.name)}" /><Annotation Value="" /><IsSongStart Value="false" /></Locator>`;

const withEvents =
  <Item>(target: string, eventOf: (item: Item, id: number) => string) =>
  (xml: string, items: Option.Option<readonly Item[]>): string =>
    Option.match(items, {
      onNone: () => xml,
      onSome: (given) => withEnvelope(xml, target, pipe(given, Arr.map(eventOf))),
    });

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

const withTempo = withEvents(TEMPO_ENVELOPE, tempoEvent);

const withMeters = withEvents(METER_ENVELOPE, meterEvent);

const xmlOf = (template: string, spec: SetSpec): string => {
  let xml = template;
  for (const [index, track] of Arr.zip(Arr.range(FIRST, spec.tracks.length), spec.tracks)) {
    xml = withTrack(xml, track, index);
  }
  const tempo = withTempo(xml, Option.fromUndefinedOr(spec.tempo));
  const meters = withMeters(tempo, Option.fromUndefinedOr(spec.meters));
  return withLocators(meters, Option.fromUndefinedOr(spec.locators));
};

const textOfGzip = (bytes: Uint8Array): Effect.Effect<string> =>
  Effect.promise(() =>
    new Response(
      new Blob([Uint8Array.from(bytes)]).stream().pipeThrough(new DecompressionStream("gzip")),
    ).text(),
  );

const gzipOf = (text: string): Effect.Effect<Uint8Array> =>
  pipe(
    Effect.promise(() =>
      new Response(
        new Blob([text]).stream().pipeThrough(new CompressionStream("gzip")),
      ).arrayBuffer(),
    ),
    Effect.map((buffer) => new Uint8Array(buffer)),
  );

const liveElevenSet = Effect.fn("liveElevenSet")(function* liveElevenSet(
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

/** @hime5 fumx.test.als-to-fumx.path */
const PATH = "/song.fumx";

/** @hime5 fumx.test.als-to-fumx.files */
const files = Layer.mergeAll(NodeFileSystem.layer, NodePath.layer);

const fixtureBytes = Effect.fn("fixtureBytes")(function* fixtureBytes(relative: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const fixture = yield* path.fromFileUrl(new URL(relative, import.meta.url));
  return yield* fileSystem.readFile(fixture);
});

/** @hime5 fumx.test.als-to-fumx.dawtool */
const DAWTOOL = "./convert-als/fixtures/dawtool/";

/** @hime5 fumx.test.als-to-fumx.keys */
const KEYS = {
  name: "Keys",
  clips: [
    {
      start: 0,
      end: 8,
      loopStart: 0,
      loopEnd: 2,
      startRelative: 1,
      loopOn: true,
      notes: [
        { time: 0, duration: 0.5, key: 60, velocity: 90 },
        { time: 1, duration: 0.5, key: 64, velocity: 100.4, off: 30 },
        { time: 1.5, duration: 1, key: 67 },
      ],
    },
  ],
};

/** @hime5 fumx.test.als-to-fumx.bass */
const BASS = {
  name: "Bass",
  clips: [
    {
      start: 8,
      end: 11,
      loopStart: 1,
      loopEnd: 8,
      loopOn: false,
      notes: [
        { time: 0, duration: 1, key: 36 },
        { time: 1, duration: 1, key: 40 },
        { time: 2.5, duration: 4, key: 43, enabled: false },
        { time: 3, duration: 2, key: 45 },
      ],
    },
  ],
};

/** @hime5 fumx.test.als-to-fumx.set */
const SET: SetSpec = {
  tracks: [KEYS, BASS],
  tempo: [
    { beat: 0, bpm: 120 },
    { beat: 4, bpm: 120 },
    { beat: 8, bpm: 140 },
  ],
  meters: [
    { beat: 0, numerator: 4, denominator: 4 },
    { beat: 8, numerator: 3, denominator: 4 },
  ],
  locators: [
    { beat: 8, name: "Verse" },
    { beat: 0, name: "Intro" },
  ],
};

/** @hime5 fumx.test.als-to-fumx.older */
const OLDER = [
  { file: "live8/live8-patch-markers-auto.als", notes: 1901 },
  { file: "live9/live9-patch-markers-noauto.als", notes: 1191 },
];

const olderSet = Effect.fn("olderSet")(function* olderSet(file: string, notes: number) {
  const bytes = yield* fixtureBytes(`${DAWTOOL}${file}`);
  const converted = yield* convertLiveSetFile({ bytes, title: "dawtool", path: PATH });

  expect({
    matches: converted.comparison.matches,
    notes: converted.comparison.notes.expected,
  }).toStrictEqual({ matches: true, notes });
});

/** @hime5 fumx.test.als-to-fumx.mix */
const MIX = {
  volume: 0.5,
  pan: -0.5,
  send: 0.25,
  automation: [
    { beat: 0, gain: 0.5 },
    { beat: 4, gain: 1 },
  ],
};

/** @hime5 fumx.test.als-to-fumx.mixed-lines */
const MIXED_LINES = [
  "bus a-gated-verb-send",
  "track keys instrument acoustic-grand-piano volume -6dB pan -50% send a-gated-verb-send +25%",
  "  automate keys.volume -6dB -> 0dB over 1bar",
];

/** @hime5 fumx.test.als-to-fumx.mixed-set */
const mixedSet = Effect.gen(function* mixedSet() {
  const template = yield* fixtureBytes(LIVE_ELEVEN_TEMPLATE);
  const bytes = yield* liveElevenSet(template, { ...SET, tracks: [{ ...KEYS, mix: MIX }, BASS] });
  const converted = yield* convertLiveSetFile({ bytes, title: "fixture", path: PATH });

  expect(converted.comparison.matches).toBe(true);
  expect(pipe(converted.text, Str.split("\n"))).toStrictEqual(expect.arrayContaining(MIXED_LINES));
});

layer(files)("Ableton Live Sets", (it) => {
  it.effect("writes a .fumx that reproduces the clips, tempo, meters and locators", () =>
    Effect.gen(function* everything() {
      const template = yield* fixtureBytes(LIVE_ELEVEN_TEMPLATE);
      const bytes = yield* liveElevenSet(template, SET);
      const converted = yield* convertLiveSetFile({ bytes, title: "fixture", path: PATH });

      expect({
        matches: converted.comparison.matches,
        notes: converted.comparison.notes.expected,
        marks: converted.comparison.marks.expected,
        offGrid: converted.adjustments.offGrid,
      }).toStrictEqual({ matches: true, notes: 14, marks: 2, offGrid: 0 });

      const lines = pipe(converted.text, Str.split("\n"));
      for (const line of [
        'song "fixture"',
        "track keys instrument acoustic-grand-piano",
        "track bass instrument acoustic-grand-piano",
        'bar meter 4/4 tempo 120bpm mark "Intro" {',
        "  tempo: 120bpm -> 140bpm 1/1",
        'bar meter 3/4 mark "Verse" {',
      ]) {
        expect(lines).toContain(line);
      }
    }),
  );

  it.effect("writes the mixer, sends and volume automation of each track", () => mixedSet);

  for (const { file, notes } of OLDER) {
    it.effect(`reproduces the MIDI clips of ${file}`, () => olderSet(file, notes));
  }

  it.effect("rejects a file that is not a Live Set", () =>
    Effect.gen(function* junk() {
      const bytes = yield* fixtureBytes(`${DAWTOOL}junk.als`);
      const exit = yield* Effect.exit(convertLiveSetFile({ bytes, title: "junk", path: PATH }));

      expect(Exit.isFailure(exit)).toBe(true);
    }),
  );
});
