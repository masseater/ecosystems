import { describe, expect, it } from "@effect/vitest";
import { tauriAppConfig, tauriAppTasks } from "@r_masseater/desktop-shell/vite";
import { Array as Arr, Effect, Exit, Option, Record as Rec, Schema, pipe } from "effect";
import { defineConfig } from "vite-plus";
import type { UserConfig } from "vite-plus";

import {
  CORRECT_SHELL,
  CREATED_WINDOW_SHELL,
  PORT_MISMATCH_SHELL,
} from "./set-up-desktop-app.test.fixture.ts";

/** @hime5 desktop-shell.test.set-up-desktop-app.window-schema */
const WindowSchema = Schema.Struct({
  label: Schema.String,
  create: Schema.optional(Schema.Boolean),
});

/** @hime5 desktop-shell.test.set-up-desktop-app.updater-schema */
const UpdaterSchema = Schema.Struct({
  pubkey: Schema.NonEmptyString,
  endpoints: Schema.NonEmptyArray(Schema.String),
});

/** @hime5 desktop-shell.test.set-up-desktop-app.tauri-conf-schema */
const TauriConfSchema = Schema.Struct({
  build: Schema.Struct({ devUrl: Schema.String }),
  app: Schema.Struct({ windows: Schema.NonEmptyArray(WindowSchema) }),
  plugins: Schema.Struct({ updater: UpdaterSchema }),
});

/** @hime5 desktop-shell.test.set-up-desktop-app.solution-schema */
const SolutionSchema = Schema.Struct({
  devPort: Schema.Finite,
  tauriConf: TauriConfSchema,
  capability: Schema.Struct({ windows: Schema.Array(Schema.String) }),
});

/** @hime5 desktop-shell.test.set-up-desktop-app.served */
type Served = Readonly<{
  port: Option.Option<number>;
  strictPort: Option.Option<boolean>;
  screen: boolean;
}>;

const viteOf = (devPort: number): UserConfig =>
  defineConfig({
    ...tauriAppConfig({ devPort, viewport: Option.none() }),
    run: { tasks: tauriAppTasks() },
  });

const serverOf = (vite: UserConfig): Served => ({
  port: pipe(
    Option.fromNullishOr(vite.server),
    Option.flatMap((server) => Option.fromNullishOr(server.port)),
  ),
  strictPort: pipe(
    Option.fromNullishOr(vite.server),
    Option.flatMap((server) => Option.fromNullishOr(server.strictPort)),
  ),
  screen: pipe(
    Option.fromNullishOr(vite.run),
    Option.flatMap((run) => Option.fromNullishOr(run.tasks)),
    Option.exists(Rec.has("screen")),
  ),
});

const isHttps = (endpoint: string): boolean => new URL(endpoint).protocol === "https:";

const grade = Effect.fn("grade")(function* grade(solution: unknown) {
  const { devPort, tauriConf, capability } =
    yield* Schema.decodeUnknownEffect(SolutionSchema)(solution);
  const [first] = tauriConf.app.windows;
  const devUrl = new URL(tauriConf.build.devUrl);

  expect(serverOf(viteOf(devPort))).toStrictEqual({
    port: Option.some(Number(devUrl.port)),
    strictPort: Option.some(true),
    screen: true,
  });
  expect(first.create).toBe(false);
  expect(pipe(capability.windows, Arr.contains(first.label))).toBe(true);
  expect(pipe(tauriConf.plugins.updater.endpoints, Arr.every(isHttps))).toBe(true);
});

const rejected = Effect.fn("rejected")(function* rejected(solution: unknown) {
  const outcome = yield* grade(solution).pipe(Effect.exit);

  expect(Exit.isFailure(outcome)).toBe(true);
});

describe("skill task: set-up-desktop-app", () => {
  it.effect("accepts the shell set up as the skill says", () => grade(CORRECT_SHELL));

  it.effect("rejects a first window that Tauri creates itself", () =>
    rejected(CREATED_WINDOW_SHELL),
  );

  it.effect("rejects a Vite port the dev window does not load", () =>
    rejected(PORT_MISMATCH_SHELL),
  );
});
