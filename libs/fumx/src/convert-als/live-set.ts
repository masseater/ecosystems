import { Array as Arr, Effect, Option, Record as Rec, Schema, pipe } from "effect";
import { XMLParser } from "fast-xml-parser";

/** Schema base class for the converter's tagged errors. */
const taggedError = Schema.TaggedError;

export class UnreadableAls extends taggedError<UnreadableAls, { readonly brand: unique symbol }>()(
  "UnreadableAls",
  { message: Schema.String },
  { identifier: "UnreadableAls" },
) {}

/**
 * XML elements that may occur many times, so the parser always reads them as arrays even when one
 * is present.
 * @hime5 fumx.live-set.repeated-elements
 */
const REPEATED = new Set([
  "MidiTrack",
  "AudioTrack",
  "GroupTrack",
  "ReturnTrack",
  "MidiClip",
  "AudioClip",
  "KeyTrack",
  "MidiNoteEvent",
  "Locator",
  "AutomationEnvelope",
  "FloatEvent",
  "EnumEvent",
  "BoolEvent",
  "TrackSendHolder",
]);

/**
 * Key under which the XML parser groups an element's attributes before they are merged into the
 * element.
 * @hime5 fumx.live-set.attributes-key
 */
const ATTRIBUTES = "@";

/**
 * XML reader configured for Ableton's format: keeps attributes and values as text and reads
 * repeatable elements as arrays.
 * @hime5 fumx.live-set.xml-parser
 */
const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "",
  attributesGroupName: ATTRIBUTES,
  parseTagValue: false,
  parseAttributeValue: false,
  jPath: false,
  isArray: (name: string): boolean => REPEATED.has(name),
});

/** Live element whose Value attribute holds a number. */
const Num = Schema.Struct({ Value: Schema.FiniteFromString });

/** Live element whose Value attribute holds text. */
const Text = Schema.Struct({ Value: Schema.String });

/** Live element whose Value attribute is true or false. */
const Flag = Schema.Struct({ Value: Schema.Literals(["true", "false"]) });

/** Automation breakpoint as Live writes it: a time and a value. */
const EventSchema = Schema.Struct({ Time: Schema.FiniteFromString, Value: Schema.String });

/** Automation breakpoint read from a Live Set. */
export type AutomationEvent = typeof EventSchema.Type;

/** Automation breakpoints of an envelope, split by the kind of parameter they drive. */
const EventsSchema = Schema.Struct({
  FloatEvent: EventSchema.pipe(Schema.Array, Schema.optionalKey),
  EnumEvent: EventSchema.pipe(Schema.Array, Schema.optionalKey),
  BoolEvent: EventSchema.pipe(Schema.Array, Schema.optionalKey),
});

/** Automation envelope bound to the parameter whose id it points at. */
const EnvelopeSchema = Schema.Struct({
  EnvelopeTarget: Schema.Struct({ PointeeId: Num }),
  Automation: Schema.Struct({ Events: EventsSchema }),
});

/** Automation envelope read from a Live Set, with the parameter it drives. */
export type AutomationEnvelope = typeof EnvelopeSchema.Type;

/** Envelopes that a track holds, possibly none. */
const EnvelopeListSchema = Schema.Struct({
  AutomationEnvelope: EnvelopeSchema.pipe(Schema.Array, Schema.optionalKey),
});

/** Container element wrapping the automation envelopes of a track. */
const EnvelopesSchema = Schema.Struct({ Envelopes: EnvelopeListSchema });

/** Automation target id of a parameter, which envelopes refer to. */
const TargetSchema = Schema.Struct({ Id: Schema.FiniteFromString });

/** Automatable parameter: its manual value, its target id and any inline arranger automation. */
const ParameterSchema = Schema.Struct({
  Manual: Schema.optionalKey(Num),
  AutomationTarget: Schema.optionalKey(TargetSchema),
  ArrangerAutomation: Schema.optionalKey(Schema.Struct({ Events: EventsSchema })),
});

/** Automatable parameter read from a Live Set. */
export type Parameter = typeof ParameterSchema.Type;

/** MIDI note in a clip: start, length, velocities and whether it is enabled. */
const NoteSchema = Schema.Struct({
  Time: Schema.FiniteFromString,
  Duration: Schema.FiniteFromString,
  Velocity: Schema.FiniteFromString,
  OffVelocity: Schema.optionalKey(Schema.FiniteFromString),
  IsEnabled: Schema.optionalKey(Schema.Literals(["true", "false"])),
  Probability: Schema.optionalKey(Schema.FiniteFromString),
  VelocityDeviation: Schema.optionalKey(Schema.FiniteFromString),
});

