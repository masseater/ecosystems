import type { Profiler, Runtime } from "node:inspector";

import { Array as Arr, Effect, Number as Num, Predicate, Record as Rec, pipe } from "effect";
import type { OtlpResource } from "effect/observability";

import { dictionaryOf } from "./profile-dictionary.ts";
import type { Dictionary, ProfileDictionary } from "./profile-dictionary.ts";
import { spansAt } from "./span-timeline.ts";
import type { TimelineWindow } from "./span-timeline.ts";

/** @hime5 node-repo.process-profile.scope-name */
const SCOPE_NAME = "@r_masseater/node-repo/process-profile";

/** @hime5 node-repo.process-profile.root-function */
const ROOT_FUNCTION = "(root)";

/** @hime5 node-repo.process-profile.sample-type */
const SAMPLE_TYPE = "wall";

/** @hime5 node-repo.process-profile.sample-unit */
const SAMPLE_UNIT = "nanoseconds";

/** @hime5 node-repo.process-profile.nanos-per-micro */
const NANOS_PER_MICRO = 1000;

/** @hime5 node-repo.process-profile.micros-per-milli */
const MICROS_PER_MILLI = 1000;

/** @hime5 node-repo.process-profile.no-duration */
const NO_DURATION = 0;

/** @hime5 node-repo.process-profile.following-sample */
const FOLLOWING_SAMPLE = 1;

/**
 * @hime5 node-repo.process-profile.clock
 * @internal
 */
export interface ProfileClock {
  readonly perfOfMicros: (micros: number) => number;
  readonly unixMillisOfPerf: (perf: number) => number;
}

/**
 * @hime5 node-repo.process-profile.profile-input
 * @internal
 */
export interface ProfileInput {
  readonly profile: Profiler.Profile;
  readonly window: TimelineWindow;
  readonly clock: ProfileClock;
  readonly resource: OtlpResource.Resource;
  readonly profileId: string;
  readonly periodMicros: number;
}

/**
 * @hime5 node-repo.process-profile.value-type
 * @internal
 */
export interface ValueType {
  readonly typeStrindex: number;
  readonly unitStrindex: number;
}

/**
 * @hime5 node-repo.process-profile.sample
 * @internal
 */
export interface Sample {
  readonly stackIndex: number;
  readonly linkIndex: number;
  readonly values: readonly string[];
}

/**
 * @hime5 node-repo.process-profile.profile
 * @internal
 */
export interface Profile {
  readonly sampleType: ValueType;
  readonly samples: readonly Sample[];
  readonly timeUnixNano: string;
  readonly durationNano: string;
  readonly periodType: ValueType;
  readonly period: string;
  readonly profileId: string;
}

/**
 * @hime5 node-repo.process-profile.profiles-request
 * @internal
 */
export interface ProfilesRequest {
  readonly resourceProfiles: readonly {
    readonly resource: OtlpResource.Resource;
    readonly scopeProfiles: readonly {
      readonly scope: { readonly name: string };
      readonly profiles: readonly Profile[];
    }[];
  }[];
  readonly dictionary: Dictionary;
}

/** @hime5 node-repo.process-profile.sample-total */
interface SampleTotal {
  readonly stackIndex: number;
  readonly linkIndex: number;
  readonly nanos: number;
}

/**
 * @hime5 node-repo.process-profile.system-clock
 * @internal
 */
export const systemClock = Effect.sync((): ProfileClock => {
  const offsetMicros =
    Number(process.hrtime.bigint() / BigInt(NANOS_PER_MICRO)) -
    performance.now() * MICROS_PER_MILLI;
  return {
    perfOfMicros: (micros) => (micros - offsetMicros) / MICROS_PER_MILLI,
    unixMillisOfPerf: (perf) => performance.timeOrigin + perf,
  };
});

const childLinks = (node: Profiler.ProfileNode): (readonly [number, number])[] =>
  pipe(
    node.children ?? [],
    Arr.map((child) => [child, node.id] as const),
  );

