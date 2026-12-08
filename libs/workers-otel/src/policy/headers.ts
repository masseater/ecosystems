import { Array as Arr, Option, Record as Rec, pipe } from "effect";

import { WEB_ANALYTICS_REPORT_ORIGIN, WEB_ANALYTICS_SCRIPT_ORIGIN } from "#/config/index.ts";

/** @hime5 workers-otel.headers.security-base Hardening headers every response carries: HTTPS only, no MIME sniffing, no framing, a strict referrer and no powerful device APIs. */
const SECURITY_HEADERS_BASE = {
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), geolocation=(), microphone=(), payment=(), usb=()",
} as const;

/** @hime5 workers-otel.headers.security Hardening headers plus strict cross-origin isolation, so pages can use shared memory and only load resources that opt in. */
export const SECURITY_HEADERS = {
  ...SECURITY_HEADERS_BASE,
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "require-corp",
  "Cross-Origin-Resource-Policy": "same-origin",
} as const;

/** @hime5 workers-otel.headers.security-credentialless Cross-origin isolation that still loads third-party resources without credentials instead of requiring them to opt in. */
export const SECURITY_HEADERS_CREDENTIALLESS = {
  ...SECURITY_HEADERS,
  "Cross-Origin-Embedder-Policy": "credentialless",
} as const;

/** @hime5 workers-otel.headers.security-embedding Hardening headers for pages that embed third-party frames, leaving out the embedder policy those frames would break. */
const SECURITY_HEADERS_EMBEDDING = {
  ...SECURITY_HEADERS_BASE,
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
} as const;

/** @hime5 workers-otel.headers.asset-cache-control Caching rule for fingerprinted build assets, which never change at a given URL and so may be cached for a year. */
export const ASSET_CACHE_CONTROL = "public, max-age=31536000, immutable";

/** @hime5 workers-otel.headers.object-src-none Content policy directive that forbids plugins and embedded objects. */
const OBJECT_SOURCE_NONE = "object-src 'none'";

/** @hime5 workers-otel.headers.base-uri-none Content policy directive that stops injected base elements from redirecting relative URLs. */
const BASE_URI_NONE = "base-uri 'none'";

/** @hime5 workers-otel.headers.frame-ancestors-none Content policy directive that forbids other sites from framing the page, against clickjacking. */
const FRAME_ANCESTORS_NONE = "frame-ancestors 'none'";

/** @hime5 workers-otel.headers.report-endpoint Reporting group that policy violations and network errors are sent to. */
const REPORT_ENDPOINT = "default";

/** @hime5 workers-otel.headers.report-to Content policy directive that sends violations to the reporting group. */
const REPORT_TO = `report-to ${REPORT_ENDPOINT}`;

/** @hime5 workers-otel.headers.report-max-age Seconds, thirty days, that browsers remember the reporting and network error logging settings. */
const REPORT_MAX_AGE = 2_592_000;

/** @hime5 workers-otel.headers.server-response Headers for non-page responses of a server, such as API answers, which never run scripts or get framed. */
export const SERVER_RESPONSE_HEADERS = {
  ...SECURITY_HEADERS_BASE,
  "Content-Security-Policy": pipe(
    [FRAME_ANCESTORS_NONE, BASE_URI_NONE, OBJECT_SOURCE_NONE],
    Arr.join("; "),
  ),
} as const;

/** @hime5 workers-otel.headers.site-resource Headers for resources a site serves to its own pages only, refusing cross-origin loads. */
export const SITE_RESOURCE_HEADERS = {
  ...SERVER_RESPONSE_HEADERS,
  "Cross-Origin-Resource-Policy": "same-origin",
} as const;

const workerDirective = (worker: readonly string[] | undefined): readonly string[] =>
  Option.fromNullishOr(worker).pipe(
    Option.map((sources) => pipe(["worker-src 'self'", ...sources], Arr.join(" "))),
    Arr.fromOption,
  );

const frameDirective = (frame: readonly string[] | undefined): readonly string[] =>
  Option.fromNullishOr(frame).pipe(
    Option.map((sources) => pipe(["frame-src", ...sources], Arr.join(" "))),
    Arr.fromOption,
  );

const fontDirective = (font: readonly string[] | undefined): readonly string[] =>
  Option.fromNullishOr(font).pipe(
    Option.map((sources) => pipe(["font-src 'self'", ...sources], Arr.join(" "))),
    Arr.fromOption,
  );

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

/** @hime5 workers-otel.headers.static-page Headers of a static site's pages, which run WebAssembly and blob workers under strict isolation. */
export const STATIC_PAGE_HEADERS = {
  ...SECURITY_HEADERS,
  "Content-Security-Policy": contentSecurityPolicy({
    script: ["'wasm-unsafe-eval'"],
    style: [],
    worker: ["blob:"],
  }),
} as const;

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

const isolationOf = (frame: readonly string[] | undefined): Readonly<Record<string, string>> =>
  Option.match(Option.fromNullishOr(frame), {
    onNone: () => SECURITY_HEADERS_CREDENTIALLESS,
    onSome: () => SECURITY_HEADERS_EMBEDDING,
  });

const reportingOf = (report: string | undefined): Readonly<Record<string, string>> =>
  Option.match(Option.fromNullishOr(report), {
    onNone: () => ({}),
    onSome: (url) => ({
      "Reporting-Endpoints": `${REPORT_ENDPOINT}="${url}"`,
      "Report-To": `{"group":"${REPORT_ENDPOINT}","max_age":${REPORT_MAX_AGE},"endpoints":[{"url":"${url}"}]}`,
      NEL: `{"report_to":"${REPORT_ENDPOINT}","max_age":${REPORT_MAX_AGE}}`,
    }),
  });

const speculationOf = (url: string | undefined): Readonly<Record<string, string>> =>
  Option.match(Option.fromNullishOr(url), {
    onNone: () => ({}),
    onSome: (rules) => ({ "Speculation-Rules": `"${rules}"` }),
  });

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

/** @hime5 workers-otel.headers.embedded-video-sources Origins that YouTube and Niconico players and thumbnails load from, for pages that embed those videos. */
export const EMBEDDED_VIDEO_SOURCES = {
  image: ["https://i.ytimg.com", "https://nicovideo.cdn.nimg.jp"],
  frame: ["https://embed.nicovideo.jp", "https://www.youtube-nocookie.com"],
  font: ["data:"],
} as const satisfies PageSources;

/** @hime5 workers-otel.headers.speculation-rules-file Path of the speculation rules file a site serves for prefetching links. */
export const SPECULATION_RULES_FILE = "_speculation-rules";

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
