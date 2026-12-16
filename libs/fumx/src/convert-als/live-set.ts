import { gunzip } from "@r_masseater/quinvaro/encoding";
import { Array as Arr, Effect, Option, Record as Rec, Schema, pipe } from "effect";
import { XMLParser } from "fast-xml-parser";

const taggedError = Schema.TaggedError;

export class UnreadableAls extends taggedError<UnreadableAls, { readonly brand: unique symbol }>()(
  "UnreadableAls",
  { message: Schema.String },
  { identifier: "UnreadableAls" },
) {}

/** @hime5 fumx.live-set.repeated-elements */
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

/** @hime5 fumx.live-set.attributes-key */
const ATTRIBUTES = "@";

/** @hime5 fumx.live-set.xml-parser */
const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "",
  attributesGroupName: ATTRIBUTES,
  parseTagValue: false,
  parseAttributeValue: false,
  jPath: false,
  isArray: (name: string): boolean => REPEATED.has(name),
});

/** @hime5 fumx.live-set.num-schema */
const Num = Schema.Struct({ Value: Schema.FiniteFromString });

/** @hime5 fumx.live-set.text-schema */
const Text = Schema.Struct({ Value: Schema.String });

/** @hime5 fumx.live-set.flag-schema */
const Flag = Schema.Struct({ Value: Schema.Literals(["true", "false"]) });

/** @hime5 fumx.live-set.event-schema */
const EventSchema = Schema.Struct({ Time: Schema.FiniteFromString, Value: Schema.String });

export type AutomationEvent = typeof EventSchema.Type;

/** @hime5 fumx.live-set.events-schema */
const EventsSchema = Schema.Struct({
  FloatEvent: EventSchema.pipe(Schema.Array, Schema.optionalKey),
  EnumEvent: EventSchema.pipe(Schema.Array, Schema.optionalKey),
  BoolEvent: EventSchema.pipe(Schema.Array, Schema.optionalKey),
});

/** @hime5 fumx.live-set.envelope-schema */
const EnvelopeSchema = Schema.Struct({
  EnvelopeTarget: Schema.Struct({ PointeeId: Num }),
  Automation: Schema.Struct({ Events: EventsSchema }),
});

export type AutomationEnvelope = typeof EnvelopeSchema.Type;

/** @hime5 fumx.live-set.envelope-list-schema */
const EnvelopeListSchema = Schema.Struct({
  AutomationEnvelope: EnvelopeSchema.pipe(Schema.Array, Schema.optionalKey),
});

/** @hime5 fumx.live-set.envelopes-schema */
const EnvelopesSchema = Schema.Struct({ Envelopes: EnvelopeListSchema });

/** @hime5 fumx.live-set.target-schema */
const TargetSchema = Schema.Struct({ Id: Schema.FiniteFromString });

/** @hime5 fumx.live-set.parameter-schema */
const ParameterSchema = Schema.Struct({
  Manual: Schema.optionalKey(Num),
  AutomationTarget: Schema.optionalKey(TargetSchema),
  ArrangerAutomation: Schema.optionalKey(Schema.Struct({ Events: EventsSchema })),
});

export type Parameter = typeof ParameterSchema.Type;

/** @hime5 fumx.live-set.note-schema */
const NoteSchema = Schema.Struct({
  Time: Schema.FiniteFromString,
  Duration: Schema.FiniteFromString,
  Velocity: Schema.FiniteFromString,
  OffVelocity: Schema.optionalKey(Schema.FiniteFromString),
  IsEnabled: Schema.optionalKey(Schema.Literals(["true", "false"])),
  Probability: Schema.optionalKey(Schema.FiniteFromString),
  VelocityDeviation: Schema.optionalKey(Schema.FiniteFromString),
});

/** @hime5 fumx.live-set.note-list-schema */
const NoteListSchema = Schema.Struct({
  MidiNoteEvent: NoteSchema.pipe(Schema.Array, Schema.optionalKey),
});

/** @hime5 fumx.live-set.key-track-schema */
const KeyTrackSchema = Schema.Struct({ Notes: NoteListSchema, MidiKey: Num });

/** @hime5 fumx.live-set.loop-schema */
const LoopSchema = Schema.Struct({
  LoopStart: Num,
  LoopEnd: Num,
  StartRelative: Num,
  LoopOn: Flag,
});

/** @hime5 fumx.live-set.key-tracks-schema */
const KeyTracksSchema = Schema.Struct({
  KeyTrack: KeyTrackSchema.pipe(Schema.Array, Schema.optionalKey),
});

/** @hime5 fumx.live-set.clip-schema */
const ClipSchema = Schema.Struct({
  CurrentStart: Num,
  CurrentEnd: Num,
  Loop: LoopSchema,
  Disabled: Schema.optionalKey(Flag),
  Notes: Schema.Struct({ KeyTracks: KeyTracksSchema }),
});

export type AlsClip = typeof ClipSchema.Type;

/** @hime5 fumx.live-set.name-schema */
const NameSchema = Schema.Struct({
  EffectiveName: Schema.optionalKey(Text),
  UserName: Schema.optionalKey(Text),
});

/** @hime5 fumx.live-set.drums-schema */
const DrumsSchema = Schema.Struct({ DrumGroupDevice: Schema.optionalKey(Schema.Unknown) });

/** @hime5 fumx.live-set.devices-schema */
const DevicesSchema = Schema.Struct({ Devices: Schema.optionalKey(DrumsSchema) });

