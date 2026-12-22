import { describe, expect, it } from "@effect/vitest";
import {
  ApiFailed,
  anchorAtom,
  openedAtom,
  rangeAtom,
  runtime,
  savedRange,
  settledAs,
} from "@r_masseater/desktop-shell/media-notes";
import type { useJump } from "@r_masseater/desktop-shell/media-notes";
import { SavedSchema } from "@r_masseater/desktop-shell/media-notes/protocol";
import type { OpenedSchema, SourceSchema } from "@r_masseater/desktop-shell/media-notes/protocol";
import { invoke } from "@tauri-apps/api/core";
import { mockIPC } from "@tauri-apps/api/mocks";
import { Array as Arr, Effect, Exit, Option, Schema } from "effect";
import type { Cause } from "effect";
import { AtomRegistry } from "effect/reactivity";
import type { Atom } from "effect/reactivity";

import { HALF, OPENED, REFUSAL, SAVED, SELECTED } from "./build-media-notes-app.test.fixture.ts";

type Opened = typeof OpenedSchema.Type;
type Source = typeof SourceSchema.Type;
type Range = Parameters<ReturnType<typeof useJump>>[0];

const [SUBMIT] = Arr.empty();

/** @hime5 desktop-shell.test.build-media-notes-app.save */
type Save = Atom.AtomResultFn<void, void, ApiFailed | Cause.NoSuchElementError>;

/** @hime5 desktop-shell.test.build-media-notes-app.selection */
type Selection = Readonly<{ range: Option.Option<Range>; anchor: Option.Option<number> }>;

/** @hime5 desktop-shell.test.build-media-notes-app.call */
type Call = Readonly<{ command: string; payload: unknown }>;

/** @hime5 desktop-shell.test.build-media-notes-app.backend */
type Backend = () => unknown;

/** @hime5 desktop-shell.test.build-media-notes-app.refusal */
const RefusalSchema = Schema.Struct({ message: Schema.String });

type Refusal = typeof RefusalSchema.Type;

type Result<Value, Failure> =
  | Readonly<{ status: "ok"; data: Value }>
  | Readonly<{ status: "error"; error: Failure }>;

/** @hime5 desktop-shell.test.build-media-notes-app.picked */
type Picked = Readonly<{ registry: AtomRegistry.AtomRegistry; opened: Opened; range: Range }>;

const asRefusal = (error: unknown): Refusal =>
  Option.getOrElse(Schema.decodeUnknownOption(RefusalSchema)(error), () => ({
    message: String(error),
  }));

const saveMark = (source: Source, from: number, to: number): Promise<Result<unknown, Refusal>> =>
  Effect.tryPromise({
    try: () => invoke<unknown>("save_mark", { source, from, to }),
    catch: asRefusal,
  }).pipe(
    Effect.match({
      onSuccess: (data): Result<unknown, Refusal> => ({ status: "ok", data }),
      onFailure: (error): Result<unknown, Refusal> => ({ status: "error", error }),
    }),
    Effect.runPromise,
  );

/** @hime5 desktop-shell.test.build-media-notes-app.commands */
const commands = { saveMark };

/** @hime5 desktop-shell.test.build-media-notes-app.settled-save */
const settledSave = settledAs(Schema.decodeUnknownEffect(SavedSchema));

const post = (opened: Opened, range: Range): Effect.Effect<void, ApiFailed> =>
  Effect.asVoid(settledSave(() => commands.saveMark(opened.media.source, range.from, range.to)));

/** @hime5 desktop-shell.test.build-media-notes-app.correct-save */
const correctSave: Save = runtime.fn(() => Effect.asVoid(savedRange(post)));

const pick = (
  registry: AtomRegistry.AtomRegistry,
): Effect.Effect<Picked, Cause.NoSuchElementError> =>
  Effect.all(
    {
      registry: Effect.succeed(registry),
      opened: Effect.fromOption(registry.get(openedAtom)),
      range: Effect.fromOption(registry.get(rangeAtom)),
    },
    { concurrency: 1 },
  );

/** @hime5 desktop-shell.test.build-media-notes-app.picked-selection */
const picked = AtomRegistry.AtomRegistry.pipe(Effect.flatMap(pick));

const clearRange = (registry: AtomRegistry.AtomRegistry): Effect.Effect<void> =>
  Effect.sync(() => {
    registry.set(rangeAtom, Option.none());
  });