const framesOf = (
  nodes: ReadonlyMap<number, Profiler.ProfileNode>,
  parents: ReadonlyMap<number, number>,
  leaf: number,
): Runtime.CallFrame[] => {
  const frames: Runtime.CallFrame[] = [];
  let id: number | undefined = leaf;
  while (!Predicate.isUndefined(id)) {
    const node = nodes.get(id);
    if (!Predicate.isUndefined(node) && node.callFrame.functionName !== ROOT_FUNCTION) {
      frames.push(node.callFrame);
    }
    id = parents.get(id);
  }
  return frames;
};

const stacksOf = (
  dictionary: ProfileDictionary,
  profile: Profiler.Profile,
): ((leaf: number) => number) => {
  const nodes = new Map(
    pipe(
      profile.nodes,
      Arr.map((node) => [node.id, node] as const),
    ),
  );
  const parents = new Map(pipe(profile.nodes, Arr.flatMap(childLinks)));
  return (leaf) => dictionary.stack(leaf, () => framesOf(nodes, parents, leaf));
};

const sampleTimes = (profile: Profiler.Profile): number[] =>
  pipe(
    profile.timeDeltas ?? [],
    Arr.scan(profile.startTime, (time, delta) => time + delta),
    Arr.tailNonEmpty,
  );

const followingTimes = (times: readonly number[], end: number): number[] =>
  pipe(times, Arr.drop(FOLLOWING_SAMPLE), Arr.append(end));

const durationsOf = (times: readonly number[], end: number): number[] =>
  Arr.zipWith(times, followingTimes(times, end), (time, next) =>
    Math.max(NO_DURATION, next - time),
  );

const keyOf = (total: SampleTotal): string =>
  `${String(total.stackIndex)}/${String(total.linkIndex)}`;

const merged = (group: Arr.NonEmptyReadonlyArray<SampleTotal>): SampleTotal => ({
  ...Arr.headNonEmpty(group),
  nanos: pipe(
    group,
    Arr.map((total) => total.nanos),
    Num.sumAll,
  ),
});

const totalsOf = (dictionary: ProfileDictionary, input: ProfileInput): SampleTotal[] => {
  const times = sampleTimes(input.profile);
  const spans = spansAt(input.window, pipe(times, Arr.map(input.clock.perfOfMicros)));
  const durations = durationsOf(times, input.profile.endTime);
  const stackOf = stacksOf(dictionary, input.profile);
  return pipe(
    input.profile.samples ?? [],
    Arr.map((leaf, index) => ({
      stackIndex: stackOf(leaf),
      linkIndex: dictionary.link(spans[index]),
      nanos: (durations[index] ?? NO_DURATION) * NANOS_PER_MICRO,
    })),
    Arr.groupBy(keyOf),
    Rec.values,
    Arr.map(merged),
  );
};

const samplesOf = (totals: readonly SampleTotal[]): Sample[] =>
  pipe(
    totals,
    Arr.map(({ stackIndex, linkIndex, nanos }) => ({
      stackIndex,
      linkIndex,
      values: [String(Math.round(nanos))],
    })),
  );

const nanosOfMillis = (millis: number): string =>
  String(BigInt(Math.round(millis * MICROS_PER_MILLI)) * BigInt(NANOS_PER_MICRO));

const profileOf = (
  dictionary: ProfileDictionary,
  input: ProfileInput,
  samples: readonly Sample[],
): Profile => {
  const valueType = {
    typeStrindex: dictionary.text(SAMPLE_TYPE),
    unitStrindex: dictionary.text(SAMPLE_UNIT),
  };
  const { startTime, endTime } = input.profile;
  return {
    sampleType: valueType,
    samples,
    timeUnixNano: nanosOfMillis(input.clock.unixMillisOfPerf(input.clock.perfOfMicros(startTime))),
    durationNano: String(Math.round((endTime - startTime) * NANOS_PER_MICRO)),
    periodType: valueType,
    period: String(input.periodMicros * NANOS_PER_MICRO),
    profileId: input.profileId,
  };
};

/** @internal */
export const profilesRequest = (input: ProfileInput): ProfilesRequest => {
  const dictionary = dictionaryOf();
  const profile = profileOf(dictionary, input, samplesOf(totalsOf(dictionary, input)));
  return {
    resourceProfiles: [
      {
        resource: input.resource,
        scopeProfiles: [{ scope: { name: SCOPE_NAME }, profiles: [profile] }],
      },
    ],
    dictionary: dictionary.tables(),
  };
};
