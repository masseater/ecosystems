import { browserLogs } from "@r_masseater/workers-otel/workers-tracing/browser-logs";
import { Array, Effect, Predicate, Schema, pipe } from "effect";
import { expect, test, vi } from "vite-plus/test";

/** @hime5 workers-otel.test.workers-tracing-browser-logs.service Service name the receiver accepts browser logs for. */
const SERVICE = "todo-web";

/** @hime5 workers-otel.test.workers-tracing-browser-logs.url-path Endpoint URL the browser posts OTLP logs to. */
const URL_PATH = "https://app.example/_otlp/v1/logs";

/** @hime5 workers-otel.test.workers-tracing-browser-logs.origin Origin of the app whose pages may send logs. */
const ORIGIN = "https://app.example";

/** @hime5 workers-otel.test.workers-tracing-browser-logs.accepted Status answered when logs are taken in. */
const ACCEPTED = 202;

/** @hime5 workers-otel.test.workers-tracing-browser-logs.rejected Status answered for a body that is not OTLP JSON. */
const REJECTED = 400;

/** @hime5 workers-otel.test.workers-tracing-browser-logs.too-large Status answered when a request carries too many records. */
const TOO_LARGE = 413;

/** @hime5 workers-otel.test.workers-tracing-browser-logs.forbidden Status answered for a request from another origin. */
const FORBIDDEN = 403;

/** @hime5 workers-otel.test.workers-tracing-browser-logs.many Record count above the receiver's per-request limit. */
const MANY = 300;

/** @hime5 workers-otel.test.workers-tracing-browser-logs.info OTLP severity number of an informational record. */
const INFO = 9;

/** @hime5 workers-otel.test.workers-tracing-browser-logs.error OTLP severity number of an error record. */
const ERROR = 17;

const receive = browserLogs({ service: SERVICE });

const encodeJson = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

const record = (eventName: string, severityNumber: number): Readonly<Record<string, unknown>> => ({
  timeUnixNano: "1",
  severityNumber,
  eventName,
  body: { stringValue: eventName },
  traceId: "0af7651916cd43dd8448eb211c80319c",
  spanId: "b7ad6b7169203331",
  attributes: [{ key: "browser.web_vital.value", value: { doubleValue: 1.5 } }],
});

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

const post = (headers: Readonly<Record<string, string>>, body: string): Request =>
  new Request(URL_PATH, { method: "POST", headers, body });

const logs = (
  service: string,
  records: readonly Readonly<Record<string, unknown>>[],
): Effect.Effect<Request> =>
  logsText(service, records).pipe(Effect.map((text) => post({ origin: ORIGIN }, text)));

const isLogLine = (line: unknown): boolean =>
  Predicate.hasProperty(line, "message") && line.message === "otlp.log";

const lines = (calls: readonly (readonly unknown[])[]): readonly unknown[] =>
  pipe(calls, Array.flatten, Array.filter(isLogLine));

interface Received {
  readonly status: number;
  readonly info: readonly unknown[];
  readonly error: readonly unknown[];
}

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
