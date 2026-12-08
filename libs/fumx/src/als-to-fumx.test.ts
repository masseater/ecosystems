import { NodeFileSystem, NodePath } from "@effect/platform-node-shared";
import { expect, layer } from "@effect/vitest";
import { Effect, Exit, FileSystem, Layer, Path, String as Str, pipe } from "effect";

import { LIVE_ELEVEN_TEMPLATE, liveElevenSet } from "./als-to-fumx.test.support.ts";
import type { SetSpec } from "./als-to-fumx.test.support.ts";
import { convertLiveSetFile } from "./als-to-fumx.ts";

/** @hime5 fumx.test.als-to-fumx.path Made-up file name converted Live Sets are given, which appears in their findings. */
const PATH = "/song.fumx";

/** @hime5 fumx.test.als-to-fumx.files Node file system and path services the conversion tests read fixtures with. */
const files = Layer.mergeAll(NodeFileSystem.layer, NodePath.layer);

const fixtureBytes = Effect.fn("fixtureBytes")(function* fixtureBytes(relative: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const fixture = yield* path.fromFileUrl(new URL(relative, import.meta.url));
  return yield* fileSystem.readFile(fixture);
});

/** @hime5 fumx.test.als-to-fumx.dawtool Folder of the Live Set fixtures borrowed from dawtool. */
const DAWTOOL = "./convert-als/fixtures/dawtool/";

/** @hime5 fumx.test.als-to-fumx.keys Looped keys clip with a fractional velocity and a release velocity, to check that clip looping and note details survive conversion. */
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

/** @hime5 fumx.test.als-to-fumx.bass Unlooped bass clip with a disabled note and a loop start past zero, to check that muted notes and clip offsets are handled. */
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

/** @hime5 fumx.test.als-to-fumx.set Live Set with a tempo change, a meter change and out-of-order locators, so every kind of song structure is converted. */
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

/** @hime5 fumx.test.als-to-fumx.older Live 8 and Live 9 files and their note counts, to check that sets saved by older versions still convert. */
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

/** @hime5 fumx.test.als-to-fumx.mix Volume, pan, send and volume automation for the keys track, to check the mixer is converted. */
const MIX = {
  volume: 0.5,
  pan: -0.5,
  send: 0.25,
  automation: [
    { beat: 0, gain: 0.5 },
    { beat: 4, gain: 1 },
  ],
};

/** @hime5 fumx.test.als-to-fumx.mixed-lines Bus, track and automation lines the converted mixer settings must produce. */
const MIXED_LINES = [
  "bus a-gated-verb-send",
  "track keys instrument acoustic-grand-piano volume -6dB pan -50% send a-gated-verb-send +25%",
  "  automate keys.volume -6dB -> 0dB over 1bar",
];

/** @hime5 fumx.test.als-to-fumx.mixed-set Checks that a set with mixer settings converts to the expected bus, track and automation lines. */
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
