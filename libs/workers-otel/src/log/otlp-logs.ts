import { Array as Arr, Effect, Option, Schema, pipe } from "effect";
import type { LogLevel } from "effect";

import {
  AnyValue,
  Attributes,
  Resource,
  Scope,
  UnixNano,
  flatten,
  scopeNameOf,
  serviceOf,
  valueOf,
} from "#/otlp.ts";

/** @hime5 workers-otel.otlp-logs.error-severity */
const ERROR_SEVERITY = 17;

/** @hime5 workers-otel.otlp-logs.warn-severity */
const WARN_SEVERITY = 13;

/** @hime5 workers-otel.otlp-logs.log-record */
const LogRecord = Schema.Struct({
  timeUnixNano: Schema.optional(UnixNano),
  observedTimeUnixNano: Schema.optional(UnixNano),
  severityNumber: Schema.optional(Schema.Finite),
  severityText: Schema.optional(Schema.String),
  eventName: Schema.optional(Schema.String),
  body: Schema.optional(AnyValue),
  attributes: Attributes,
  traceId: Schema.optional(Schema.String),
  spanId: Schema.optional(Schema.String),
});

/** @hime5 workers-otel.otlp-logs.scope-logs */
const ScopeLogs = Schema.Struct({
  scope: Schema.optional(Scope),
  logRecords: Schema.Array(LogRecord),
});

/** @hime5 workers-otel.otlp-logs.resource-logs */
const ResourceLogs = Schema.Struct({
  resource: Schema.optional(Resource),
  scopeLogs: Schema.Array(ScopeLogs),
});

/** @hime5 workers-otel.otlp-logs.logs-request */
export const LogsRequest = Schema.Struct({ resourceLogs: Schema.Array(ResourceLogs) });

/** @hime5 workers-otel.otlp-logs.received-log */
type ReceivedLog = Readonly<{
  service: unknown;
  scope: string | undefined;
  record: typeof LogRecord.Type;
}>;

const levelOf = (severity: number): LogLevel.Severity => {
  if (severity >= ERROR_SEVERITY) {
    return "Error";
  }
  if (severity >= WARN_SEVERITY) {
    return "Warn";
  }
  return "Info";
};

const levelOfRecord = ({ severityNumber }: typeof LogRecord.Type): LogLevel.Severity =>
  pipe(
    Option.fromUndefinedOr(severityNumber),
    Option.map(levelOf),
    Option.getOrElse((): LogLevel.Severity => "Info"),
  );

const logsOf = (resourceLogs: typeof ResourceLogs.Type): readonly ReceivedLog[] =>
  pipe(
    resourceLogs.scopeLogs,
    Arr.flatMap(({ scope, logRecords }) =>
      pipe(
        logRecords,
        Arr.map((record) => ({
          service: serviceOf(resourceLogs.resource),
          scope: scopeNameOf(scope),
          record,
        })),
      ),
    ),
  );

const bodyText = (body: typeof AnyValue.Type | undefined): unknown =>
  pipe(Option.fromUndefinedOr(body), Option.map(valueOf), Option.getOrUndefined);

const logRecord = ({ service, scope, record }: ReceivedLog): Effect.Effect<void> =>
  Effect.logWithLevel(levelOfRecord(record))("otlp.log").pipe(
    Effect.annotateLogs({
      service,
      scope,
      traceId: record.traceId,
      spanId: record.spanId,
      eventName: record.eventName,
      severityNumber: record.severityNumber,
      severityText: record.severityText,
      timeUnixNano: record.timeUnixNano ?? record.observedTimeUnixNano,
      body: bodyText(record.body),
      attributes: flatten(record.attributes),
    }),
  );

export const logLogsRequest = ({ resourceLogs }: typeof LogsRequest.Type): Effect.Effect<void> =>
  Effect.forEach(pipe(resourceLogs, Arr.flatMap(logsOf)), logRecord, {
    concurrency: 1,
    discard: true,
  });

export const logsRequestOf =
  (service: string) =>
  ({ resourceLogs }: typeof LogsRequest.Type): typeof LogsRequest.Type => ({
    resourceLogs: pipe(
      resourceLogs,
      Arr.filter(({ resource }) => serviceOf(resource) === service),
    ),
  });

export const logCount = ({ resourceLogs }: typeof LogsRequest.Type): number =>
  pipe(
    resourceLogs,
    Arr.flatMap(({ scopeLogs }) => scopeLogs),
    Arr.flatMap(({ logRecords }) => logRecords),
    Arr.length,
  );
