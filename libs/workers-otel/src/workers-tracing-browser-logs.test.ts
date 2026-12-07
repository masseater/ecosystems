import { browserLogs } from "@r_masseater/workers-otel/workers-tracing/browser-logs";
import { Array, Effect, Predicate, Schema, pipe } from "effect";
import { expect, test, vi } from "vite-plus/test";

/**
 * Service name the receiver accepts browser logs for.
 * @hime5 workers-otel.test.workers-tracing-browser-logs.service
 */
const SERVICE = "todo-web";

/**
 * Endpoint URL the browser posts OTLP logs to.
 * @hime5 workers-otel.test.workers-tracing-browser-logs.url-path
 */
const URL_PATH = "https://app.example/_otlp/v1/logs";

/**
 * Origin of the app whose pages may send logs.
 * @hime5 workers-otel.test.workers-tracing-browser-logs.origin
 */
const ORIGIN = "https://app.example";

/**
 * Status answered when logs are taken in.
 * @hime5 workers-otel.test.workers-tracing-browser-logs.accepted
 */
const ACCEPTED = 202;

/**
 * Status answered for a body that is not OTLP JSON.
 * @hime5 workers-otel.test.workers-tracing-browser-logs.rejected
 */
const REJECTED = 400;

/**
 * Status answered when a request carries too many records.
 * @hime5 workers-otel.test.workers-tracing-browser-logs.too-large
 */
const TOO_LARGE = 413;

/**
 * Status answered for a request from another origin.
 * @hime5 workers-otel.test.workers-tracing-browser-logs.forbidden
 */
const FORBIDDEN = 403;

/**
 * Record count above the receiver's per-request limit.
 * @hime5 workers-otel.test.workers-tracing-browser-logs.many
 */
const MANY = 300;

/**
 * OTLP severity number of an informational record.
 * @hime5 workers-otel.test.workers-tracing-browser-logs.info
 */
const INFO = 9;

/**
 * OTLP severity number of an error record.
 * @hime5 workers-otel.test.workers-tracing-browser-logs.error
 */
const ERROR = 17;

/** Receiver under test, set up for the test service. */
const receive = browserLogs({ service: SERVICE });

/** Encodes any value as a JSON string for request bodies. */
const encodeJson = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

/** One OTLP log record with a fixed trace, span and web vital attribute. */
const record = (eventName: string, severityNumber: number): Readonly<Record<string, unknown>> => ({
  timeUnixNano: "1",
  severityNumber,
  eventName,
  body: { stringValue: eventName },
  traceId: "0af7651916cd43dd8448eb211c80319c",
  spanId: "b7ad6b7169203331",
  attributes: [{ key: "browser.web_vital.value", value: { doubleValue: 1.5 } }],
});

/** OTLP JSON body holding the records under a resource named after the service. */
const logsText = (
  service: string,
  records: readonly Readonly<Record<string, unknown>>[],
): Effect.Effect<string> =>
  encodeJson({
    resourceLogs: [
      {
        resource: { attributes: [{ key: "service.name", value: { stringValue: service } }] },
        scopeLogs: [{ scope: { name: "web-vitals" }, logRecords: records }],
      },
    ],
  }).pipe(Effect.orDie);

/** POST request to the logs endpoint with the given headers and body. */
const post = (headers: Readonly<Record<string, string>>, body: string): Request =>
  new Request(URL_PATH, { method: "POST", headers, body });

/** POST request from the app's origin carrying the records for a service. */
const logs = (
  service: string,
  records: readonly Readonly<Record<string, unknown>>[],
): Effect.Effect<Request> =>
  logsText(service, records).pipe(Effect.map((text) => post({ origin: ORIGIN }, text)));

/** Recognizes a console call argument that is a forwarded OTLP log line. */
const isLogLine = (line: unknown): boolean =>
  Predicate.hasProperty(line, "message") && line.message === "otlp.log";

