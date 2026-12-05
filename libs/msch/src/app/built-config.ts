import { Array as Arr, Option, pipe } from "effect";

import type { FinalConfig } from "./config-sections.ts";

declare global {
  /** The config that repositoryConfig last returned in this process, or none since msch last forgot it. */
  var mschBuiltConfig: readonly FinalConfig[] | undefined;
}

/**
 * Keeps the config that repositoryConfig returns, so the disabled-rule check can compare the config Vite+ resolves with what msch built from the same options.
 * @internal
 */
export const recordBuilt = <Config extends FinalConfig>(config: Config): Config => {
  globalThis.mschBuiltConfig = [config];
  return config;
};

/** @internal */
export const forgetBuilt = (): void => {
  globalThis.mschBuiltConfig = [];
};

/** @internal */
export const lastBuilt = (): Option.Option<FinalConfig> =>
  pipe(Option.fromUndefinedOr(globalThis.mschBuiltConfig), Option.flatMap(Arr.head));
