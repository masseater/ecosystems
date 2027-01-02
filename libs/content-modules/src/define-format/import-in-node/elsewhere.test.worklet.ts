import { Console, Effect } from "effect";

import { runNow } from "#/run-now.ts";

import { registerFormat } from "./hooks.ts";

/** @hime5 content-modules.test.elsewhere.module */
const MODULE = "data:text/javascript,export default 1;";

runNow(
  registerFormat(
    {
      name: "upper",
      extension: ".upper",
      unreadable: "export {};",
      read: () => Effect.succeed({ issues: [] }),
    },
    MODULE,
  ),
);

/** @hime5 content-modules.test.elsewhere.greeting */
const GREETING = new URL("./fixtures/greeting.upper", import.meta.url);

/** @hime5 content-modules.test.elsewhere.outcome */
const outcome = Effect.tryPromise({ try: () => import(GREETING.href), catch: String }).pipe(
  Effect.match({ onFailure: (reason) => reason, onSuccess: () => "imported" }),
  Effect.flatMap(Console.log),
);

await Effect.runPromise(outcome);
