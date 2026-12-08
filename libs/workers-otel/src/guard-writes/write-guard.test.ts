import { it } from "@effect/vitest";
import { Array as Arr, Schema, pipe } from "effect";
import { expect, test } from "vite-plus/test";

import { writesFromAnotherSite, writesWithoutJson } from "./write-guard.ts";

/**
 * Origin the guarded app serves, from which writes are allowed.
 * @hime5 workers-otel.test.write-guard.site
 */
const SITE = "https://site.example";

/**
 * Foreign origin whose writes must be refused.
 * @hime5 workers-otel.test.write-guard.other-site
 */
const OTHER_SITE = "https://evil.example";

/**
 * Read-only HTTP methods that are never blocked.
 * @hime5 workers-otel.test.write-guard.safe-methods
 */
const SAFE_METHODS = ["GET", "HEAD", "OPTIONS"];

/**
 * State-changing HTTP methods subject to the cross-site and JSON checks.
 * @hime5 workers-otel.test.write-guard.write-methods
 */
const WRITE_METHODS = ["POST", "PUT", "PATCH", "DELETE"];

/**
 * Fixed seed so the property test over arbitrary header values is reproducible.
 * @hime5 workers-otel.test.write-guard.fuzz-seed
 */
const FUZZ_SEED = 20_261_129;

/**
 * Number of generated header combinations the property test tries.
 * @hime5 workers-otel.test.write-guard.fuzz-runs
 */
const FUZZ_RUNS = 300;

/** Builds a request to the app's API with a method and headers. */
const requestOf = (method: string, headers: Readonly<Record<string, string>> = {}): Request =>
  new Request(`${SITE}/api`, { method, headers });

test.each(WRITE_METHODS)("%s は別のサイトからなら止める", (method) => {
  expect(writesFromAnotherSite(requestOf(method, { origin: OTHER_SITE }))).toBe(true);
});

test.each(WRITE_METHODS)("%s は同じサイトからなら通す", (method) => {
  expect(writesFromAnotherSite(requestOf(method, { origin: SITE }))).toBe(false);
});

test.each(SAFE_METHODS)("%s は別のサイトからでも止めない", (method) => {
  expect(writesFromAnotherSite(requestOf(method, { origin: OTHER_SITE }))).toBe(false);
});

test.each(["null", "http://site.example", "https://site.example:8443", "https://sub.site.example"])(
  "Origin が %s の書き込みは別のサイトとして止める",
  (origin) => {
    expect(writesFromAnotherSite(requestOf("POST", { origin }))).toBe(true);
  },
);

test("Origin の無い書き込みは、ブラウザ以外の呼び出しなので止めない", () => {
  expect(writesFromAnotherSite(requestOf("POST"))).toBe(false);
});

test.each([
  "text/plain",
  "application/x-www-form-urlencoded",
  "multipart/form-data; boundary=x",
  "application/jsonp",
  "application/json-patch+json",
  "text/application/json",
])("Content-Type が %s の書き込みは止める", (type) => {
  expect(writesWithoutJson(requestOf("POST", { "content-type": type }))).toBe(true);
});

test("Content-Type の無い書き込みは止める", () => {
  expect(writesWithoutJson(requestOf("POST"))).toBe(true);
});

test.each([
  "application/json",
  "Application/JSON",
  "application/json; charset=utf-8",
  "application/json;charset=utf-8",
  "application/json ; charset=utf-8",
  "application/json\t;charset=utf-8",
])("Content-Type が %s の書き込みは通す", (type) => {
  expect(writesWithoutJson(requestOf("PUT", { "content-type": type }))).toBe(false);
});

test.each(SAFE_METHODS)("%s は本体が無くても止めない", (method) => {
  expect(writesWithoutJson(requestOf(method))).toBe(false);
});

/** Generator of printable ASCII strings usable as Origin and Content-Type values. */
const HeaderValues = Schema.String.check(Schema.isPattern(/^[!-~]*$/u));

it.prop(
  "読み取りは、どんな Origin と Content-Type が付いても止めない",
  { origin: HeaderValues, type: HeaderValues },
  ({ origin, type }) =>
    pipe(
      SAFE_METHODS,
      Arr.every((method) => {
        const request = requestOf(method, { origin, "content-type": type });
        return !writesFromAnotherSite(request) && !writesWithoutJson(request);
      }),
    ),
  { arbitrary: { seed: FUZZ_SEED, runs: FUZZ_RUNS } },
);
