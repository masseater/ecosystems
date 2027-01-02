import { burn } from "@kenjiuno/msgreader/lib/Burner.js";
import type { Entry } from "@kenjiuno/msgreader/lib/Burner.js";
import { TypeEnum } from "@kenjiuno/msgreader/lib/Reader.js";
import { Effect, Option, String as Str } from "effect";
import { expect, test } from "vite-plus/test";

import { readDocument } from "./index.ts";

/** @hime5 injection-bisect.test.outlook.start */
const START = 0;

/** @hime5 injection-bisect.test.outlook.no-code-point */
const NO_CODE_POINT = 0;

/** @hime5 injection-bisect.test.outlook.index */
const INDEX = {
  subject: 1,
  body: 2,
  namedDirectory: 3,
  embeddedDirectory: 4,
  unnamedDirectory: 5,
  namedFile: 6,
  namedData: 7,
  embeddedName: 8,
  embeddedData: 9,
  unnamedData: 10,
} as const;

const utf16Of = (text: string): Uint8Array =>
  new Uint8Array(
    Uint16Array.from(Str.split("")(text), (letter) =>
      Option.getOrElse(Str.codePointAt(START)(letter), () => NO_CODE_POINT),
    ).buffer,
  );

const documentEntry = (name: string, content: Uint8Array): Entry => ({
  name,
  type: TypeEnum.DOCUMENT,
  length: content.length,
  binaryProvider: (): Uint8Array => content,
});

const directoryEntry = (name: string, children: readonly number[]): Entry => ({
  name,
  type: TypeEnum.DIRECTORY,
  length: 0,
  children: [...children],
});

const messageWithAttachments = (): Uint8Array =>
  burn([
    {
      name: "Root Entry",
      type: TypeEnum.ROOT,
      length: 0,
      children: [
        INDEX.subject,
        INDEX.body,
        INDEX.namedDirectory,
        INDEX.embeddedDirectory,
        INDEX.unnamedDirectory,
      ],
    },
    documentEntry("__substg1.0_0037001F", utf16Of("subject")),
    documentEntry("__substg1.0_1000001F", utf16Of("hello body")),
    directoryEntry("__attach_version1.0_#00000000", [INDEX.namedFile, INDEX.namedData]),
    directoryEntry("__attach_version1.0_#00000001", [INDEX.embeddedName, INDEX.embeddedData]),
    directoryEntry("__attach_version1.0_#00000002", [INDEX.unnamedData]),
    documentEntry("__substg1.0_3707001F", utf16Of("secret.txt")),
    documentEntry("__substg1.0_37010102", new Uint8Array()),
    documentEntry("__substg1.0_3001001F", utf16Of("Embedded message")),
    documentEntry("__substg1.0_37010102", new Uint8Array()),
    documentEntry("__substg1.0_37010102", new Uint8Array()),
  ]);

test("lists every Outlook attachment as unreadable, including unnamed attachments", () =>
  Effect.runPromise(
    Effect.gen(function* attachments() {
      const document = yield* readDocument({
        bytes: messageWithAttachments(),
        name: "a.msg",
      });

      expect(document.unreadable).toStrictEqual([
        { name: "secret.txt", reason: "attachment is not read" },
        { name: "Embedded message", reason: "attachment is not read" },
        { name: "attachment 3", reason: "attachment is not read" },
      ]);
    }),
  ));
