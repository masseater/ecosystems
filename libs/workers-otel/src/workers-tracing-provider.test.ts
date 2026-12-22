import type { WorkerProps } from "@alchemy.run/cloudflare/Workers/Worker";
import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { Option, pipe } from "effect";
import { boolean, constant, constantFrom, double, oneof, record } from "fast-check";

import { COMPATIBILITY_DATE } from "#/config/index.ts";

import { traced } from "./workers-tracing-alchemy.ts";

type TracingOptions = NonNullable<Parameters<typeof traced<never>>[0]>;

/** @hime5 workers-otel.test.workers-tracing-provider.runs */
const RUNS = 100;

/** @hime5 workers-otel.test.workers-tracing-provider.one */
const ONE = 1;

/** @hime5 workers-otel.test.workers-tracing-provider.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [ONE];

/** @hime5 workers-otel.test.workers-tracing-provider.authority */
const AUTHORITY =
  "masseater/masseater.dev#2310 Section 1 and masseater/masseater.dev#2281 Section 4";

/** @hime5 workers-otel.test.workers-tracing-provider.min-compat-date */
const MIN_COMPAT_DATE = "2026-04-01";

/** @hime5 workers-otel.test.workers-tracing-provider.field-check */
interface FieldCheck {
  readonly observations: readonly Observation[];
  readonly checkpoint: string;
  readonly law: string;
  readonly expected: unknown;
}

/** @hime5 workers-otel.test.workers-tracing-provider.plan */
interface PropsPlan {
  readonly date: Option.Option<string>;
  readonly isVersion: boolean;
  readonly tracesOptOut: boolean;
  readonly ownInvocationLogs: Option.Option<boolean>;
  readonly ownTracePersist: Option.Option<boolean>;
  readonly optionTracePersist: Option.Option<boolean>;
  readonly ownIssuesEnabled: Option.Option<boolean>;
  readonly traceSampleRate: Option.Option<number>;
  readonly logSampleRate: Option.Option<number>;
}

/** @hime5 workers-otel.test.workers-tracing-provider.opt-bool-arb */
const optBoolArb = oneof(
  constant(Option.none<boolean>()),
  boolean().map((value) => Option.some(value)),
);

/** @hime5 workers-otel.test.workers-tracing-provider.opt-rate-arb */
const optRateArb = oneof(
  constant(Option.none<number>()),
  double({ min: 0, max: 1, noNaN: true, noDefaultInfinity: true }).map((value) =>
    Option.some(value),
  ),
);

/** @hime5 workers-otel.test.workers-tracing-provider.date-arb */
const dateArb = oneof(
  constant(Option.none<string>()),
  constantFrom("2025-01-01", "2026-01-01", "2026-12-01").map((value) => Option.some(value)),
);

/** @hime5 workers-otel.test.workers-tracing-provider.props-arb */
const propsArb = record({
  date: dateArb,
  isVersion: boolean(),
  tracesOptOut: boolean(),
  ownInvocationLogs: optBoolArb,
  ownTracePersist: optBoolArb,
  optionTracePersist: optBoolArb,
  ownIssuesEnabled: optBoolArb,
  traceSampleRate: optRateArb,
  logSampleRate: optRateArb,
});

const observedAt = (observations: readonly Observation[], checkpoint: string): unknown => {
  for (const entry of observations) {
    if (entry.checkpoint === checkpoint) {
      return entry.value;
    }
  }
  return { missingCheckpoint: checkpoint };
};

const checkField = ({ observations, checkpoint, law, expected }: FieldCheck): Verdict =>
  differs(checkpoint, law, observedAt(observations, checkpoint), expected) ?? pass;

const effectiveDate = (date: Option.Option<string>): string =>
  Option.match(date, {
    onNone: () => MIN_COMPAT_DATE,
    onSome: (value) => {
      if (value > MIN_COMPAT_DATE) {
        return value;
      }
      return MIN_COMPAT_DATE;
    },
  });

const tracePropOf = (
  plan: PropsPlan,
): Readonly<{ traces?: Readonly<{ enabled?: boolean; persist?: boolean }> }> => {
  if (plan.tracesOptOut) {
    return { traces: { enabled: false } };
  }
  return Option.match(plan.ownTracePersist, {
    onNone: () => ({}),
    onSome: (persist) => ({ traces: { persist } }),
  });
};

const versionPropOf = (
  isVersion: boolean,
): Readonly<{ version?: Readonly<{ parent: string }> }> => {
  if (isVersion) {
    return { version: { parent: "site" } };
  }
  return {};
};

const buildProps = (plan: PropsPlan): WorkerProps => ({
  ...versionPropOf(plan.isVersion),
  ...Option.match(plan.date, {
    onNone: () => ({}),
    onSome: (date) => ({ compatibility: { date } }),
  }),
  observability: {
    ...Option.match(plan.ownIssuesEnabled, {
      onNone: () => ({}),
      onSome: (enabled) => ({ issues: { enabled } }),
    }),
    ...Option.match(plan.ownInvocationLogs, {
      onNone: () => ({}),
      onSome: (invocationLogs) => ({ logs: { enabled: true, invocationLogs } }),
    }),
    ...tracePropOf(plan),
  },
});

