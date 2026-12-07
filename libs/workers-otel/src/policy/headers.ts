import { Array as Arr, Option, Record as Rec, pipe } from "effect";

import { WEB_ANALYTICS_REPORT_ORIGIN, WEB_ANALYTICS_SCRIPT_ORIGIN } from "#/config/index.ts";

/**
 * Hardening headers shared by every response kind: HSTS, no sniffing, no framing, referrer and
 * permissions limits.
 * @hime5 workers-otel.headers.security-base
 */
const SECURITY_HEADERS_BASE = {
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), geolocation=(), microphone=(), payment=(), usb=()",
} as const;

/**
 * Hardening headers with full cross-origin isolation, which static pages need for SharedArrayBuffer
 * and threads.
 * @hime5 workers-otel.headers.security
 */
export const SECURITY_HEADERS = {
  ...SECURITY_HEADERS_BASE,
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "require-corp",
  "Cross-Origin-Resource-Policy": "same-origin",
} as const;

/**
 * Cross-origin isolated headers that still load cross-origin resources without credentials.
 * @hime5 workers-otel.headers.security-credentialless
 */
export const SECURITY_HEADERS_CREDENTIALLESS = {
  ...SECURITY_HEADERS,
  "Cross-Origin-Embedder-Policy": "credentialless",
} as const;

/**
 * Hardening headers without an embedder policy, so pages can frame third-party players.
 * @hime5 workers-otel.headers.security-embedding
 */
const SECURITY_HEADERS_EMBEDDING = {
  ...SECURITY_HEADERS_BASE,
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
} as const;

/**
 * Caching for hashed build assets, which never change under the same URL.
 * @hime5 workers-otel.headers.asset-cache-control
 */
export const ASSET_CACHE_CONTROL = "public, max-age=31536000, immutable";

/**
 * CSP directive that forbids plugins and embedded objects.
 * @hime5 workers-otel.headers.object-src-none
 */
const OBJECT_SOURCE_NONE = "object-src 'none'";

/**
 * CSP directive that forbids a base element from redirecting relative URLs.
 * @hime5 workers-otel.headers.base-uri-none
 */
const BASE_URI_NONE = "base-uri 'none'";

/**
 * CSP directive that forbids any site from framing the page.
 * @hime5 workers-otel.headers.frame-ancestors-none
 */
const FRAME_ANCESTORS_NONE = "frame-ancestors 'none'";

/**
 * Name of the reporting group that CSP violations and network errors are sent to.
 * @hime5 workers-otel.headers.report-endpoint
 */
const REPORT_ENDPOINT = "default";

/**
 * CSP directive that sends violations to the reporting group.
 * @hime5 workers-otel.headers.report-to
 */
const REPORT_TO = `report-to ${REPORT_ENDPOINT}`;

/**
 * Seconds the browser remembers the reporting configuration, thirty days.
 * @hime5 workers-otel.headers.report-max-age
 */
const REPORT_MAX_AGE = 2_592_000;

/**
 * Headers for server responses that are not pages, with a policy that only blocks framing, base and
 * objects.
 * @hime5 workers-otel.headers.server-response
 */
export const SERVER_RESPONSE_HEADERS = {
  ...SECURITY_HEADERS_BASE,
  "Content-Security-Policy": pipe(
    [FRAME_ANCESTORS_NONE, BASE_URI_NONE, OBJECT_SOURCE_NONE],
    Arr.join("; "),
  ),
} as const;

/**
 * worker-src directive allowing same-origin workers plus the given sources, when workers are used.
 */
const workerDirective = (worker: readonly string[] | undefined): readonly string[] =>
  Option.fromNullishOr(worker).pipe(
    Option.map((sources) => pipe(["worker-src 'self'", ...sources], Arr.join(" "))),
    Arr.fromOption,
  );

/** frame-src directive listing the sources a page may embed, when it embeds any. */
const frameDirective = (frame: readonly string[] | undefined): readonly string[] =>
  Option.fromNullishOr(frame).pipe(
    Option.map((sources) => pipe(["frame-src", ...sources], Arr.join(" "))),
    Arr.fromOption,
  );

/** font-src directive allowing same-origin fonts plus the given sources, when given. */
const fontDirective = (font: readonly string[] | undefined): readonly string[] =>
  Option.fromNullishOr(font).pipe(
    Option.map((sources) => pipe(["font-src 'self'", ...sources], Arr.join(" "))),
    Arr.fromOption,
  );

/**
 * Builds a strict Content-Security-Policy that allows Cloudflare Web Analytics and only the extra
 * sources a site names.
 */
