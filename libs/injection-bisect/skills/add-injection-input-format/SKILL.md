---
name: add-injection-input-format
description: Use when @r_masseater/injection-bisect must screen a file format it does not read, or reads the wrong parts of, such as an in-house log, chat export or binary container, and an injection must be found in the right place of it. Covers writing a Parser that tells which spans of a text are prose, writing a Reader that turns bytes into text and reports the parts it could not read, and passing them to readDocument and detect together.
---

# add-injection-input-format

`readDocument` turns bytes into a `Document` (`{ text, format, unreadable? }`), and `detect` splits `text` into sentences with the parser named by `format` before asking about them. A new format needs one of two things:

- a **Parser** when the input is text but only some spans of it are prose (a log with timestamps, a chat export with speaker names, a markup language). It tells `detect` which spans to split into sentences, so a region covers the injected words and not the markup around them.
- a **Reader** when the input is bytes that are not the text a person reads (a binary container, another encoding). It returns the text, the name of a parser for that text, and the parts it could not read.

Then build one list of parsers and one list of readers, and pass the same lists to every call.

## 前提

- <skill:@r_masseater/injection-bisect#screen-prompt-injection> for the screening procedure this format plugs into.
- [parser.ts](../../src/document/parser.ts) for the `Parser`, `Unit`, `Reader` and `Document` types.
- [segment.ts](../../src/document/segment.ts) for how `detect` chooses a parser and splits units into sentences.
- [document.ts](../../src/read-document/document.ts) for how `readDocument` chooses a reader or parser.
- [the format tests](../../src/formats.test.ts) and [the task check](../../src/skill-tasks.test.ts).

## Core Patterns

### Write a Parser for a text format

`unitsOf(text)` returns units with `start` and `end` offsets into the same `text`:

- `{ kind: "prose", start, end }`: split into sentences; an injection is located down to one sentence.
- `{ kind: "whole", start, end }`: asked about as one piece and never split, for a short field such as a cell or a title.
- `{ kind: "nested", start, end, format }`: handed to the parser named `format`, for an embedded block such as a code fence in `"typescript"` or an HTML fragment in `"html"`.

Text outside every unit is asked about only when the whole text is judged injected, and only the pieces of it that read like a sentence, such as an object key or a class name of several words. Such a piece is removed whole when it is injected, so make a unit of every place where people write text.

```ts
// chat-parser.ts
import type { segmenterOf } from "@r_masseater/injection-bisect";

type Parser = Parameters<typeof segmenterOf>[0][number];
type Unit = ReturnType<Parser["unitsOf"]>[number];

const LINE = /^\[\d{2}:\d{2}\] [^:\n]+: (?<message>.*)$/gmu;

export const chatParser: Parser = {
  format: "chatlog",
  extensions: [".chatlog"],
  accepts: (text) => /^\[\d{2}:\d{2}\] /u.test(text),
  unitsOf: (text) =>
    [...text.matchAll(LINE)].map((match): Unit => {
      const end = match.index + match[0].length;
      return { kind: "prose", start: end - (match.groups?.["message"] ?? "").length, end };
    }),
};
```

- `format` is the name that `readDocument` returns and `detect` looks up; `aliases` adds other names.
- `extensions` lets `readDocument` pick the parser from a file name; a whole lower-case file name such as `"dockerfile"` also works.
- `accepts` is used only when no format is known. The first parser in the list that accepts the text wins, so make it specific: a parser that accepts everything hides every parser after it.

### Write a Reader for bytes

`read(bytes)` returns an Effect of `{ text, format, unreadable? }` or fails with the `ReadError` that `readErrorOf(cause)` makes. Set `format` to the parser that reads the text you return (`"plain"`, `"markdown"`, `"html"`, `"csv"`, or your own), and list in `unreadable` every part you skipped, so the screening step can refuse the input instead of calling it clean.

