import { runMainWith, setExitCode } from "@r_masseater/node-repo/node-main";
import { summaryOf } from "@r_masseater/vpa";
import { renderFindings } from "@r_masseater/vpa/run";
import { Console, Effect, Option, Path, Array as Arr, String as Str, pipe } from "effect";
import { Argument, Command, Flag } from "effect/cli";

import { DEFAULT_MODEL, detect, findingsOf } from "#/detect-injection/index.ts";
import { AUTO } from "#/document/index.ts";
import { PRODUCT_NAME, cutoffFor, openRouter } from "#/judge/index.ts";
import pkg from "#package.json" with { type: "json" };

import { readInput } from "./read-input.ts";

/** @hime5 injection-bisect.injection-bisect-command.command */
const command = Command.make(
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
      const path = yield* Path.Path;
      const rendered = yield* renderFindings(path.resolve("."), findings);
      yield* Console.log(
        pipe(
          [rendered, summaryOf(PRODUCT_NAME, { findings })],
          Arr.filter(Str.isNonEmpty),
          Arr.join("\n\n"),
        ),
      );
      yield* setExitCode(Arr.isReadonlyArrayNonEmpty(findings));
    }),
);

/** @hime5 injection-bisect.injection-bisect-command.program */
const program = Command.run(command, { version: pkg.version });

export const runInjectionBisect = (): void => {
  runMainWith({ serviceName: PRODUCT_NAME, services: openRouter })(program);
};
