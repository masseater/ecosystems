import manifest from "@r_masseater/fu4/package.json" with { type: "json" };
import { lintMain, pathspecArgument } from "@r_masseater/lint-host";
import type { Cli } from "@r_masseater/lint-host";
import { runMain } from "@r_masseater/node-repo/node-main";
import { Option, Predicate, Record as Rec, pipe } from "effect";
import { Command, Flag } from "effect/cli";

import type { Diagnostic, Fu4Config } from "#/config/index.ts";
import { failedWith } from "#/errors.ts";
import type { Fu4Error } from "#/errors.ts";

import { format } from "./format.ts";
import { lint } from "./index.ts";
import { fu4Section, workflowPathspecs } from "./section.ts";

/** @internal */
export const withOnline = (config: Fu4Config): Fu4Config => {
  const settings = config.settings ?? {};
  const zizmor = pipe(
    Rec.get(settings, "zizmor"),
    Option.filter(Predicate.isObject),
    Option.getOrElse(() => ({})),
  );
  return {
    ...config,
    settings: {
      ...settings,
      zizmor: {
        ...zizmor,
        online: true,
      },
    },
  };
};

const sectionFor =
  (online: boolean) =>
  (raw: unknown): Fu4Config => {
    const config = fu4Section(raw);
    if (online) {
      return withOnline(config);
    }
    return config;
  };

/** @internal */
export const cliFor = (online: boolean): Cli<Fu4Config, Diagnostic, Fu4Error> => ({
  name: "fu4",
  version: manifest.version,
  description: manifest.description,
  section: sectionFor(online),
  pathspecs: workflowPathspecs,
  lint,
  format,
  failWith: failedWith,
});

/**
 * @hime5 fu4.cli.online-flag
 * @internal
 */
export const onlineFlag = Flag.Boolean("online").pipe(
  Flag.withDescription("Run zizmor audits that query GitHub"),
  Flag.withDefault(false),
);

/**
 * @hime5 fu4.cli.command
 * @internal
 */
export const fu4Command = Command.make(
  "fu4",
  { pathspecs: pathspecArgument(), online: onlineFlag },
  ({ pathspecs, online }) => lintMain(cliFor(online), pathspecs),
).pipe(Command.withDescription(manifest.description));

export const runCli = (): void => {
  fu4Command.pipe(Command.run({ version: manifest.version }), runMain("fu4"));
};