/** Forwarded OTLP log lines among the arguments of recorded console calls. */
const lines = (calls: readonly (readonly unknown[])[]): readonly unknown[] =>
  pipe(calls, Array.flatten, Array.filter(isLogLine));

/** What a request produced: its status and the log lines printed at info and error level. */
interface Received {
  readonly status: number;
  readonly info: readonly unknown[];
  readonly error: readonly unknown[];
}

/**
 * Sends a request to the receiver while capturing console output, and returns the status with the
 * forwarded log lines.
 */
const received = (request: Request): Effect.Effect<Received> =>
  Effect.gen(function* receiveOnce() {
    const info = vi.spyOn(console, "info").mockReturnValue();
    const error = vi.spyOn(console, "error").mockReturnValue();
    vi.spyOn(console, "warn").mockReturnValue();
    const { status } = yield* Effect.promise(() => receive(request));
    const result = { status, info: lines(info.mock.calls), error: lines(error.mock.calls) };
    vi.restoreAllMocks();
    return result;
  });

test("ブラウザーの OTLP の JSON のログを受け、1 件ずつ重要度に合ったレベルでログに出す", () =>
  Effect.gen(function* acceptsLogs() {
    const request = yield* logs(SERVICE, [
      record("browser.web_vital", INFO),
      record("exception", ERROR),
    ]);
    const result = yield* received(request);

    expect(result).toMatchObject({
      status: ACCEPTED,
      info: [
        {
          message: "otlp.log",
          annotations: {
            service: SERVICE,
            scope: "web-vitals",
            eventName: "browser.web_vital",
            traceId: "0af7651916cd43dd8448eb211c80319c",
            attributes: { "browser.web_vital.value": 1.5 },
          },
        },
      ],
      error: [{ annotations: { eventName: "exception", body: "exception" } }],
    });
  }).pipe(Effect.runPromise));

test("送ってきたクライアントの User-Agent と Cloudflare が判定したボットの種類をログに付ける", () =>
  Effect.gen(function* tagsClient() {
    const text = yield* logsText(SERVICE, [record("browser.web_vital", INFO)]);
    const request = post({ origin: ORIGIN, "user-agent": "meta-externalagent/1.1" }, text);
    Reflect.set(request, "cf", {
      verifiedBotCategory: "AI Crawler",
      asOrganization: "Meta Platforms Ireland Limited",
      country: "US",
      colo: "ATL",
    });
    const result = yield* received(request);

    expect(result.info).toMatchObject([
      {
        annotations: {
          "user_agent.original": "meta-externalagent/1.1",
          "cloudflare.verified_bot_category": "AI Crawler",
          "cloudflare.as_organization": "Meta Platforms Ireland Limited",
          "client.geo.country_iso_code": "US",
          "cloudflare.colo": "ATL",
        },
      },
    ]);
  }).pipe(Effect.runPromise));

test("ほかのサービスを名乗るログはログに出さない", () =>
  Effect.gen(function* dropsOthers() {
    const request = yield* logs("someone-else", [record("browser.web_vital", INFO)]);
    const result = yield* received(request);

    expect(result).toStrictEqual({ status: ACCEPTED, info: [], error: [] });
  }).pipe(Effect.runPromise));

test("OTLP でない本文・多すぎるログ・別のオリジンからの送信を断る", () =>
  Effect.gen(function* rejects() {
    const many = yield* logs(
      SERVICE,
      Array.makeBy(MANY, () => record("browser.resource_timing", INFO)),
    );
    const text = yield* logsText(SERVICE, [record("browser.web_vital", INFO)]);
    const results = yield* Effect.forEach(
      [post({ origin: ORIGIN }, "{"), many, post({ origin: "https://attacker.example" }, text)],
      received,
      { concurrency: 1 },
    );

    expect(
      pipe(
        results,
        Array.map(({ status }) => status),
      ),
    ).toStrictEqual([REJECTED, TOO_LARGE, FORBIDDEN]);
  }).pipe(Effect.runPromise));
