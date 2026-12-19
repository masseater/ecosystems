import type { Profiler, Runtime } from "node:inspector";

import { describe, expect, it } from "@effect/vitest";
import { Array as Arr, Option, String as Str, Tracer, pipe } from "effect";

import { profilesRequest } from "./otlp-profile.ts";
import type { ProfileClock, ProfilesRequest } from "./otlp-profile.ts";
import type { TimelineWindow } from "./span-timeline.ts";

/** @hime5 node-repo.test.otlp-profile.trace-id */
const TRACE_ID = "11111111111111111111111111111111";

/** @hime5 node-repo.test.otlp-profile.span-id */
const SPAN_ID = "2222222222222222";

/** @hime5 node-repo.test.otlp-profile.unix-origin */
const UNIX_ORIGIN = 1_700_000_000_000;

/** @hime5 node-repo.test.otlp-profile.micros-per-milli */
const MICROS_PER_MILLI = 1000;

/** @hime5 node-repo.test.otlp-profile.tick */
const TICK = 1000;

/** @hime5 node-repo.test.otlp-profile.root-node */
const ROOT_NODE = 1;

/** @hime5 node-repo.test.otlp-profile.main-node */
const MAIN_NODE = 2;

/** @hime5 node-repo.test.otlp-profile.leaf-node */
const LEAF_NODE = 3;

/** @hime5 node-repo.test.otlp-profile.idle-node */
const IDLE_NODE = 4;

/** @hime5 node-repo.test.otlp-profile.no-span */
const NO_SPAN = Option.getOrUndefined(Option.none<Tracer.AnySpan>());

/** @hime5 node-repo.test.otlp-profile.frame */
const FRAME: Runtime.CallFrame = {
  functionName: "",
  scriptId: "1",
  url: "file:///work/main.js",
  lineNumber: -1,
  columnNumber: 4,
};

/** @hime5 node-repo.test.otlp-profile.profile */
const PROFILE: Profiler.Profile = {
  nodes: [
    {
      id: ROOT_NODE,
      callFrame: { ...FRAME, functionName: "(root)" },
      children: [MAIN_NODE, IDLE_NODE],
    },
    {
      id: MAIN_NODE,
      callFrame: { ...FRAME, functionName: "main", lineNumber: 9 },
      children: [LEAF_NODE],
    },
    { id: LEAF_NODE, callFrame: { ...FRAME, functionName: "leaf", lineNumber: 19 } },
    { id: IDLE_NODE, callFrame: { ...FRAME, functionName: "(idle)" } },
  ],
  startTime: 0,
  endTime: 4000,
  samples: [LEAF_NODE, LEAF_NODE, IDLE_NODE],
  timeDeltas: [TICK, TICK, TICK],
};

/** @hime5 node-repo.test.otlp-profile.window */
const WINDOW: TimelineWindow = {
  origin: 0,
  initial: NO_SPAN,
  changes: [
    { bucket: 0, span: Tracer.externalSpan({ traceId: TRACE_ID, spanId: SPAN_ID }) },
    { bucket: 2, span: NO_SPAN },
  ],
};

/** @hime5 node-repo.test.otlp-profile.clock */
const CLOCK: ProfileClock = {
  perfOfMicros: (micros) => micros / MICROS_PER_MILLI,
  unixMillisOfPerf: (perf) => UNIX_ORIGIN + perf,
};

type Dictionary = ProfilesRequest["dictionary"];

const request = (): ProfilesRequest =>
  profilesRequest({
    profile: PROFILE,
    window: WINDOW,
    clock: CLOCK,
    resource: { attributes: [], droppedAttributesCount: 0 },
    profileId: "33333333333333333333333333333333",
    periodMicros: 10_000,
  });

const nameAt = (dictionary: Dictionary, location: number): string =>
  pipe(
    Arr.get(dictionary.locationTable, location),
    Option.flatMap(({ lines }) => Arr.head(lines)),
    Option.flatMap(({ functionIndex }) => Arr.get(dictionary.functionTable, functionIndex)),
    Option.flatMap(({ nameStrindex }) => Arr.get(dictionary.stringTable, nameStrindex)),
    Option.getOrElse(() => "?"),
  );

const stackAt = (dictionary: Dictionary, stackIndex: number): string =>
  pipe(
    Arr.get(dictionary.stackTable, stackIndex),
    Option.map(({ locationIndices }) =>
      pipe(
        locationIndices,
        Arr.map((location) => nameAt(dictionary, location)),
        Arr.join("<"),
      ),
    ),
    Option.getOrElse(() => "?"),
  );

const spanAt = (dictionary: Dictionary, linkIndex: number): string =>
  pipe(
    Arr.get(dictionary.linkTable, linkIndex),
    Option.map(({ spanId }) => spanId),
    Option.filter(Str.isNonEmpty),
    Option.getOrElse(() => "-"),
  );

const profilesOf = (
  sent: ProfilesRequest,
): ProfilesRequest["resourceProfiles"][number]["scopeProfiles"][number]["profiles"] =>
  pipe(
    sent.resourceProfiles,
    Arr.flatMap(({ scopeProfiles }) => scopeProfiles),
    Arr.flatMap(({ profiles }) => profiles),
  );

const decoded = (sent: ProfilesRequest): string[] =>
  pipe(
    profilesOf(sent),
    Arr.flatMap(({ samples }) => samples),
    Arr.map(({ stackIndex, linkIndex, values }) =>
      pipe(
        [stackAt(sent.dictionary, stackIndex), spanAt(sent.dictionary, linkIndex), ...values],
        Arr.join(" "),
      ),
    ),
  );

describe("profilesRequest", () => {
  it("links each sample to the span that ran at its time, leaf frame first", () => {
    expect(decoded(request())).toStrictEqual([
      `leaf<main ${SPAN_ID} 1000000`,
      "leaf<main - 1000000",
      "(idle) - 1000000",
    ]);
  });

  it("puts the zero entry first in every table", () => {
    const { dictionary } = request();

    expect([
      Arr.head(dictionary.stringTable),
      Arr.head(dictionary.functionTable),
      Arr.head(dictionary.locationTable),
      Arr.head(dictionary.stackTable),
      Arr.head(dictionary.linkTable),
      Arr.head(dictionary.mappingTable),
      Arr.head(dictionary.attributeTable),
    ]).toStrictEqual([
      Option.some(""),
      Option.some({ nameStrindex: 0, filenameStrindex: 0, startLine: 0 }),
      Option.some({ lines: [] }),
      Option.some({ locationIndices: [] }),
      Option.some({ traceId: "", spanId: "" }),
      Option.some({}),
      Option.some({}),
    ]);
  });

  it("dates the profile by the wall clock at its start", () => {
    const profiles = profilesOf(request());
    const dates = pipe(
      profiles,
      Arr.map(({ timeUnixNano, durationNano }) => [timeUnixNano, durationNano]),
    );

    expect(dates).toStrictEqual([["1700000000000000000", "4000000"]]);
  });
});