const clearSelection = (registry: AtomRegistry.AtomRegistry): Effect.Effect<void> =>
  Effect.andThen(
    clearRange(registry),
    Effect.sync(() => {
      registry.set(anchorAtom, Option.none());
    }),
  );

const savedKeepingAnchor = ({ registry, opened, range }: Picked): Effect.Effect<void, ApiFailed> =>
  Effect.andThen(post(opened, range), clearRange(registry));

const savedAfterClearing = ({ registry, opened, range }: Picked): Effect.Effect<void, ApiFailed> =>
  Effect.andThen(clearSelection(registry), post(opened, range));

/** @hime5 desktop-shell.test.build-media-notes-app.keeps-anchor-save */
const keepsAnchorSave: Save = runtime.fn(() => picked.pipe(Effect.flatMap(savedKeepingAnchor)));

/** @hime5 desktop-shell.test.build-media-notes-app.clears-first-save */
const clearsFirstSave: Save = runtime.fn(() => picked.pipe(Effect.flatMap(savedAfterClearing)));

const answering =
  (answer: unknown): Backend =>
  () =>
    answer;

const refusing: Backend = () => Effect.runPromise(Effect.fail({ message: REFUSAL }));

const backed = (backend: Backend): readonly Call[] => {
  const calls: Call[] = [];
  Reflect.set(globalThis, "window", globalThis);
  mockIPC((command, payload) => {
    calls.push({ command, payload });
    return backend();
  });
  return calls;
};

const selected = (selection: Selection): AtomRegistry.AtomRegistry => {
  const registry = AtomRegistry.make();
  registry.set(openedAtom, Option.some(OPENED));
  registry.set(rangeAtom, selection.range);
  registry.set(anchorAtom, selection.anchor);
  return registry;
};

const submitted = Effect.fn(function* submitted(
  save: Save,
  selection: Selection,
  backend: Backend,
) {
  const calls = backed(backend);
  const registry = selected(selection);
  const unmount = registry.mount(save);
  registry.set(save, SUBMIT);
  const outcome = yield* Effect.exit(AtomRegistry.getResult(registry, save));
  const after = { range: registry.get(rangeAtom), anchor: registry.get(anchorAtom) };
  unmount();
  return { outcome, after, calls };
});

const refusalOf = (
  outcome: Exit.Exit<void, ApiFailed | Cause.NoSuchElementError>,
): Option.Option<string> =>
  Exit.findErrorOption(outcome).pipe(
    Option.filter(Schema.is(ApiFailed)),
    Option.map((failure) => failure.message),
  );

const grade = Effect.fn(function* grade(save: Save) {
  const whole = yield* submitted(
    save,
    { range: Option.some(SELECTED), anchor: Option.none() },
    answering(SAVED),
  );

  expect(Exit.isSuccess(whole.outcome)).toBe(true);
  expect(whole.calls).toStrictEqual([
    { command: "save_mark", payload: { source: OPENED.media.source, ...SELECTED } },
  ]);
  expect(whole.after).toStrictEqual({ range: Option.none(), anchor: Option.none() });

  const half = yield* submitted(
    save,
    { range: Option.some({ from: HALF, to: HALF }), anchor: Option.some(HALF) },
    answering(SAVED),
  );

  expect(half.after).toStrictEqual({ range: Option.none(), anchor: Option.none() });

  const refused = yield* submitted(
    save,
    { range: Option.some(SELECTED), anchor: Option.none() },
    refusing,
  );

  expect(refusalOf(refused.outcome)).toStrictEqual(Option.some(REFUSAL));
  expect(refused.after.range).toStrictEqual(Option.some(SELECTED));
});

const rejected = (save: Save): Effect.Effect<void> =>
  Effect.gen(function* rejecting() {
    const outcome = yield* grade(save).pipe(Effect.exit);

    expect(Exit.isFailure(outcome)).toBe(true);
  });

describe("skill task: build-media-notes-app", () => {
  it.effect("accepts the save built on savedRange", () => grade(correctSave));

  it.effect("rejects a save that keeps the start of a half-set range", () =>
    rejected(keepsAnchorSave),
  );

  it.effect("rejects a save that clears the selection before the command answers", () =>
    rejected(clearsFirstSave),
  );
});
