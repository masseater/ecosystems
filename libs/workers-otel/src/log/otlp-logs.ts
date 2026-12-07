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

/**
 * Lowest OTLP severity number in the ERROR range, from which a received log is printed as an error.
 * @hime5 workers-otel.otlp-logs.error-severity
 */
const ERROR_SEVERITY = 17;

/**
 * Lowest OTLP severity number in the WARN range, from which a received log is printed as a warning.
 * @hime5 workers-otel.otlp-logs.warn-severity
 */
const WARN_SEVERITY = 13;

/**
 * Shape of one OTLP log entry as sent in JSON, with its timestamps, severity, body, attributes and
 * trace context.
 */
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

/** OTLP log entries grouped under the instrumentation scope that emitted them. */
const ScopeLogs = Schema.Struct({
  scope: Schema.optional(Scope),
  logRecords: Schema.Array(LogRecord),
});

/** OTLP log entries grouped under the resource, such as a service, that produced them. */
const ResourceLogs = Schema.Struct({
  resource: Schema.optional(Resource),
  scopeLogs: Schema.Array(ScopeLogs),
});

/** Body of an OTLP/HTTP JSON export request for logs, accepted by the collector endpoint. */
export const LogsRequest = Schema.Struct({ resourceLogs: Schema.Array(ResourceLogs) });

/** One log entry flattened with the service and scope it came from, ready to be printed. */
type ReceivedLog = Readonly<{
  service: unknown;
  scope: string | undefined;
  record: typeof LogRecord.Type;
}>;

/** Maps an OTLP severity number to the Effect log level it is printed with. */
const levelOf = (severity: number): LogLevel.Severity => {
  if (severity >= ERROR_SEVERITY) {
    return "Error";
  }
  if (severity >= WARN_SEVERITY) {
    return "Warn";
  }
  return "Info";
};

/** Picks the printing level of an entry, treating one without severity as info. */
const levelOfRecord = ({ severityNumber }: typeof LogRecord.Type): LogLevel.Severity =>
  pipe(
    Option.fromUndefinedOr(severityNumber),
    Option.map(levelOf),
    Option.getOrElse((): LogLevel.Severity => "Info"),
  );

/** Flattens the scopes of one resource into entries that each carry their service and scope. */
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

/** Unwraps an OTLP any-value body into a plain value, or nothing when the entry has none. */
const bodyText = (body: typeof AnyValue.Type | undefined): unknown =>
  pipe(Option.fromUndefinedOr(body), Option.map(valueOf), Option.getOrUndefined);

/** Prints one received entry through Effect logging with its OTLP fields as annotations. */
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

/**
 * Prints every entry of an export request in order, so exported logs show up in test or worker
 * output.
 */
export const logLogsRequest = ({ resourceLogs }: typeof LogsRequest.Type): Effect.Effect<void> =>
  Effect.forEach(pipe(resourceLogs, Arr.flatMap(logsOf)), logRecord, {
    concurrency: 1,
    discard: true,
  });

/** Keeps only the resources of an export request that belong to one service. */
export const logsRequestOf =
  (service: string) =>
  ({ resourceLogs }: typeof LogsRequest.Type): typeof LogsRequest.Type => ({
    resourceLogs: pipe(
      resourceLogs,
      Arr.filter(({ resource }) => serviceOf(resource) === service),
    ),
  });

/** Counts the entries in an export request across all resources and scopes. */
export const logCount = ({ resourceLogs }: typeof LogsRequest.Type): number =>
  pipe(
    resourceLogs,
    Arr.flatMap(({ scopeLogs }) => scopeLogs),
    Arr.flatMap(({ logRecords }) => logRecords),
    Arr.length,
  );
