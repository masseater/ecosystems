import { Array as Arr, Match, Option, pipe } from "effect";

import type { Song } from "#/song/index.ts";
import { pitchOf } from "#/units.ts";
import type { Instrument, SingleSample, Zone } from "#generated/langium/ast.ts";

import { pluginUseOf } from "./plugins.ts";
import { problemAt, problemsOf } from "./problem.ts";
import type { Compiled, From } from "./problem.ts";

/** Sound source of a compiled instrument: samples or a plugin. */
type SourceOf = Song["instruments"][number]["source"];

/**
 * Placeholder root note used when a sample root cannot be read, so compiling can continue.
 * @hime5 fumx.instruments.none
 */
const NONE = 0;

/** Reads the MIDI root note of a sample, reporting a pitch that cannot be read. */
const rootOf: From<Zone | SingleSample, Compiled<number>> = (node) =>
  Option.match(pitchOf(node.root), {
    onNone: () => ({
      value: NONE,
      problems: [problemAt(node)("root")(`${node.root} は音名として読めません`)],
    }),
    onSome: (pitch) => ({ value: pitch.midi, problems: [] }),
  });

/** Compiles sample zones into a sample source with their root notes. */
const samplesOf: From<readonly (Zone | SingleSample)[], Compiled<SourceOf>> = (zones) => {
  const roots = pipe(
    zones,
    Arr.map((zone) => rootOf(zone)),
  );
  return {
    value: {
      kind: "samples",
      zones: pipe(
        Arr.zip(zones, roots),
        Arr.map(([zone, root]) => ({ path: zone.path, root: root.value })),
      ),
    },
    problems: problemsOf(roots),
  };
};

/** Compiles an instrument declaration into its name and sound source with any problems. */
export const instrumentOf: From<Instrument, Compiled<Song["instruments"][number]>> = (node) => {
  const source: Compiled<SourceOf> = Match.value(node.source).pipe(
    Match.discriminatorsExhaustive("$type")({
      MultiSample: (multi) => samplesOf(multi.zones),
      SingleSample: (single) => samplesOf([single]),
      PluginInstrument: (plugin): Compiled<SourceOf> => ({
        value: pluginUseOf(plugin.use).value,
        problems: [],
      }),
    }),
  );
  return { value: { name: node.name, source: source.value }, problems: source.problems };
};
