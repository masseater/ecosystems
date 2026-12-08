import { convertFileSrc } from "@tauri-apps/api/core";
import { String as Text } from "effect";

/**
 * Characters with special meaning in a regular expression, escaped when a custom-scheme URL is
 * turned into a pattern.
 * @hime5 desktop-shell.endpoint.regex-special
 */
const SPECIAL = /[$()*+.?[\\\]^{|}/]/gu;

/** Pattern matching every URL under a Tauri custom scheme on the current platform. */
const origin = (scheme: string): RegExp => {
  const base = Text.replaceAll(SPECIAL, String.raw`\$&`)(convertFileSrc("", scheme));
  return new RegExp(`^${base}`, "u");
};

/**
 * URL the webview sends OTLP traces or logs to, served by the Rust side through the otlp scheme.
 */
export const endpointOf = (signal: "traces" | "logs"): string =>
  `${convertFileSrc("", "otlp")}v1/${signal}`;

/** Pattern matching the telemetry export URLs, so tracing can leave its own export requests out. */
export const telemetryUrls = (): RegExp => origin("otlp");

/** Pattern matching Tauri IPC command URLs, so tracing can treat calls into Rust separately. */
export const commandUrls = (): RegExp => origin("ipc");
