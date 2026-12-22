import { escapeAttribute } from "@r_masseater/quinvaro";
import { Array as Arr, Option, Schema, pipe } from "effect";

/** @hime5 react-ui.web-analytics.script-origin */
const WEB_ANALYTICS_SCRIPT_ORIGIN = "https://static.cloudflareinsights.com";

/** @hime5 react-ui.web-analytics.report-origin */
const WEB_ANALYTICS_REPORT_ORIGIN = "https://cloudflareinsights.com";

export const webAnalyticsSources = (): Readonly<{ script: string; connect: string }> => ({
  script: WEB_ANALYTICS_SCRIPT_ORIGIN,
  connect: WEB_ANALYTICS_REPORT_ORIGIN,
});

/** @hime5 react-ui.web-analytics.beacon-version */
const BEACON_VERSION = "v8c78df7c7c0f484497ecbca7046644da1771523124516";

/** @hime5 react-ui.web-analytics.beacon-integrity */
const BEACON_INTEGRITY =
  "sha512-8DS7rgIrAmghBFwoOTujcf6D9rXvH8xm8JQ1Ja01h9QX8EzXldiszufYa4IFfKdLUKTTrnSFXLDkUEOTrZQ8Qg==";

/** @hime5 react-ui.web-analytics.beacon */
const WEB_ANALYTICS_BEACON = {
  src: `${WEB_ANALYTICS_SCRIPT_ORIGIN}/beacon.min.js/${BEACON_VERSION}`,
  integrity: BEACON_INTEGRITY,
  crossOrigin: "anonymous",
} as const;

export const webAnalyticsBeacon = (token: string) =>
  ({
    ...WEB_ANALYTICS_BEACON,
    defer: true,
    "data-cf-beacon": `{"token":"${token}"}`,
  }) as const;

export const beaconScripts = (token: unknown): ReturnType<typeof webAnalyticsBeacon>[] =>
  pipe(
    Schema.decodeUnknownOption(Schema.NonEmptyString)(token),
    Option.map(webAnalyticsBeacon),
    Arr.fromOption,
  );

/** @hime5 react-ui.web-analytics.beacon-head-tag */
type BeaconHeadTag = Readonly<{
  tag: "script";
  attrs: Readonly<{
    defer: true;
    src: string;
    integrity: string;
    crossorigin: string;
    "data-cf-beacon": string;
  }>;
  injectTo: "head";
}>;

export const beaconHeadTags = (token: unknown): BeaconHeadTag[] =>
  pipe(
    beaconScripts(token),
    Arr.map((script) => ({
      tag: "script",
      attrs: {
        defer: true,
        src: script.src,
        integrity: script.integrity,
        crossorigin: script.crossOrigin,
        "data-cf-beacon": script["data-cf-beacon"],
      },
      injectTo: "head",
    })),
  );

export const beaconHtml = (token: unknown): string =>
  pipe(
    beaconScripts(token),
    Arr.map(
      (script) =>
        `<script defer src="${escapeAttribute(script.src)}" integrity="${escapeAttribute(script.integrity)}" crossorigin="${script.crossOrigin}" data-cf-beacon="${escapeAttribute(script["data-cf-beacon"])}"></script>`,
    ),
    Arr.join(""),
  );