/** Notes of one key track, possibly none. */
const NoteListSchema = Schema.Struct({
  MidiNoteEvent: NoteSchema.pipe(Schema.Array, Schema.optionalKey),
});

/** Notes of a clip that share one MIDI key. */
const KeyTrackSchema = Schema.Struct({ Notes: NoteListSchema, MidiKey: Num });

/** Loop settings of a clip: its bounds, the playback start within it and whether looping is on. */
const LoopSchema = Schema.Struct({
  LoopStart: Num,
  LoopEnd: Num,
  StartRelative: Num,
  LoopOn: Flag,
});

/** Key tracks of a clip, possibly none. */
const KeyTracksSchema = Schema.Struct({
  KeyTrack: KeyTrackSchema.pipe(Schema.Array, Schema.optionalKey),
});

/** MIDI clip placed in the arrangement, with its bounds, loop, enabled state and notes. */
const ClipSchema = Schema.Struct({
  CurrentStart: Num,
  CurrentEnd: Num,
  Loop: LoopSchema,
  Disabled: Schema.optionalKey(Flag),
  Notes: Schema.Struct({ KeyTracks: KeyTracksSchema }),
});

/** MIDI clip read from a Live Set. */
export type AlsClip = typeof ClipSchema.Type;

/** Track name as shown in Live and as typed by the user. */
const NameSchema = Schema.Struct({
  EffectiveName: Schema.optionalKey(Text),
  UserName: Schema.optionalKey(Text),
});

/** Devices of a track, checked for a drum rack. */
const DrumsSchema = Schema.Struct({ DrumGroupDevice: Schema.optionalKey(Schema.Unknown) });

/** Device chain of a track, used to tell drum tracks apart. */
const DevicesSchema = Schema.Struct({ Devices: Schema.optionalKey(DrumsSchema) });

/** MIDI clips placed on a track's arrangement, possibly none. */
const ClipEventsSchema = Schema.Struct({
  MidiClip: ClipSchema.pipe(Schema.Array, Schema.optionalKey),
});

/** Arrangement timeline of a track holding its clips. */
const ArrangementSchema = Schema.Struct({
  ArrangerAutomation: Schema.Struct({ Events: ClipEventsSchema }),
});

/** One send level of a track toward a return track. */
const SendHolderSchema = Schema.Struct({ Send: ParameterSchema });

/** Send levels of a track toward the return tracks. */
const SendsSchema = Schema.Struct({
  TrackSendHolder: SendHolderSchema.pipe(Schema.Array, Schema.optionalKey),
});

/** Track activator, which tells whether the track is muted. */
const SpeakerSchema = Schema.Struct({ Manual: Schema.optionalKey(Flag) });

/** Mixer of a track: volume, pan, activator and sends. */
const TrackMixerSchema = Schema.Struct({
  Volume: ParameterSchema,
  Pan: ParameterSchema,
  Speaker: Schema.optionalKey(SpeakerSchema),
  Sends: Schema.optionalKey(SendsSchema),
});

/** Track mixer read from a Live Set. */
export type AlsMixer = typeof TrackMixerSchema.Type;

/** Device chain of a MIDI track: its devices, mixer and arrangement clips. */
const TrackChainSchema = Schema.Struct({
  DeviceChain: Schema.optionalKey(DevicesSchema),
  Mixer: Schema.optionalKey(TrackMixerSchema),
  MainSequencer: Schema.Struct({ ClipTimeable: ArrangementSchema }),
});

/** MIDI track of a Live Set: id, name, automation and device chain. */
const MidiTrackSchema = Schema.Struct({
  Id: Schema.String,
  Name: NameSchema,
  AutomationEnvelopes: Schema.optionalKey(EnvelopesSchema),
  DeviceChain: TrackChainSchema,
});

/** MIDI track read from a Live Set. */
export type AlsMidiTrack = typeof MidiTrackSchema.Type;

/** Return track of a Live Set with its name and mixer, converted into a bus. */
const ReturnTrackSchema = Schema.Struct({
  Name: NameSchema,
  DeviceChain: Schema.Struct({ Mixer: Schema.optionalKey(TrackMixerSchema) }),
});

/** Return track read from a Live Set. */
export type AlsReturnTrack = typeof ReturnTrackSchema.Type;

/** Main-track mixer holding the song tempo and time signature. */
const MixerSchema = Schema.Struct({ Tempo: ParameterSchema, TimeSignature: ParameterSchema });

/**
 * Main track of a Live Set, whose mixer sits under a chain name that differs between Live versions.
 */
