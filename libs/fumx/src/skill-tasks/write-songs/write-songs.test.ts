import { NodeFileSystem } from "@effect/platform-node-shared";
import { expect, layer } from "@effect/vitest";
import { TICKS_PER_WHOLE, readSong } from "@r_masseater/fumx";
import type { Bar, Song, SongSource } from "@r_masseater/fumx";
import { Array as Arr, Config, Effect, FileSystem, Option, Record as Rec, pipe } from "effect";

import {
  BARS,
  BPM,
  METER,
  PARTS,
  QUARTERS_PER_WHOLE,
  ROLES,
  UNFILLED_BAR,
  UNFILLED_SONG,
} from "./write-songs.test.fixture.ts";

/** @hime5 fumx.test.skill-tasks.write-songs.here */
const HERE = new URL("../../../tests/skills/write-songs/", import.meta.url).pathname;

/** @hime5 fumx.test.skill-tasks.write-songs.output */
const OUTPUT = Config.option(Config.String("FUMX_TASK_OUTPUT"));

/** @hime5 fumx.test.skill-tasks.write-songs.quarter */
const QUARTER = TICKS_PER_WHOLE / QUARTERS_PER_WHOLE;

const quarters = (ticks: number): string => `${String(ticks / QUARTER)}q`;

const notesOf = (song: Song, track: string): readonly string[] =>
  pipe(
    song.notes,
    Arr.filter((note) => note.track === track),
    Arr.map(
      (note) =>
        `${String(note.bar)} ${quarters(note.offset)} ${note.spelling} ${quarters(note.length)}`,
    ),
  );

const roleOf = (song: Song, track: string): string =>
  pipe(
    song.tracks,
    Arr.findFirst((candidate) => candidate.name === track),
    Option.flatMap((found) => found.role),
    Option.getOrElse(() => "none"),
  );

const isSketchBar = (bar: Bar): boolean =>
  bar.meter.numerator === METER.numerator &&
  bar.meter.denominator === METER.denominator &&
  bar.tempo.bpm === BPM;

const summaryOf = (song: Song): unknown => ({
  bars: song.bars.length,
  sketchBars: pipe(song.bars, Arr.every(isSketchBar)),
  parts: pipe(
    PARTS,
    Rec.map((_expected, track) => notesOf(song, track)),
  ),
  roles: pipe(
    ROLES,
    Rec.map((_expected, track) => roleOf(song, track)),
  ),
});

/** @hime5 fumx.test.skill-tasks.write-songs.passing */
const PASSING = { bars: BARS, sketchBars: true, parts: PARTS, roles: ROLES };

const gradeSource = (source: SongSource): unknown => {
  if (source.status === "invalid") {
    return pipe(
      source.issues,
      Arr.map((issue) => `${String(issue.line)}:${String(issue.column)} ${issue.message}`),
    );
  }
  return summaryOf(source.song);
};

const grade = Effect.fn("grade")(function* grade(directory: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const source = yield* readSong({
    path: `${directory}/song.fumx`,
    read: (path) => fileSystem.readFileString(path),
  });
  return gradeSource(source);
});

const gradeText = Effect.fn("gradeText")(function* gradeText(text: string) {
  const source = yield* readSong({ path: "/song.fumx", read: () => Effect.succeed(text) });
  return gradeSource(source);
});

layer(NodeFileSystem.layer)("skill task: write-songs", (it) => {
  it.effect("accepts the expected song", () =>
    Effect.gen(function* correct() {
      const graded = yield* grade(`${HERE}correct`);

      expect(graded).toStrictEqual(PASSING);
    }),
  );

  it.effect("rejects a line that does not fill its bar", () =>
    Effect.gen(function* wrong() {
      const graded = yield* gradeText(UNFILLED_SONG);

      expect(graded).toStrictEqual([UNFILLED_BAR]);
    }),
  );

  it.effect("rejects the starting file", () =>
    Effect.gen(function* starting() {
      const graded = yield* grade(`${HERE}start`);

      expect(graded).not.toStrictEqual(PASSING);
    }),
  );

  it.effect("grades the song under FUMX_TASK_OUTPUT when it is set", () =>
    Effect.gen(function* output() {
      const directory = yield* OUTPUT;
      for (const found of Option.toArray(directory)) {
        const graded = yield* grade(found);

        expect(graded).toStrictEqual(PASSING);
      }
    }),
  );
});
