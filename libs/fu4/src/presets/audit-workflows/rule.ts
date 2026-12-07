import { Array as Arr, Effect, Option, Result } from "effect";

import { githubFor } from "#/presets/audit-workflows/api/index.ts";
import type { Audit } from "#/presets/audit-workflows/audit.ts";
import type { Finding } from "#/presets/audit-workflows/finding-model.ts";
import type { GitHubClient } from "#/presets/audit-workflows/github.ts";
import { INPUT_KINDS, defineRule } from "#/rule/index.ts";
import type { Rule, RuleContext } from "#/rule/index.ts";

import { message, primaryColumn, primaryLocation } from "./finding.ts";
import { inputOf } from "./input.ts";
import { findingsOf } from "./run.ts";
import type { SettingsOf, ZizmorSettings } from "./settings.ts";

/**
 * Offset from zizmor's zero-based rows and columns to the one-based ones a finding is reported
 * with.
 * @hime5 fu4.audit-workflows.rule.one-based
 */
const ONE_BASED = 1;

/**
 * Runs the audits of every input of a file at the same time.
 * @hime5 fu4.audit-workflows.rule.unbounded
 */
const UNBOUNDED = { concurrency: "unbounded" } as const;

/** Gives a GitHub client for online audits, or none when the settings keep audits offline. */
const githubOf = (
  settings: ZizmorSettings,
  root: string,
): Effect.Effect<Option.Option<GitHubClient>> => {
  if (!settings.online) {
    return Effect.succeedNone;
  }
  return githubFor(settings.githubHost)(root);
};

/** Runs one zizmor audit on the workflow or action of a file. */
const audited =
  (audit: Audit, context: RuleContext) =>
  (settings: ZizmorSettings): Effect.Effect<readonly (readonly Finding[])[]> => {
    const inputs = Option.toArray(inputOf(context.kind)(context.filename)(context.source));
    return Effect.flatMap(githubOf(settings, context.project.root), (github) =>
      Effect.forEach(
        inputs,
        (input) =>
          findingsOf(audit)({
            input,
            settings,
            project: context.project,
            parseScript: context.parseScript,
            github,
          }),
        UNBOUNDED,
      ),
    );
  };

/** Reports each zizmor finding at its primary location. */
const reported =
  (context: RuleContext) =>
  (found: readonly (readonly Finding[])[]): void => {
    for (const each of Arr.flatten(found)) {
      const { start } = primaryLocation(each).concrete;
      context.report({
        line: start.row + ONE_BASED,
        column: primaryColumn(context.source.text)(each) + ONE_BASED,
        message: message(each),
      });
    }
  };

/** Runs one audit on a file with the zizmor settings, stopping when the settings are invalid. */
const check =
  (settingsOf: SettingsOf, audit: Audit) =>
  (context: RuleContext): Effect.Effect<void> => {
    const settings = settingsOf(context.settings);
    if (Result.isFailure(settings)) {
      return Effect.die(new Error(`invalid zizmor settings: ${settings.failure}`));
    }
    return audited(audit, context)(settings.success).pipe(Effect.map(reported(context)));
  };

/** Turns a zizmor audit into a lint rule linked to its documentation. */
export const auditRule =
  (settingsOf: SettingsOf) =>
  (audit: Audit): Rule =>
    defineRule({
      meta: {
        description: audit.desc,
        docs: `https://docs.zizmor.sh/audits/#${audit.ident}`,
        kinds: INPUT_KINDS,
      },
      check: check(settingsOf, audit),
    });
