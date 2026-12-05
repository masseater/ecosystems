import { Option } from "effect";

import type { FinalConfig } from "./config-sections.ts";

const BUILT = Symbol.for("@r_masseater/msch/built-config");

/**
 * Keeps the config that repositoryConfig last returned in this process, so the disabled-rule check can compare the config Vite+ resolves with what msch built from the same options.
 */
export const recordBuilt = <Config extends FinalConfig>(config: Config): Config => {
  Reflect.set(globalThis, BUILT, config);
  return config;
};

/** @internal */
export const forgetBuilt = (): void => {
  Reflect.deleteProperty(globalThis, BUILT);
};

/** @internal */
export const lastBuilt = (): Option.Option<FinalConfig> =>
  Option.fromNullishOr<FinalConfig>(Reflect.get(globalThis, BUILT));
