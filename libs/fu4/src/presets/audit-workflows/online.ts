import { Effect, Option } from "effect";

import type { AuditContext, Drafts, Produced } from "#/presets/audit-workflows/audit.ts";
import type { FindingDraft } from "#/presets/audit-workflows/finding-model.ts";
import type { GitHubClient, GitHubEffect } from "#/presets/audit-workflows/github.ts";

import type { UsesTarget } from "./uses-targets.ts";

/**
 * GitHub failure messages already logged, so each online warning appears once per process.
 * @hime5 fu4.online.reported-failures
 */
const reported = new Set<string>();

/**
 * Logs a GitHub failure as a zizmor warning the first time it is seen and yields no findings, so an
 * unreachable API degrades the audit instead of failing it.
 */
const warned = (message: string): Effect.Effect<Drafts> => {
  if (reported.has(message)) {
    return Effect.succeed([]);
  }
  reported.add(message);
  return Effect.logWarning(`zizmor: ${message}`).pipe(Effect.as<Drafts>([]));
};

/**
 * Runs an online audit only when a GitHub client is configured, turning API failures into one-time
 * warnings.
 */
export const withGitHub =
  (context: AuditContext) =>
  (run: (client: GitHubClient) => GitHubEffect<Drafts>): Produced =>
    Option.match(context.github, {
      onNone: (): Produced => [],
      onSome: (client) =>
        run(client).pipe(Effect.catchTag("GitHubError", (failure) => warned(failure.message))),
    });

/**
 * Everything an online audit receives for one uses target: the client, what was gathered offline,
 * the target and the audit context.
 */
export interface OnlineCall<Found> {
  readonly client: GitHubClient;
  readonly found: Found;
  readonly target: UsesTarget;
  readonly context: AuditContext;
}

/**
 * Builds an online audit that first gathers facts from a uses target offline and calls GitHub only
 * when something was found.
 */
export const onlineCheck =
  <Found>(gather: (target: UsesTarget) => Option.Option<Found>) =>
  (run: (call: OnlineCall<Found>) => GitHubEffect<Drafts>) =>
  (target: UsesTarget, context: AuditContext): Produced =>
    Option.match(gather(target), {
      onNone: (): Produced => [],
      onSome: (found) => withGitHub(context)((client) => run({ client, found, target, context })),
    });

/**
 * Yields the finding draft when the condition holds and nothing otherwise, for audits that report a
 * single finding.
 */
export const draftsIf =
  (draft: FindingDraft) =>
  (condition: boolean): Drafts => {
    if (condition) {
      return [draft];
    }
    return [];
  };