export const contentSecurityPolicy = ({
  script,
  style,
  worker,
  font,
  frame,
  image = [],
  connect = [],
  styleAttr = false,
  report = false,
}: Readonly<{
  script: readonly string[];
  style: readonly string[];
  worker?: readonly string[];
  font?: readonly string[];
  frame?: readonly string[];
  image?: readonly string[];
  connect?: readonly string[];
  styleAttr?: boolean;
  report?: boolean;
}>): string =>
  pipe(
    [
      "default-src 'self'",
      pipe(["script-src 'self'", WEB_ANALYTICS_SCRIPT_ORIGIN, ...script], Arr.join(" ")),
      pipe(["style-src 'self'", ...style], Arr.join(" ")),
      ...Arr.fromOption(Option.liftPredicate("style-src-attr 'unsafe-inline'", () => styleAttr)),
      ...workerDirective(worker),
      ...fontDirective(font),
      ...frameDirective(frame),
      pipe(["img-src 'self' data:", ...image], Arr.join(" ")),
      pipe(["connect-src 'self'", WEB_ANALYTICS_REPORT_ORIGIN, ...connect], Arr.join(" ")),
      OBJECT_SOURCE_NONE,
      BASE_URI_NONE,
      "form-action 'self'",
      FRAME_ANCESTORS_NONE,
      ...Arr.fromOption(Option.liftPredicate(REPORT_TO, () => report)),
    ],
    Arr.join("; "),
  );

/**
 * Headers for static pages that run WebAssembly and blob workers under full cross-origin isolation.
 * @hime5 workers-otel.headers.static-page
 */
export const STATIC_PAGE_HEADERS = {
  ...SECURITY_HEADERS,
  "Content-Security-Policy": contentSecurityPolicy({
    script: ["'wasm-unsafe-eval'"],
    style: [],
    worker: ["blob:"],
  }),
} as const;

/** Third-party origins and reporting URLs a server-rendered page needs, per CSP directive. */
export interface PageSources {
  readonly image?: readonly string[];
  readonly frame?: readonly string[];
  readonly script?: readonly string[];
  readonly style?: readonly string[];
  readonly worker?: readonly string[];
  readonly font?: readonly string[];
  readonly connect?: readonly string[];
  readonly report?: string;
  readonly speculationRules?: string;
}

/**
 * Picks the cross-origin headers: credentialless isolation, or no embedder policy when the page
 * frames other sites.
 */
const isolationOf = (frame: readonly string[] | undefined): Readonly<Record<string, string>> =>
  Option.match(Option.fromNullishOr(frame), {
    onNone: () => SECURITY_HEADERS_CREDENTIALLESS,
    onSome: () => SECURITY_HEADERS_EMBEDDING,
  });

/** Reporting headers that send CSP and network error reports to a URL, when one is given. */
const reportingOf = (report: string | undefined): Readonly<Record<string, string>> =>
  Option.match(Option.fromNullishOr(report), {
    onNone: () => ({}),
    onSome: (url) => ({
      "Reporting-Endpoints": `${REPORT_ENDPOINT}="${url}"`,
      "Report-To": `{"group":"${REPORT_ENDPOINT}","max_age":${REPORT_MAX_AGE},"endpoints":[{"url":"${url}"}]}`,
      NEL: `{"report_to":"${REPORT_ENDPOINT}","max_age":${REPORT_MAX_AGE}}`,
    }),
  });

/** Header pointing the browser at a speculation rules file for prerendering, when one is given. */
const speculationOf = (url: string | undefined): Readonly<Record<string, string>> =>
  Option.match(Option.fromNullishOr(url), {
    onNone: () => ({}),
    onSome: (rules) => ({ "Speculation-Rules": `"${rules}"` }),
  });

/** Builds the security and policy headers for a server-rendered page from the sources it needs. */
export const serverPageHeaders = ({
  image = [],
  script = [],
  style = [],
  connect = [],
  frame,
  worker,
  font,
  report,
  speculationRules,
}: PageSources): Readonly<Record<string, string>> => ({
  ...isolationOf(frame),
  ...reportingOf(report),
  ...speculationOf(speculationRules),
  "Content-Security-Policy": contentSecurityPolicy({
    script,
    style,
    image: ["blob:", ...image],
    connect,
    styleAttr: true,
    report: Option.isSome(Option.fromNullishOr(report)),
    ...Rec.getSomes({
      frame: Option.fromNullishOr(frame),
      worker: Option.fromNullishOr(worker),
      font: Option.fromNullishOr(font),
    }),
  }),
});

/**
 * Sources a page needs to embed YouTube and Niconico players and their thumbnails.
 * @hime5 workers-otel.headers.embedded-video-sources
 */
export const EMBEDDED_VIDEO_SOURCES = {
  image: ["https://i.ytimg.com", "https://nicovideo.cdn.nimg.jp"],
  frame: ["https://embed.nicovideo.jp", "https://www.youtube-nocookie.com"],
  font: ["data:"],
} as const satisfies PageSources;

/**
 * Path where a site serves its speculation rules for prerendering.
 * @hime5 workers-otel.headers.speculation-rules-file
 */
export const SPECULATION_RULES_FILE = "_speculation-rules";

/**
 * Writes the _headers text for an app: page headers on every path and immutable caching under
 * assets.
 */
export const assetHeaders = ({
  page,
  base = "",
}: Readonly<{ page: Readonly<Record<string, string>>; base?: string }>): string =>
  pipe(
    [
      `${base}/*`,
      ...pipe(
        Rec.toEntries(page),
        Arr.map(([name, value]) => `  ${name}: ${value}`),
      ),
      `${base}/assets/*`,
      `  Cache-Control: ${ASSET_CACHE_CONTROL}`,
      "",
    ],
    Arr.join("\n"),
  );
