import { describe, expect, it } from "@effect/vitest";
import {
  MediaNotes,
  apiFailed,
  mediaNotesMessage,
  rangeSchema,
  savedSchema,
  settledSave,
  sourceSchema,
} from "@r_masseater/desktop-shell/media-notes";
import { invoke } from "@tauri-apps/api/core";
import { Effect, Exit, Option, Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";

import { OPENED, REFUSAL, SAVED, SELECTED } from "./build-media-notes-app.test.fixture.ts";

/** @hime5 desktop-shell.test.build-media-notes-app.source-schema */
const SourceSchema = sourceSchema();

/** @hime5 desktop-shell.test.build-media-notes-app.range-schema */
const RangeSchema = rangeSchema();

/** @hime5 desktop-shell.test.build-media-notes-app.saved-schema */
const SavedSchema = savedSchema();

/** @hime5 desktop-shell.test.build-media-notes-app.api-failed */
const ApiFailed = apiFailed();

/** @hime5 desktop-shell.test.build-media-notes-app.notes-message */
const MediaNotesMessage = mediaNotesMessage();

/** @hime5 desktop-shell.test.build-media-notes-app.refusal */
const RefusalSchema = Schema.Struct({ message: Schema.String });

type Refusal = typeof RefusalSchema.Type;

type Result<Value, Failure> =
  | Readonly<{ status: "ok"; data: Value }>
  | Readonly<{ status: "error"; error: Failure }>;

const asRefusal = (error: unknown): Refusal =>
  Option.getOrElse(Schema.decodeUnknownOption(RefusalSchema)(error), () => ({
    message: String(error),
  }));

const saveMark = (
  source: typeof SourceSchema.Type,
  from: number,
  to: number,
): Promise<Result<unknown, Refusal>> =>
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

class SaveMark extends Command.Service<SaveMark>()("sketchbook/SaveMark", {
  args: { source: SourceSchema, range: RangeSchema },
  success: SavedSchema,
  error: ApiFailed,
}) {}

/** @hime5 desktop-shell.test.build-media-notes-app.saving */
const saving = SaveMark.toLayer(({ source, range }) =>
  settledSave(() => commands.saveMark(source, range.from, range.to)),
);

/** @hime5 desktop-shell.test.build-media-notes-app.message */
const SaveFormMessage = UiSchema.TaggedEnum({
  SubmittedSave: {},
  SucceededSaveMark: { range: RangeSchema },
  FailedSaveMark: { message: Schema.String },
});

/** @hime5 desktop-shell.test.build-media-notes-app.fault */
const FaultSchema = Schema.Literals(["clears-first", "silent", "none"]);

type Fault = typeof FaultSchema.Type;

/** @hime5 desktop-shell.test.build-media-notes-app.save-form */
const SaveForm = Html.component({
  name: "SaveForm",
  props: Schema.Struct({ fault: FaultSchema }),
  model: Schema.Struct({ refusal: Schema.Option(Schema.String) }),
  message: SaveFormMessage,
  reads: { notes: MediaNotes },
})
  .make({
    init: () => ({ refusal: Option.none() }),
    update: {
      SubmittedSave: (step) =>
        Option.match(Option.all([step.reads.notes.opened, step.reads.notes.range]), {
          onNone: () => step.model,
          onSome: ([opened, range]) => {
            const started = step.evolve({ refusal: Option.none() }).run(
              SaveMark.make({ source: opened.media.source, range }).pipe(
                Command.match({
                  onSuccess: () => SaveFormMessage.SucceededSaveMark({ range }),
                  onFailure: ({ message }) => SaveFormMessage.FailedSaveMark({ message }),
                }),
              ),
            );
            if (step.props.fault === "clears-first") {
              return started.send(MediaNotes, MediaNotesMessage.SavedRange({ range }));
            }
            return started;
          },
        }),
      SucceededSaveMark: (step, { range }) => {
        if (step.props.fault === "clears-first") {
          return step.model;
        }
        return step.send(MediaNotes, MediaNotesMessage.SavedRange({ range }));
      },
      FailedSaveMark: (step, { message }) => {
        if (step.props.fault === "silent") {
          return step.model;
        }
        return step.evolve({ refusal: Option.some(message) });
      },
    },
    view: (html, { refusal }) => {
      const save = html.button
        .attr("type", "submit")
        .disabled(html.isRunning(SaveMark) || Option.isNone(html.reads.notes.range))
        .children("保存");
      return html.form.on("submit", SaveFormMessage.SubmittedSave()).children(
        save,
        refusal.pipe(
          Option.map((shown) => html.p.attr("role", "alert").children(shown)),
          Option.getOrNull,
        ),
      );
    },
  })
  .pipe(Component.provide(saving));

/** @hime5 desktop-shell.test.build-media-notes-app.selection */
const SELECTION = {
  opened: Option.some(OPENED),
  range: Option.some(SELECTED),
  seek: { to: 0, count: 0 },
};

/** @hime5 desktop-shell.test.build-media-notes-app.save-button */
const SAVE = HtmlLocator.role("button", { name: "保存" });

const grade = (fault: Fault): Effect.Effect<void> =>
  Effect.gen(function* grading() {
    const saved = yield* HtmlScene.make(SaveForm, { fault });
    saved
      .shared(MediaNotes, SELECTION)
      .click(SAVE)
      .expectExact(SaveMark)
      .resolve(SaveMark, SAVED)
      .sent(MediaNotes, MediaNotesMessage.SavedRange({ range: SELECTED }));

    const refused = yield* HtmlScene.make(SaveForm, { fault });
    refused
      .shared(MediaNotes, SELECTION)
      .click(SAVE)
      .fail(SaveMark, ApiFailed.make({ message: REFUSAL }))
      .expect(HtmlLocator.role("alert"))
      .toHaveText(REFUSAL)
      .expect(SAVE)
      .toBeEnabled();
  }).pipe(Effect.scoped);

const rejected = (fault: Fault): Effect.Effect<void> =>
  Effect.gen(function* rejecting() {
    const outcome = yield* grade(fault).pipe(Effect.exit);

    expect(Exit.isFailure(outcome)).toBe(true);
  });

describe("skill task: build-media-notes-app", () => {
  it.effect("accepts a form that tells MediaNotes the range after the save succeeds", () =>
    grade("none"),
  );

  it.effect("rejects a form that clears the range before the command answers", () =>
    rejected("clears-first"),
  );

  it.effect("rejects a form that hides the refusal of the command", () => rejected("silent"));
});
