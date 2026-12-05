import { String as Str, pipe } from "effect";

import manifest from "#package.json" with { type: "json" };
import renovatePreset from "#renovate.json" with { type: "json" };

const GIT_PREFIX = /^git\+/u;
const GIT_SUFFIX = /\.git$/u;
const GITHUB = "https://github.com/";

export const SELF_NAME = manifest.name;

export const SELF_HOMEPAGE = manifest.homepage;

const SELF_DIRECTORY = manifest.repository.directory;

const SELF_REPOSITORY = pipe(
  manifest.repository.url,
  Str.replace(GIT_PREFIX, ""),
  Str.replace(GIT_SUFFIX, ""),
  Str.replace(GITHUB, ""),
);

export const RENOVATE_PRESET = `github>${SELF_REPOSITORY}//${SELF_DIRECTORY}/renovate`;

/**
 * The settings of msch's Renovate preset, so the Renovate check can tell which keys a repository's config sets over them.
 */
export const RENOVATE_PRESET_SETTINGS: Readonly<Record<string, unknown>> = renovatePreset;