/** @hime5 fumx.live-set.clip-events-schema */
const ClipEventsSchema = Schema.Struct({
  MidiClip: ClipSchema.pipe(Schema.Array, Schema.optionalKey),
});

/** @hime5 fumx.live-set.arrangement-schema */
const ArrangementSchema = Schema.Struct({
  ArrangerAutomation: Schema.Struct({ Events: ClipEventsSchema }),
});

/** @hime5 fumx.live-set.send-holder-schema */
const SendHolderSchema = Schema.Struct({ Send: ParameterSchema });

/** @hime5 fumx.live-set.sends-schema */
const SendsSchema = Schema.Struct({
  TrackSendHolder: SendHolderSchema.pipe(Schema.Array, Schema.optionalKey),
});

/** @hime5 fumx.live-set.speaker-schema */
const SpeakerSchema = Schema.Struct({ Manual: Schema.optionalKey(Flag) });

/** @hime5 fumx.live-set.track-mixer-schema */
const TrackMixerSchema = Schema.Struct({
  Volume: ParameterSchema,
  Pan: ParameterSchema,
  Speaker: Schema.optionalKey(SpeakerSchema),
  Sends: Schema.optionalKey(SendsSchema),
});

export type AlsMixer = typeof TrackMixerSchema.Type;

/** @hime5 fumx.live-set.track-chain-schema */
const TrackChainSchema = Schema.Struct({
  DeviceChain: Schema.optionalKey(DevicesSchema),
  Mixer: Schema.optionalKey(TrackMixerSchema),
  MainSequencer: Schema.Struct({ ClipTimeable: ArrangementSchema }),
});

/** @hime5 fumx.live-set.midi-track-schema */
const MidiTrackSchema = Schema.Struct({
  Id: Schema.String,
  Name: NameSchema,
  AutomationEnvelopes: Schema.optionalKey(EnvelopesSchema),
  DeviceChain: TrackChainSchema,
});

export type AlsMidiTrack = typeof MidiTrackSchema.Type;

/** @hime5 fumx.live-set.return-track-schema */
const ReturnTrackSchema = Schema.Struct({
  Name: NameSchema,
  DeviceChain: Schema.Struct({ Mixer: Schema.optionalKey(TrackMixerSchema) }),
});

export type AlsReturnTrack = typeof ReturnTrackSchema.Type;

/** @hime5 fumx.live-set.mixer-schema */
const MixerSchema = Schema.Struct({ Tempo: ParameterSchema, TimeSignature: ParameterSchema });

/** @hime5 fumx.live-set.master-schema */
const MasterSchema = Schema.Struct({
  AutomationEnvelopes: Schema.optionalKey(EnvelopesSchema),
  DeviceChain: Schema.optionalKey(Schema.Struct({ Mixer: MixerSchema })),
  MasterChain: Schema.optionalKey(Schema.Struct({ Mixer: MixerSchema })),
});

export type AlsMaster = typeof MasterSchema.Type;

/** @hime5 fumx.live-set.locator-schema */
const LocatorSchema = Schema.Struct({ Time: Num, Name: Text });

export type AlsLocator = typeof LocatorSchema.Type;

/** @hime5 fumx.live-set.tracks-schema */
const TracksSchema = Schema.Struct({
  MidiTrack: MidiTrackSchema.pipe(Schema.Array, Schema.optionalKey),
  ReturnTrack: ReturnTrackSchema.pipe(Schema.Array, Schema.optionalKey),
});

/** @hime5 fumx.live-set.locator-list-schema */
const LocatorListSchema = Schema.Struct({
  Locator: LocatorSchema.pipe(Schema.Array, Schema.optionalKey),
});

/** @hime5 fumx.live-set.live-set-schema */
const LiveSetSchema = Schema.Struct({
  Tracks: TracksSchema,
  MasterTrack: Schema.optionalKey(MasterSchema),
  MainTrack: Schema.optionalKey(MasterSchema),
  Locators: Schema.optionalKey(Schema.Struct({ Locators: LocatorListSchema })),
});

export type LiveSet = typeof LiveSetSchema.Type;

/** @hime5 fumx.live-set.document-schema */
const DocumentSchema = Schema.Struct({
  Ableton: Schema.Struct({
    MajorVersion: Schema.String,
    MinorVersion: Schema.String,
    Creator: Schema.optionalKey(Schema.String),
    LiveSet: LiveSetSchema,
  }),
});

const decodeDocument = Schema.decodeUnknownEffect(DocumentSchema);

const isElement = Schema.is(Schema.Record(Schema.String, Schema.Unknown));

const isAttributes = Schema.is(Schema.Record(Schema.String, Schema.String));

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

const gunzipped = (bytes: Uint8Array): Effect.Effect<string, UnreadableAls> =>
  gunzip(bytes).pipe(
    Effect.mapBoth({
      onSuccess: (xml) => new TextDecoder().decode(xml),
      onFailure: () => UnreadableAls.make({ message: "The file is not a gzipped Live Set (.als)" }),
    }),
  );

export type AlsDocument = typeof DocumentSchema.Type;

export const readAlsDocument: (bytes: Uint8Array) => Effect.Effect<AlsDocument, UnreadableAls> =
  Effect.fn("readAlsDocument")(function* read(
    bytes: Uint8Array,
  ): Effect.fn.Return<AlsDocument, UnreadableAls> {
    const xml = yield* gunzipped(bytes);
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
