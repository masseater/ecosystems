import { describe, expect, it } from "@effect/vitest";
import { mockIPC } from "@tauri-apps/api/mocks";
import { Array as Arr, Deferred, Effect, Option, Record as Rec, Schema, pipe } from "effect";
import { AtomRegistry } from "effect/reactivity";

import { ApiFailed } from "#/media-notes/index.ts";
import type { Opened } from "#/media-notes/index.ts";
import { openedAtom } from "#/media/index.ts";
import { chooseFileAtom, openFileAtom, openLinkAtom, refusedAtom } from "#/open-media/open.ts";

/** @hime5 desktop-shell.test.open.answer */
type Answer = Deferred.Deferred<unknown, ApiFailed>;

/** @hime5 desktop-shell.test.open.answers */
type Answers = Readonly<Record<string, Answer>>;

const [ASK] = Arr.empty();

/** @hime5 desktop-shell.test.open.cancelled */
const cancelled = Schema.decodeEffect(Schema.fromJsonString(Schema.Null))("null").pipe(
  Effect.orDie,
);

const media = (id: string): Opened => ({
  media: { source: { site: "file", id }, title: id, artist: "" },
  location: id,
});

const titleOf = (registry: AtomRegistry.AtomRegistry): Option.Option<string> =>
  pipe(
    registry.get(openedAtom),
    Option.map(({ media: { title } }) => title),
  );

const refusal = (registry: AtomRegistry.AtomRegistry): Option.Option<string> =>
  pipe(
    registry.get(refusedAtom),
    Option.map(({ message }) => message),
  );

const backed = Effect.fn(function* backed() {
  const answers: Answers = {
    open_link: yield* Deferred.make<unknown, ApiFailed>(),
    open_file: yield* Deferred.make<unknown, ApiFailed>(),
    choose_file: yield* Deferred.make<unknown, ApiFailed>(),
  };
  const services = yield* Effect.context();
  Reflect.set(globalThis, "window", globalThis);
  mockIPC((command) =>
    Rec.get(answers, command).pipe(
      Effect.fromOption,
      Effect.flatMap(Deferred.await),
      Effect.runPromiseWith(services),
    ),
  );
  const registry = AtomRegistry.make();
  registry.mount(openLinkAtom);
  registry.mount(openFileAtom);
  registry.mount(chooseFileAtom);
  return { answers, registry };
});

const answered = Effect.fn(function* answered(
  { answers, registry }: Readonly<{ answers: Answers; registry: AtomRegistry.AtomRegistry }>,
  command: string,
  answer: Effect.Effect<unknown, ApiFailed>,
) {
  const waiting = yield* Effect.fromOption(Rec.get(answers, command));
  yield* Deferred.complete(waiting, answer);
  const atom = { open_link: openLinkAtom, open_file: openFileAtom, choose_file: chooseFileAtom }[
    command
  ];
  yield* AtomRegistry.getResult(registry, atom ?? openLinkAtom, { suspendOnWaiting: true }).pipe(
    Effect.exit,
  );
});

describe("open media", () => {
  it.effect("keeps the file opened last when an earlier link answers after it", () =>
    Effect.gen(function* overtaking() {
      const app = yield* backed();
      app.registry.set(openLinkAtom, "https://youtu.be/dQw4w9WgXcQ");
      app.registry.set(openFileAtom, "/cut.mp4");
      yield* answered(app, "open_file", Effect.succeed(media("cut.mp4")));
      yield* answered(app, "open_link", Effect.succeed(media("song")));

      expect(titleOf(app.registry)).toStrictEqual(Option.some("cut.mp4"));
    }),
  );

  it.effect("drops the refusal of a link once a file is opened", () =>
    Effect.gen(function* refusing() {
      const app = yield* backed();
      app.registry.set(openLinkAtom, "https://example.com");
      yield* answered(app, "open_link", ApiFailed.make({ message: "no" }));

      expect(refusal(app.registry)).toStrictEqual(Option.some("no"));

      app.registry.set(chooseFileAtom, ASK);
      yield* answered(app, "choose_file", Effect.succeed(media("cut.mp4")));

      expect(refusal(app.registry)).toStrictEqual(Option.none());
      expect(titleOf(app.registry)).toStrictEqual(Option.some("cut.mp4"));
    }),
  );

  it.effect("keeps opening a link when the file dialog is cancelled", () =>
    Effect.gen(function* cancelling() {
      const app = yield* backed();
      app.registry.set(openLinkAtom, "https://youtu.be/dQw4w9WgXcQ");
      app.registry.set(chooseFileAtom, ASK);
      yield* answered(app, "choose_file", cancelled);
      yield* answered(app, "open_link", Effect.succeed(media("song")));

      expect(titleOf(app.registry)).toStrictEqual(Option.some("song"));
    }),
  );
});
