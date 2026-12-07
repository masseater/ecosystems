import { Effect, Schema } from "effect";
import { expect, test } from "vite-plus/test";

import { logsInFile, spansInFile } from "./vitest-otlp-collector-files.ts";

/**
 * Trace id of the exported span the collector file reader must keep.
 * @hime5 workers-otel.test.vitest-otlp-collector-files.trace-id
 */
const TRACE_ID = "5b8efff798038103d269b633813fc60c";

/**
 * Span id of the exported span the collector file reader must keep.
 * @hime5 workers-otel.test.vitest-otlp-collector-files.span-id
 */
const SPAN_ID = "eee19b7ec3c1b174";

/**
 * Tool call duration in the exported log, sent as a string integer and expected back as a number.
 * @hime5 workers-otel.test.vitest-otlp-collector-files.tool-millis
 */
const TOOL_MILLIS = 42;

/**
 * OTLP JSON trace export as a collector's file exporter writes it, with numeric kind and status
 * codes.
 * @hime5 workers-otel.test.vitest-otlp-collector-files.span-export
 */
const spanExport = {
  resourceSpans: [
    {
      resource: { attributes: [{ key: "service.name", value: { stringValue: "msch" } }] },
      scopeSpans: [
        {
          scope: { name: "lint" },
          spans: [
            {
              traceId: TRACE_ID,
              spanId: SPAN_ID,
              name: "lint.rule",
              kind: 1,
              status: { code: 2 },
              startTimeUnixNano: "1000",
              endTimeUnixNano: "3000",
              attributes: [{ key: "lint.rule.id", value: { stringValue: "heading" } }],
            },
          ],
        },
      ],
    },
  ],
};

/**
 * OTLP JSON log export of a Claude Code tool result, as a collector's file exporter writes it.
 * @hime5 workers-otel.test.vitest-otlp-collector-files.log-export
 */
const logExport = {
  resourceLogs: [
    {
      resource: { attributes: [] },
      scopeLogs: [
        {
          scope: { name: "com.anthropic.claude_code.events" },
          logRecords: [
            {
              timeUnixNano: "2000",
              body: { stringValue: "claude_code.tool_result" },
              attributes: [
                { key: "tool_name", value: { stringValue: "Bash" } },
                { key: "duration_ms", value: { intValue: String(TOOL_MILLIS) } },
              ],
            },
          ],
        },
      ],
    },
  ],
};

/** Serializes an export object into one JSON line of a collector file. */
const encodeJson = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

test("reads every export in a file that the file exporter of a collector wrote", () =>
  Effect.gen(function* readsCollectorFiles() {
    const spanLine = yield* encodeJson(spanExport);
    const logLine = yield* encodeJson(logExport);
    const spans = yield* spansInFile(`${spanLine}\n${spanLine}\n\n`);

    expect(spans).toMatchObject([
      {
        traceId: TRACE_ID,
        spanId: SPAN_ID,
        name: "lint.rule",
        kind: "SPAN_KIND_INTERNAL",
        status: { code: "STATUS_CODE_ERROR" },
        attributes: { "lint.rule.id": "heading" },
        resource: { "service.name": "msch" },
      },
      { name: "lint.rule" },
    ]);

    const logs = yield* logsInFile(`${logLine}\n`);

    expect(logs).toMatchObject([
      {
        body: "claude_code.tool_result",
        attributes: { tool_name: "Bash", duration_ms: TOOL_MILLIS },
      },
    ]);
  }).pipe(Effect.runPromise));
