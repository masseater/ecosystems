import { PACKAGE_JSON_FILE } from "@r_masseater/kestrion";
import { Array as Arr, Effect, Option, Record as Rec, Schema, pipe } from "effect";
import semver from "semver";

import type { Problem, RuleName } from "#/shared/lib/problem.ts";
import { RepositoryFiles } from "#/shared/lib/repository-files.ts";
import { positionOf } from "#/shared/lib/text-position.ts";

import { SOURCE_GRAMMAR, describeSource, parseSource } from "./upstream-source.ts";
import type { UpstreamSource } from "./upstream-source.ts";

const RULE: RuleName = "upstream-record";
const EXCLUDED = [":(exclude,attr:linguist-vendored)", ":(exclude,attr:linguist-generated)"];
const NOT_FOUND = -1;
const READ_CONCURRENCY = 16;

/** @internal */
export const VERDICTS = ["adopted", "skipped", "changed"] as const;

const Entry = Schema.Struct({
  reviewed: Schema.String,
  verdict: Schema.Literals(VERDICTS),
  reason: Schema.String.check(Schema.isNonEmpty()),
});

const Manifest = Schema.Struct({
  upstream: Schema.optional(Schema.Record(Schema.String, Schema.Unknown)),
});

const decodeManifest = Schema.decodeUnknownOption(Schema.fromJsonString(Manifest));
const decodeEntry = Schema.decodeUnknownOption(Entry);

const REASON =
  "A workspace that reimplements something records its upstream so that msch-upstream can tell when the upstream moves on without a decision.";
const SHAPE = `Write \`"<source>": { "reviewed": "<version>", "verdict": ${VERDICTS.map((verdict) => `"${verdict}"`).join(" | ")}, "reason": "<why>" }\``;

/** @internal */
export interface UpstreamRecord {
  readonly file: string;
  readonly line: number;
  readonly key: string;
  readonly source: UpstreamSource;
  readonly reviewed: string;
}

/** @internal */
export interface UpstreamRecords {
  readonly records: readonly UpstreamRecord[];
  readonly problems: readonly Problem[];
}

interface Found {
  readonly record: Option.Option<UpstreamRecord>;
  readonly problem: Option.Option<Problem>;
}

const placeOf = (source: string, key: string): Pick<Problem, "line" | "column"> => {
  const section = source.indexOf('"upstream"');
  const index = source.indexOf(JSON.stringify(key), Math.max(section, 0));
  return positionOf(source)(index === NOT_FOUND ? Math.max(section, 0) : index);
};

const problemOf = (file: string, source: string, key: string, message: string): Found => ({
  record: Option.none(),
  problem: Option.some({ file, ...placeOf(source, key), rule: RULE, message }),
});

const foundFrom = (file: string, source: string, key: string, value: unknown): Found => {
  const upstream = parseSource(key);
  if (Option.isNone(upstream)) {
    return problemOf(
      file,
      source,
      key,
      `The upstream \`${key}\` is not a source msch-upstream can look up. ${REASON} Write ${SOURCE_GRAMMAR}.`,
    );
  }
  const entry = decodeEntry(value);
  if (Option.isNone(entry)) {
    return problemOf(
      file,
      source,
      key,
      `The record of the upstream \`${describeSource(upstream.value)}\` is incomplete. ${REASON} ${SHAPE}.`,
    );
  }
  if (semver.valid(entry.value.reviewed) !== entry.value.reviewed) {
    return problemOf(
      file,
      source,
      key,
      `\`reviewed\` of the upstream \`${key}\` is \`${entry.value.reviewed}\`, which is not a plain version such as \`1.7.12\`. Write the last upstream version whose changes were decided on, without a \`v\`.`,
    );
  }
  return {
    record: Option.some({
      file,
      ...placeOf(source, key),
      key,
      source: upstream.value,
      reviewed: entry.value.reviewed,
    }),
    problem: Option.none(),
  };
};

const foundIn = (file: string, source: string): readonly Found[] =>
  pipe(
    decodeManifest(source),
    Option.flatMap(({ upstream }) => Option.fromUndefinedOr(upstream)),
    Option.map(Rec.toEntries),
    Option.getOrElse((): readonly (readonly [string, unknown])[] => []),
    Arr.map(([key, value]) => foundFrom(file, source, key, value)),
  );

/** @internal */
export const upstreamRecords = Effect.fn("upstreamRecords")(function* upstreamRecords(
  root: string,
) {
  const files = yield* RepositoryFiles;
  const names = yield* files.matchingFiles(root, [`:(glob)**/${PACKAGE_JSON_FILE}`, ...EXCLUDED]);
  const found = yield* Effect.forEach(
    names,
    (name) => {
      const file = files.join(root, name);
      return files.readFile(file).pipe(
        Effect.map(
          Option.match({
            onNone: (): readonly Found[] => [],
            onSome: (source) => foundIn(file, source),
          }),
        ),
      );
    },
    { concurrency: READ_CONCURRENCY },
  );
  const all = Arr.flatten(found);
  const upstreams: UpstreamRecords = {
    records: Arr.flatMap(all, ({ record }) => Option.toArray(record)),
    problems: Arr.flatMap(all, ({ problem }) => Option.toArray(problem)),
  };
  return upstreams;
});
