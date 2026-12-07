import plugin from "@r_masseater/oxlint-typed-rules/tanstack-start";
import { Option, Record } from "effect";

/** @hime5 oxlint-typed-rules.upstream-rules.no-async-client-component.name */
export const name = "no-async-client-component";

/** @hime5 oxlint-typed-rules.upstream-rules.no-async-client-component.rule */
export const rule = Record.get(plugin.rules, name).pipe(
  Option.getOrThrowWith(() => new Error(`rule ${name} is missing`)),
);
