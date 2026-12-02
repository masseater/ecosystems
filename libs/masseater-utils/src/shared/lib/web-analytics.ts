import { Array as Arr, Option, Schema, String as Str, pipe } from "effect";

import { WEB_ANALYTICS_SCRIPT_ORIGIN } from "#/app/security-headers.ts";

const BEACON_VERSION = "v8c78df7c7c0f484497ecbca7046644da1771523124516";

const BEACON_INTEGRITY =
  "sha512-8DS7rgIrAmghBFwoOTujcf6D9rXvH8xm8JQ1Ja01h9QX8EzXldiszufYa4IFfKdLUKTTrnSFXLDkUEOTrZQ8Qg==";

export const WEB_ANALYTICS_BEACON = {
  src: `${WEB_ANALYTICS_SCRIPT_ORIGIN}/beacon.min.js/${BEACON_VERSION}`,
  integrity: BEACON_INTEGRITY,
  crossOrigin: "anonymous",
} as const;

export const CF_BEACON_TOKEN = "021b4961f3fd419297b186136a5a8a0a";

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

export {
  WEB_ANALYTICS_REPORT_ORIGIN,
  WEB_ANALYTICS_SCRIPT_ORIGIN,
} from "#/app/security-headers.ts";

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
