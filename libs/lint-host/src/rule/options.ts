import { Option, Predicate, pipe } from "effect";

import type { RuleOptions } from "./setting.ts";

/** @hime5 lint-host.options.number-option */
export interface NumberOption {
  readonly key: string;
  readonly fallback: number;
}

export const numberOption =
  ({ key, fallback }: NumberOption) =>
  (options: RuleOptions): number =>
    pipe(
      Option.fromNullishOr(options[key]),
      Option.filter(Predicate.isNumber),
      Option.getOrElse(() => fallback),
    );