const buildOptions = (plan: PropsPlan): TracingOptions => ({
  ...Option.match(plan.optionTracePersist, {
    onNone: () => ({}),
    onSome: (tracePersist) => ({ tracePersist }),
  }),
  ...Option.match(plan.traceSampleRate, {
    onNone: () => ({}),
    onSome: (traceSampleRate) => ({ traceSampleRate }),
  }),
  ...Option.match(plan.logSampleRate, {
    onNone: () => ({}),
    onSome: (logSampleRate) => ({ logSampleRate }),
  }),
});

const summarizeTraced = (
  out: WorkerProps,
  obs: Option.Option<NonNullable<WorkerProps["observability"]>>,
  issuesEnabled: boolean,
): unknown => {
  const logs = pipe(
    obs,
    Option.flatMapNullishOr((entry) => entry.logs),
  );
  const traces = pipe(
    obs,
    Option.flatMapNullishOr((entry) => entry.traces),
  );
  const compatDate = pipe(
    Option.fromUndefinedOr(out.compatibility),
    Option.flatMapNullishOr((compat) => compat.date),
    Option.getOrElse(() => ""),
  );
  return {
    kind: "traced",
    dateAtLeastFloor: compatDate >= COMPATIBILITY_DATE,
    invocationLogs: pipe(
      logs,
      Option.map((logEntry) => logEntry.invocationLogs),
      Option.getOrElse(() => false),
    ),
    tracePersist: pipe(
      traces,
      Option.map((traceEntry) => traceEntry.persist),
      Option.getOrElse(() => false),
    ),
    issuesEnabled,
    hasDestinations: pipe(
      traces,
      Option.flatMapNullishOr((traceEntry) => traceEntry.destinations),
      Option.isSome,
    ),
    traceRate: pipe(
      traces,
      Option.flatMapNullishOr((traceEntry) => traceEntry.headSamplingRate),
      Option.getOrElse(() => -ONE),
    ),
    logRate: pipe(
      logs,
      Option.flatMapNullishOr((logEntry) => logEntry.headSamplingRate),
      Option.getOrElse(() => -ONE),
    ),
  };
};

const summarizeOutput = (plan: PropsPlan, props: WorkerProps, out: WorkerProps): unknown => {
  if (plan.isVersion) {
    if (out === props) {
      return { kind: "version" };
    }
    return { kind: "mutated" };
  }
  const obs = Option.fromUndefinedOr(out.observability);
  const issuesEnabled = pipe(
    obs,
    Option.flatMapNullishOr((entry) => entry.issues),
    Option.map((issues) => issues.enabled),
    Option.getOrElse(() => false),
  );
  if (plan.tracesOptOut) {
    return { kind: "opt-out", issuesEnabled };
  }
  return summarizeTraced(out, obs, issuesEnabled);
};

oracleProperty({
  id: "workers-otel.workers-tracing-alchemy.traced",
  owns: ["src/workers-tracing-alchemy.ts#traced"],
  law: {
    statement:
      "traced leaves child versions unchanged, enables issues on opt-out Workers, defaults logs.invocationLogs to false, honors tracePersist/worker persist, omits destinations when none are provided, and floors compatibility.date.",
    authority: AUTHORITY,
    limits: "WorkerProps observability and compatibility normalization.",
  },
  histories: {
    arbitrary: propsArb,
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => {
    if (plan.isVersion) {
      return { kind: "version" };
    }
    const issuesEnabled = Option.getOrElse(plan.ownIssuesEnabled, () => true);
    if (plan.tracesOptOut) {
      return { kind: "opt-out", issuesEnabled };
    }
    return {
      kind: "traced",
      dateAtLeastFloor: effectiveDate(plan.date) >= MIN_COMPAT_DATE,
      invocationLogs: Option.getOrElse(plan.ownInvocationLogs, () => false),
      tracePersist: pipe(
        plan.ownTracePersist,
        Option.orElse(() => plan.optionTracePersist),
        Option.getOrElse(() => true),
      ),
      issuesEnabled,
      hasDestinations: false,
      traceRate: Option.getOrElse(plan.traceSampleRate, () => -ONE),
      logRate: Option.getOrElse(plan.logSampleRate, () => -ONE),
    };
  },
  driver: (plan, observe) => {
    const props = buildProps(plan);
    const out = traced(buildOptions(plan))(props);
    observe("summary", summarizeOutput(plan, props, out));
  },
  check: (_plan, observations, expected) =>
    checkField({
      observations,
      checkpoint: "summary",
      law: "traced output satisfies observability laws",
      expected,
    }),
});
