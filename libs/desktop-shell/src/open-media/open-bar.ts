import { Button } from "@r_masseater/dorvelin";
import { Layer, Number as Num, Option, Schema, Stream } from "effect";
import { Command, Component, Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { FolderOpen } from "lucide";

import { Icon } from "#/icon.ts";
import { OpenedSchema } from "#/media-notes/media-protocol.ts";
import { MediaNotes, MediaNotesMessage } from "#/notes/media-notes.ts";

import {
  ChooseFile,
  OpenFile,
  OpenLink,
  choosingFile,
  openingFile,
  openingLink,
} from "./commands.ts";
import type { ApiFailed } from "./commands.ts";
import { droppedFiles } from "./dropped-file.ts";

/** @hime5 desktop-shell.open-bar.open-label */
const OPEN = "開く";

/** @hime5 desktop-shell.open-bar.choose-label */
const CHOOSE = "ファイルを開く";

/** @hime5 desktop-shell.open-bar.asked */
const AskedSchema = Schema.Literals(["link", "file"]);

/** @hime5 desktop-shell.open-bar.refusal */
const RefusalSchema = Schema.Struct({ asked: AskedSchema, message: Schema.String });

/** @hime5 desktop-shell.open-bar.message */
const OpenBarMessage = UiSchema.TaggedEnum({
  UpdatedLink: { link: Schema.String },
  SubmittedLink: {},
  ClickedChooseFile: {},
  DroppedFile: { path: Schema.String },
  SucceededOpen: { turn: Schema.Int, opened: OpenedSchema },
  ChoseFile: { turn: Schema.Int, opened: Schema.Option(OpenedSchema) },
  FailedOpen: { turn: Schema.Int, asked: AskedSchema, message: Schema.String },
});

type Message = typeof OpenBarMessage.Type;

type Opened = typeof OpenedSchema.Type;

const opening = <Services, Shape extends Command.Kind>(
  command: Command.Unmatched<Opened, ApiFailed, Services, Shape>,
  turn: number,
  asked: typeof AskedSchema.Type,
): Command.Issued<Message, Services, Opened, Shape, ApiFailed> =>
  command.pipe(
    Command.match({
      onSuccess: (opened) => OpenBarMessage.SucceededOpen({ turn, opened }),
      onFailure: ({ message }) => OpenBarMessage.FailedOpen({ turn, asked, message }),
    }),
  );

/**
 * A field that opens a typed link, and with `files` a button that opens a
 * chosen file and a drop of a file on the window. It shows the refusal of the
 * last attempt, and when two are opened at once the later one stays.
 *
 * @stability experimental
 */
export const OpenBar = Html.component({
  name: "OpenBar",
  props: Schema.Struct({ files: Schema.Boolean, label: Schema.String }),
  model: Schema.Struct({
    link: Schema.String,
    turn: Schema.Int,
    refusal: Schema.Option(RefusalSchema),
  }),
  message: OpenBarMessage,
  reads: { notes: MediaNotes },
})
  .make({
    init: () => ({ link: "", turn: 0, refusal: Option.none() }),
    update: {
      UpdatedLink: (step, { link }) => step.evolve({ link }),
      SubmittedLink: (step) => {
        const turn = Num.increment(step.model.turn);
        return step
          .evolve({ turn, refusal: Option.none() })
          .run(opening(OpenLink.make({ link: step.model.link }), turn, "link"));
      },
      DroppedFile: (step, { path }) => {
        const turn = Num.increment(step.model.turn);
        return step
          .evolve({ turn, refusal: Option.none() })
          .run(opening(OpenFile.make({ path }), turn, "file"));
      },
      ClickedChooseFile: (step) =>
        step.run(
          ChooseFile.make().pipe(
            Command.match({
              onSuccess: (opened) => OpenBarMessage.ChoseFile({ turn: step.model.turn, opened }),
              onFailure: ({ message }) =>
                OpenBarMessage.FailedOpen({
                  turn: Num.increment(step.model.turn),
                  asked: "file",
                  message,
                }),
            }),
          ),
        ),
      ChoseFile: (step, { turn, opened }) =>
        opened.pipe(
          Option.filter(() => turn === step.model.turn),
          Option.match({
            onNone: () => step.model,
            onSome: (chosen) =>
              step
                .evolve({ turn: Num.increment(turn), refusal: Option.none() })
                .send(MediaNotes, MediaNotesMessage.OpenedMedia({ opened: chosen })),
          }),
        ),
      SucceededOpen: (step, { turn, opened }) => {
        if (turn !== step.model.turn) {
          return step.model;
        }
        return step.send(MediaNotes, MediaNotesMessage.OpenedMedia({ opened }));
      },
      FailedOpen: (step, { turn, asked, message }) => {
        if (turn < step.model.turn) {
          return step.model;
        }
        return step.evolve({ turn, refusal: Option.some({ asked, message }) });
      },
    },
    view: (html, model) => {
      const refusalId = html.id("refusal");
      const choose = html.button.attr("type", "button").children(Icon(html, FolderOpen), CHOOSE);
      const failed = Option.exists(model.refusal, (refusal) => refusal.asked === "link");
      return html.form
        .class("dsh-open-bar")
        .on("submit", OpenBarMessage.SubmittedLink())
        .children(
          html.input
            .attrs({
              type: "url",
              placeholder: "https://",
              "aria-label": html.props.label,
              ...(failed && { "aria-invalid": "true", "aria-describedby": refusalId }),
            })
            .value(model.link)
            .on("input", ({ value }) => OpenBarMessage.UpdatedLink({ link: value })),
          Button(html, {
            element: html.button.attr("type", "submit").children(OPEN),
            props: { pending: html.isRunning(OpenLink) },
          }),
          html.props.files &&
            Button(html, {
              element: choose,
              props: { pending: html.isRunning(ChooseFile) },
              onPress: OpenBarMessage.ClickedChooseFile(),
            }),
          model.refusal.pipe(
            Option.map(({ message }) =>
              html.p.id(refusalId).attr("role", "alert").children(message),
            ),
            Option.getOrNull,
          ),
        );
    },
    subscriptions: ({ props }) => [
      props.files &&
        Subscription.make(
          "dropped-file",
          droppedFiles.pipe(Stream.map((path) => OpenBarMessage.DroppedFile({ path }))),
        ),
    ],
  })
  .pipe(Component.provide(Layer.mergeAll(openingLink, openingFile, choosingFile)));
