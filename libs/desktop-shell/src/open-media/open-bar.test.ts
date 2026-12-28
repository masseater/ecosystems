import { describe, expect, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { Story } from "effect/ui/testing";

import type { Opened } from "#/media-notes/media-protocol.ts";
import { ApiFailed } from "#/media-notes/media.ts";
import { MediaNotes, MediaNotesMessage } from "#/notes/media-notes.ts";

import { ChooseFile } from "./choose-file.ts";
import { OpenBar } from "./open-bar.ts";
import { OpenFile } from "./open-file.ts";
import { OpenLink } from "./open-link.ts";

/** @hime5 desktop-shell.test.open-bar.props */
const PROPS = { files: true, label: "Link" };

/** @hime5 desktop-shell.test.open-bar.nothing */
const NOTHING = { opened: Option.none(), range: Option.none(), seek: { to: 0, count: 0 } };

const media = (id: string): Opened => ({
  media: { source: { site: "file", id }, title: id, artist: "" },
  location: id,
});

const opening = Effect.fn(function* opening() {
  const story = yield* Story.make(OpenBar, PROPS);
  return story.shared(MediaNotes, NOTHING);
});

describe("OpenBar", () => {
  it.effect("keeps the file opened last when an earlier link answers after it", () =>
    Effect.gen(function* overtaking() {
      const story = yield* opening();
      story
        .send({ _tag: "UpdatedLink", link: "https://youtu.be/dQw4w9WgXcQ" })
        .send({ _tag: "SubmittedLink" })
        .keepPending(OpenLink)
        .send({ _tag: "DroppedFile", path: "/cut.mp4" })
        .resolve(OpenFile, media("cut.mp4"))
        .sent(MediaNotes, MediaNotesMessage.OpenedMedia({ opened: media("cut.mp4") }))
        .resolve(OpenLink, media("song"));

      expect(story.model.refusal).toStrictEqual(Option.none());
    }),
  );

  it.effect("drops the refusal of a link once a file is opened", () =>
    Effect.gen(function* refusing() {
      const story = yield* opening();
      story.send({ _tag: "SubmittedLink" }).fail(OpenLink, ApiFailed.make({ message: "no" }));

      expect(story.model.refusal).toStrictEqual(Option.some({ asked: "link", message: "no" }));

      story
        .send({ _tag: "ClickedChooseFile" })
        .resolve(ChooseFile, Option.some(media("cut.mp4")))
        .sent(MediaNotes, MediaNotesMessage.OpenedMedia({ opened: media("cut.mp4") }));

      expect(story.model.refusal).toStrictEqual(Option.none());
    }),
  );
});

describe("OpenBar with the file dialog", () => {
  it.effect("keeps opening a link when the file dialog is cancelled", () =>
    Effect.gen(function* cancelling() {
      const story = yield* opening();
      story
        .send({ _tag: "SubmittedLink" })
        .keepPending(OpenLink)
        .send({ _tag: "ClickedChooseFile" })
        .resolve(ChooseFile, Option.none())
        .resolve(OpenLink, media("song"))
        .sent(MediaNotes, MediaNotesMessage.OpenedMedia({ opened: media("song") }));
    }),
  );

  it.effect("ignores a chosen file once a link was opened while the dialog was up", () =>
    Effect.gen(function* overtaken() {
      const story = yield* opening();
      story
        .send({ _tag: "ClickedChooseFile" })
        .keepPending(ChooseFile)
        .send({ _tag: "SubmittedLink" })
        .resolve(OpenLink, media("song"))
        .sent(MediaNotes, MediaNotesMessage.OpenedMedia({ opened: media("song") }))
        .resolve(ChooseFile, Option.some(media("cut.mp4")));
    }),
  );
});
