import { pathspecsOf, sectionOf } from "@masseater.dev/lint-host";
import type { PathspecRequest } from "@masseater.dev/lint-host";
import { Option, pipe } from "effect";

import { flattenConfig } from "#/check-songs/index.ts";
import type { FumxConfig, LintConfig } from "#/check-songs/index.ts";

export type PathspecInput = PathspecRequest<LintConfig>;

const fumxSection = sectionOf<FumxConfig>({ name: "fumx", fallback: {} });

export const lintSection = (config: unknown): LintConfig =>
  pipe(
    Option.fromUndefinedOr(fumxSection(config).lint),
    Option.match({ onNone: (): LintConfig => ({}), onSome: flattenConfig }),
  );

export const songPathspecs = pathspecsOf({ defaults: ["*.fumx"] });
