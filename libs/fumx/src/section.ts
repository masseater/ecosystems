import { pathspecsOf, sectionOf } from "@r_masseater/lint-host";
import type { PathspecRequest } from "@r_masseater/lint-host";
import { Option, pipe } from "effect";

import { flattenConfig } from "#/check-songs/index.ts";
import type { FumxConfig, LintConfig } from "#/check-songs/index.ts";

/** Request for the song pathspecs to lint, carrying the lint config of fumx. */
export type PathspecInput = PathspecRequest<LintConfig>;

/** Reads the fumx section of a repository config, empty when the config has none. */
const fumxSection = sectionOf<FumxConfig>({ name: "fumx", fallback: {} });

/** Gives the flattened lint settings from the fumx section of a config, empty when it sets none. */
export const lintSection = (config: unknown): LintConfig =>
  pipe(
    Option.fromUndefinedOr(fumxSection(config).lint),
    Option.match({ onNone: (): LintConfig => ({}), onSome: flattenConfig }),
  );

/** Chooses which files are linted as songs, all .fumx files by default. */
export const songPathspecs = pathspecsOf({ defaults: ["*.fumx"] });
