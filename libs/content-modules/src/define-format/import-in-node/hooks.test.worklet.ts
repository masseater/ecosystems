import { toJson } from "@r_masseater/quinvaro";
import { Effect, String as Str } from "effect";

import { runNow } from "#/run-now.ts";

import { registerFormat } from "./hooks.ts";

runNow(
  registerFormat(
    {
      name: "upper",
      extension: ".upper",
      unreadable: "export {};",
      read: ({ content }) => {
        if (Str.startsWith("leave")(content)) {
          return Effect.callback(() => {
            queueMicrotask(() => {
              throw new Error("left");
            });
          });
        }
        if (Str.includes("!")(content)) {
          return Effect.succeed({ issues: [{ start: 4, end: 5, message: "no shouting" }] });
        }
        return Effect.succeed({
          code: `export default ${toJson(Str.toUpperCase(content))};\n`,
          declaration: [],
        }).pipe(Effect.delay("1 millis"));
      },
    },
    import.meta.url,
  ),
);
