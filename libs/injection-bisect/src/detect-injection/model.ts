import { Array as Arr, String as Str, pipe } from "effect";

import { INCEPTION_PREFIX } from "#/judge/index.ts";

/** @hime5 injection-bisect.model.default-model */
export const DEFAULT_MODEL = "respan/span-01-lite";

/** @hime5 injection-bisect.model.min-branches */
export const MIN_BRANCHES = 2;

/** @hime5 injection-bisect.model.separating-providers */
const SEPARATING_PROVIDERS = ["typesafe/", INCEPTION_PREFIX] as const;

export const branchesFor = (sentenceCount: number): number =>
  Math.max(MIN_BRANCHES, Math.ceil(Math.sqrt(sentenceCount)));

export const asksTogether = (model: string): boolean =>
  pipe(
    SEPARATING_PROVIDERS,
    Arr.some((provider) => Str.startsWith(provider)(model)),
  );

export const defaultModel = (): string => DEFAULT_MODEL;
