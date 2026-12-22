import { reportFindings } from "@r_masseater/node-repo/findings";
import { Effect, Option } from "effect";
import { Argument, Command, Flag } from "effect/cli";

import { DEFAULT_MODEL, detect, findingsOf } from "#/detect-injection/index.ts";
import { AUTO } from "#/document/index.ts";
import { PRODUCT_NAME, cutoffFor, openRouter } from "#/judge/index.ts";

import { readInput } from "./read-input.ts";

/**
 * @hime5 injection-bisect.injection-bisect-command.command
 * @internal
 */
export const command = Command.make(
  PRODUCT_NAME,
  {
    text: Argument.String("text").pipe(Argument.optional),
    file: Flag.String("file").pipe(Flag.optional),
    format: Flag.String("format").pipe(Flag.withDefault(AUTO)),
    model: Flag.String("model").pipe(Flag.withDefault(DEFAULT_MODEL)),
    cutoff: Flag.Finite("cutoff").pipe(Flag.optional),
  },
  ({ text, file, format, model, cutoff }) =>
    Effect.gen(function* inspect() {
      const input = yield* readInput({ text, file, format });
      const detection = yield* detect(input.text, {
        model,
        format: input.format,
        unreadable: input.unreadable,
        cutoff: Option.getOrElse(cutoff, () => cutoffFor(model)),
      });
      const findings = findingsOf(
        detection,
        input.text,
        Option.getOrElse(file, () => "text"),
      );
      yield* reportFindings({ findings });
    }),
).pipe(Command.provide(openRouter));
