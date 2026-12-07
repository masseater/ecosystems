import plugin from "@r_masseater/oxlint-typed-rules/tanstack-start";
import { Option, Record } from "effect";

/** @hime5 oxlint-typed-rules.upstream-rules.no-client-code-in-server-component.name */
export const name = "no-client-code-in-server-component";

/** @hime5 oxlint-typed-rules.upstream-rules.no-client-code-in-server-component.rule */
export const rule = Record.get(plugin.rules, name).pipe(
  Option.getOrThrowWith(() => new Error(`rule ${name} is missing`)),
);
