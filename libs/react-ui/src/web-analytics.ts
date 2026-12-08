import { Array as Arr, Option, Schema, String as Str, pipe } from "effect";

import { WEB_ANALYTICS_SCRIPT_ORIGIN } from "#/config/index.ts";

/** @hime5 react-ui.web-analytics.beacon-version Pinned release of the Cloudflare Web Analytics script, so the integrity hash keeps matching. */
const BEACON_VERSION = "v8c78df7c7c0f484497ecbca7046644da1771523124516";

/** @hime5 react-ui.web-analytics.beacon-integrity Subresource integrity hash of the pinned analytics script, so a changed script is refused by the browser. */
const BEACON_INTEGRITY =
  "sha512-8DS7rgIrAmghBFwoOTujcf6D9rXvH8xm8JQ1Ja01h9QX8EzXldiszufYa4IFfKdLUKTTrnSFXLDkUEOTrZQ8Qg==";

/** @hime5 react-ui.web-analytics.beacon Source, integrity and CORS setting of the pinned Cloudflare Web Analytics script tag. */
export const WEB_ANALYTICS_BEACON = {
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

export type BeaconHeadTag = Readonly<{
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

export { WEB_ANALYTICS_REPORT_ORIGIN, WEB_ANALYTICS_SCRIPT_ORIGIN } from "#/config/index.ts";

const escapeAttribute = (value: string): string =>
  pipe(
    value,
    Str.replaceAll("&", "&amp;"),
    Str.replaceAll('"', "&quot;"),
    Str.replaceAll("<", "&lt;"),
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
