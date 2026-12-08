import { Array as Arr, Option, Schema, String as Str, pipe } from "effect";

import { WEB_ANALYTICS_SCRIPT_ORIGIN } from "#/config/index.ts";

/**
 * Pinned release of the Cloudflare Web Analytics script, so the integrity hash keeps matching.
 * @hime5 react-ui.web-analytics.beacon-version
 */
const BEACON_VERSION = "v8c78df7c7c0f484497ecbca7046644da1771523124516";

/**
 * Subresource integrity hash of the pinned analytics script, so a changed script is refused by the
 * browser.
 * @hime5 react-ui.web-analytics.beacon-integrity
 */
const BEACON_INTEGRITY =
  "sha512-8DS7rgIrAmghBFwoOTujcf6D9rXvH8xm8JQ1Ja01h9QX8EzXldiszufYa4IFfKdLUKTTrnSFXLDkUEOTrZQ8Qg==";

/**
 * Source, integrity and CORS setting of the pinned Cloudflare Web Analytics script tag.
 * @hime5 react-ui.web-analytics.beacon
 */
export const WEB_ANALYTICS_BEACON = {
  src: `${WEB_ANALYTICS_SCRIPT_ORIGIN}/beacon.min.js/${BEACON_VERSION}`,
  integrity: BEACON_INTEGRITY,
  crossOrigin: "anonymous",
} as const;

/** Script attributes that load the analytics script deferred and report to the given site. */
export const webAnalyticsBeacon = (token: string) =>
  ({
    ...WEB_ANALYTICS_BEACON,
    defer: true,
    "data-cf-beacon": `{"token":"${token}"}`,
  }) as const;

/** The analytics script attributes for a token, or none when the token is missing or empty. */
export const beaconScripts = (token: unknown): ReturnType<typeof webAnalyticsBeacon>[] =>
  pipe(
    Schema.decodeUnknownOption(Schema.NonEmptyString)(token),
    Option.map(webAnalyticsBeacon),
    Arr.fromOption,
  );

/** Script tag in the shape Vite's HTML transform injects into the document head. */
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

/** Head tags that load the analytics script for a token, for injection by a Vite plugin. */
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

/** Escapes characters that would break out of a double-quoted HTML attribute value. */
const escapeAttribute = (value: string): string =>
  pipe(
    value,
    Str.replaceAll("&", "&amp;"),
    Str.replaceAll('"', "&quot;"),
    Str.replaceAll("<", "&lt;"),
  );

/** HTML markup of the analytics script for a token, or an empty string without one. */
export const beaconHtml = (token: unknown): string =>
  pipe(
    beaconScripts(token),
    Arr.map(
      (script) =>
        `<script defer src="${escapeAttribute(script.src)}" integrity="${escapeAttribute(script.integrity)}" crossorigin="${script.crossOrigin}" data-cf-beacon="${escapeAttribute(script["data-cf-beacon"])}"></script>`,
    ),
    Arr.join(""),
  );
