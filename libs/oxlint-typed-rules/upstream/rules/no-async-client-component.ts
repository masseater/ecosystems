import plugin from "@r_masseater/oxlint-typed-rules/tanstack-start";
import { Option, Record } from "effect";

/** @hime5 oxlint-typed-rules.upstream-rules.no-async-client-component.name Name of the TanStack Start rule that forbids an async client component. */
export const name = "no-async-client-component";

/** @hime5 oxlint-typed-rules.upstream-rules.no-async-client-component.rule The ported TanStack Start rule that forbids an async client component. */
export const rule = Record.get(plugin.rules, name).pipe(
  Option.getOrThrowWith(() => new Error(`rule ${name} is missing`)),
);
