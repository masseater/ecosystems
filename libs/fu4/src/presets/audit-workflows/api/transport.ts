import type { Option } from "effect";

import type { GitHubEffect } from "#/presets/audit-workflows/github.ts";

/** HTTP request sent to the GitHub API. */
export interface Exchange {
  readonly method: "GET" | "POST";
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: Option.Option<{ readonly bytes: Uint8Array; readonly type: string }>;
}

/** HTTP response from the GitHub API, as a status and raw body. */
export interface Reply {
  readonly status: number;
  readonly bytes: Uint8Array;
}

/** Sends one request to GitHub, replaceable so tests run without the network. */
export type Transport = (exchange: Exchange) => GitHubEffect<Reply>;

/**
 * User-Agent sent with GitHub API requests, which GitHub requires.
 * @hime5 fu4.transport.user-agent
 */
export const AGENT = "fu4-presets";