const MasterSchema = Schema.Struct({
  AutomationEnvelopes: Schema.optionalKey(EnvelopesSchema),
  DeviceChain: Schema.optionalKey(Schema.Struct({ Mixer: MixerSchema })),
  MasterChain: Schema.optionalKey(Schema.Struct({ Mixer: MixerSchema })),
});

/** Main track read from a Live Set. */
export type AlsMaster = typeof MasterSchema.Type;

/** Arrangement marker as Live writes it: a time and a name. */
const LocatorSchema = Schema.Struct({ Time: Num, Name: Text });

/** Arrangement marker read from a Live Set. */
export type AlsLocator = typeof LocatorSchema.Type;

/** MIDI and return tracks of a Live Set, the kinds the converter reads. */
const TracksSchema = Schema.Struct({
  MidiTrack: MidiTrackSchema.pipe(Schema.Array, Schema.optionalKey),
  ReturnTrack: ReturnTrackSchema.pipe(Schema.Array, Schema.optionalKey),
});

/** Arrangement markers of a Live Set, possibly none. */
const LocatorListSchema = Schema.Struct({
  Locator: LocatorSchema.pipe(Schema.Array, Schema.optionalKey),
});

/** Parts of a Live Set the converter reads: tracks, main track and locators. */
const LiveSetSchema = Schema.Struct({
  Tracks: TracksSchema,
  MasterTrack: Schema.optionalKey(MasterSchema),
  MainTrack: Schema.optionalKey(MasterSchema),
  Locators: Schema.optionalKey(Schema.Struct({ Locators: LocatorListSchema })),
});

/** Live Set read from an Ableton project file. */
export type LiveSet = typeof LiveSetSchema.Type;

/** Root of an Ableton project file with its version and the Live Set. */
const DocumentSchema = Schema.Struct({
  Ableton: Schema.Struct({
    MajorVersion: Schema.String,
    MinorVersion: Schema.String,
    Creator: Schema.optionalKey(Schema.String),
    LiveSet: LiveSetSchema,
  }),
});

/** Validates parsed XML as an Ableton project the converter can read. */
const decodeDocument = Schema.decodeUnknownEffect(DocumentSchema);

/** Recognizes a parsed XML element with child entries. */
const isElement = Schema.is(Schema.Record(Schema.String, Schema.Unknown));

/** Recognizes a group of XML attributes, all of which are text. */
const isAttributes = Schema.is(Schema.Record(Schema.String, Schema.String));

/**
 * Merges each element's attributes into its children and turns empty elements into objects, so the
 * schemas match Live's XML shape.
 */
const flattened = (node: unknown): unknown => {
  if (node === "") {
    return {};
  }
  if (Arr.isArray(node)) {
    return pipe(
      node,
      Arr.map((child) => flattened(child)),
    );
  }
  if (isElement(node)) {
    const { [ATTRIBUTES]: attributes, ...children } = node;
    const own = pipe(
      Option.liftPredicate(attributes, isAttributes),
      Option.getOrElse((): Readonly<Record<string, string>> => ({})),
    );
    return {
      ...pipe(
        children,
        Rec.map((child) => flattened(child)),
      ),
      ...own,
    };
  }
  return node;
};

/** Decompresses a gzipped project file into its XML text. */
const gunzip = (bytes: Uint8Array): Effect.Effect<string, UnreadableAls> =>
  Effect.tryPromise({
    try: () =>
      new Response(
        new Blob([Uint8Array.from(bytes)]).stream().pipeThrough(new DecompressionStream("gzip")),
      ).text(),
    catch: () => UnreadableAls.make({ message: "The file is not a gzipped Live Set (.als)" }),
  });

/** Ableton project file read and validated. */
export type AlsDocument = typeof DocumentSchema.Type;

/**
 * Reads a .als file's bytes into a validated Ableton project, failing with a readable message when
 * it is not one.
 */
export const readAlsDocument: (bytes: Uint8Array) => Effect.Effect<AlsDocument, UnreadableAls> =
  Effect.fn("readAlsDocument")(function* read(
    bytes: Uint8Array,
  ): Effect.fn.Return<AlsDocument, UnreadableAls> {
    const xml = yield* gunzip(bytes);
    const parsed = yield* Effect.try({
      try: () => flattened(parser.parse(xml)),
      catch: (cause) => UnreadableAls.make({ message: `Not XML: ${String(cause)}` }),
    });
    return yield* decodeDocument(parsed).pipe(
      Effect.mapError((issue) =>
        UnreadableAls.make({ message: `Not a Live Set this converter reads: ${String(issue)}` }),
      ),
    );
  });