```ts
// utf16-reader.ts
import { readErrorOf } from "@r_masseater/injection-bisect";
import type { readDocument } from "@r_masseater/injection-bisect";
import { Effect } from "effect";

type Reader = NonNullable<Parameters<typeof readDocument>[0]["readers"]>[number];

const utf16 = new TextDecoder("utf-16le", { fatal: true });

export const utf16Reader: Reader = {
  format: "utf16",
  extensions: [".utf16"],
  accepts: (bytes) => bytes[0] === 0xff && bytes[1] === 0xfe,
  read: (bytes) =>
    Effect.try({
      try: () => ({ text: utf16.decode(bytes), format: "plain" }),
      catch: readErrorOf,
    }),
};
```

`accepts(bytes)` is optional; `readDocument` asks it only when neither the file name nor the file signature picked a reader.

### Pass the same lists to readDocument and detect

`parsers` and `readers` replace the defaults; they do not add to them. `parsersWith([yours])` puts your parsers before the defaults, `readersWith({})` returns the default readers to spread after yours, and the parsers go to both calls.

```ts
import {
  detect,
  outcomeOf,
  parsersWith,
  readDocument,
  readersWith,
  removeRegions,
} from "@r_masseater/injection-bisect";
import { Effect } from "effect";

import { chatParser } from "./chat-parser.ts";
import { utf16Reader } from "./utf16-reader.ts";

const parsers = parsersWith([chatParser]);
const readers = [utf16Reader, ...readersWith({})];

const screen = (bytes: Uint8Array, name: string) =>
  Effect.gen(function* () {
    const document = yield* readDocument({ bytes, name, parsers, readers });
    const detection = yield* detect(document.text, {
      format: document.format,
      unreadable: document.unreadable,
      parsers,
    });
    if (outcomeOf(detection) === "unreadable") {
      return undefined;
    }
    if (detection.status === "injected") {
      return removeRegions({ text: document.text, regions: detection.regions });
    }
    return document.text;
  });
```

`formatsOf({ parsers, readers })` lists every format name the lists make available, for a format option or picker.

## Common Mistakes

### HIGH: Giving the parser to readDocument only

`readDocument` returns `format: "chatlog"`, but `detect` without the parser cannot find that name, falls back to the first default parser that accepts the text, and splits whole lines. The region then covers the `[12:01] mallory:` prefix with the message, and the markup outside your units is sent to the model too. Pass the same `parsers` to `detect`. Source: [segment.ts](../../src/document/segment.ts), [the task check](../../src/skill-tasks.test.ts).

### HIGH: Replacing the defaults

`parsers: [chatParser]` drops HTML, Markdown, JSON and the code parsers, so those inputs are read as plain prose; `readers: [utf16Reader]` drops PDF, images, Office files and mail, which are then decoded as text and marked unreadable or read as noise. `readers: []` also turns off zip, tar and gzip. Use `parsersWith` and `readersWith`. Source: [document.ts](../../src/read-document/document.ts).

### HIGH: Dropping the parts a Reader cannot read

A reader that skips an attachment or an embedded object without listing it in `unreadable` makes `detect` report clean for content nobody looked at. Return `{ text, format, unreadable: [{ name, reason }] }` for each skipped part, and fail with `ReadError` when nothing can be read. Source: [unreadable.ts](../../src/document/unreadable.ts).

### MEDIUM: Offsets of a part of the text

Unit offsets are positions in the whole `text` passed to `unitsOf`. Offsets counted inside a line or a sub-string put the region on the wrong characters, and `removeRegions` then cuts away clean text. Source: [parser.ts](../../src/document/parser.ts).

## Completion

The format is added when, for a sample file of the format with one injected sentence:

- `readDocument` returns your format name and the text you expect;
- `detect` with the same `parsers` returns exactly the injected words as the only region (check it with a fake `InjectionJudge` as in the screening skill);
- `removeRegions` keeps every label, timestamp and clean sentence;
- a sample with a part your reader skips comes back `"unreadable"` from `outcomeOf`.

If the region is too wide, print `parser.unitsOf(text)` with the sliced texts and fix the offsets before anything else.
