import { layer as nodeFileSystem } from "@effect/platform-node-shared/NodeFileSystem";
import { layer as nodePath } from "@effect/platform-node-shared/NodePath";
import { expect, layer } from "@effect/vitest";
import { Array as Arr, Effect, FileSystem, Layer, Option, Path, Record as Rec, pipe } from "effect";

import { readDeck } from "./deck.ts";
import { renderDeck } from "./render.ts";

/** @hime5 calduren.slides.deck.test.sequential */
const sequential = { concurrency: 1 } as const;
/** @hime5 calduren.slides.deck.test.first */
const FIRST = 0;
/** @hime5 calduren.slides.deck.test.second */
const SECOND = 1;

/** @hime5 calduren.slides.deck.test.services */
const services = Layer.mergeAll(nodeFileSystem, nodePath);

const outlineOf = (groups: string): string =>
  `import { outline } from "@r_masseater/calduren";\nexport default outline({ title: "Deck", groups: [${groups}] });\n`;

const oneSlide = (file: string): string =>
  outlineOf(`{ pages: [{ title: "One", file: "${file}" }] }`);

const fileWritten = Effect.fn(function* fileWritten(
  dir: string,
  [name, text]: readonly [string, string],
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const file = path.join(dir, name);
  yield* fs.makeDirectory(path.dirname(file), { recursive: true });
  yield* fs.writeFileString(file, text);
});

const deckDir = Effect.fn(function* deckDir(files: Readonly<Record<string, string>>) {
  const fs = yield* FileSystem.FileSystem;
  const dir = yield* fs.makeTempDirectoryScoped({ prefix: "calduren-slides-" });
  yield* Effect.forEach(Rec.toEntries(files), (entry) => fileWritten(dir, entry), sequential);
  return dir;
});

const read = Effect.fn(function* read(files: Readonly<Record<string, string>>) {
  const dir = yield* deckDir(files);
  return yield* readDeck(`${dir}/outline.ts`);
});

const refusal = Effect.fn(function* refusal(files: Readonly<Record<string, string>>) {
  const dir = yield* deckDir(files);
  return yield* readDeck(`${dir}/outline.ts`).pipe(
    Effect.as(""),
    Effect.catchTag("DocumentError", (failure) => Effect.succeed(failure.reason)),
  );
});

const bodyAt = (slides: readonly { readonly body: string }[], index: number): string =>
  pipe(
    Arr.get(slides, index),
    Option.map((slide) => slide.body),
    Option.getOrElse(() => ""),
  );

layer(services)("readDeck", (test) => {
  test.effect("keeps the order and groups of the outline and splits off the notes", () =>
    Effect.gen(function* order() {
      const deck = yield* read({
        "outline.ts": outlineOf(
          '{ pages: [{ title: "Cover", file: "a.html" }] }, { title: "Part", pages: [{ title: "Body", file: "b.html" }] }',
        ),
        "a.html": '<section class="cover"><h1>A</h1></section>',
        "b.html":
          '<section><p>B</p><aside class="notes"><p>say B</p></aside><aside class="notes long"><p>and C</p></aside></section>',
      });

      expect(
        pipe(
          deck.slides,
          Arr.map(({ title, group, className, notes }) => ({ title, group, className, notes })),
        ),
      ).toStrictEqual([
        { title: "Cover", group: Option.none(), className: "cover", notes: "" },
        {
          title: "Body",
          group: Option.some("Part"),
          className: "",
          notes: "<p>say B</p>\n<p>and C</p>",
        },
      ]);
      expect(bodyAt(deck.slides, SECOND)).toBe("<p>B</p>");
    }),
  );
});

layer(services)("readDeck assets", (test) => {
  test.effect("puts an image into the HTML and keeps an https link as it is", () =>
    Effect.gen(function* images() {
      const deck = yield* read({
        "outline.ts": oneSlide("one.html"),
        "one.html":
          '<section><img src="img/dot.svg" alt=""><a href="https://example.com/">x</a></section>',
        "img/dot.svg": '<svg xmlns="http://www.w3.org/2000/svg"/>',
      });
      const body = bodyAt(deck.slides, FIRST);

      expect(body).toContain('src="data:image/svg+xml;base64,');
      expect(body).toContain('href="https://example.com/"');
    }),
  );
});

layer(services)("readDeck styles", (test) => {
  test.effect("puts the files that the styles name into the HTML", () =>
    Effect.gen(function* styles() {
      const deck = yield* read({
        "outline.ts": oneSlide("part/one.html"),
        "part/one.html":
          '<section><div style="background: url(../img/a%20b.svg#x)"></div><style>.b { background: image-set("../img/a b.svg" 1x) }</style></section>',
        "img/a b.svg": '<svg xmlns="http://www.w3.org/2000/svg"/>',
        "face.woff2": "font",
        "deck.css": `/* url(none.png) */ @font-face { src: URL( 'face.woff2' ) format("woff2") } .a { clip-path: url(#c); content: "url(none.png)"; background: url(https://example.com/a.png) }`,
      });
      const body = bodyAt(deck.slides, FIRST);

      expect(body).toMatch(
        /style="background: url\(&quot;data:image\/svg\+xml;base64,[^&]+#x&quot;\)"/u,
      );
      expect(body).toMatch(/image-set\("data:image\/svg\+xml;base64,[^"]+" 1x\)/u);
      expect(deck.css).toBe(
        `/* url(none.png) */ @font-face { src: URL( "data:font/woff2;base64,Zm9udA==" ) format("woff2") } .a { clip-path: url(#c); content: "url(none.png)"; background: url(https://example.com/a.png) }`,
      );
    }),
  );
});

layer(services)("readDeck refusals", (test) => {
  test.effect("refuses what one HTML file cannot hold", () =>
    Effect.gen(function* unheld() {
      const srcset = yield* refusal({
        "outline.ts": oneSlide("one.html"),
        "one.html": '<section><img srcset="a.png 2x"></section>',
      });
      const imported = yield* refusal({
        "outline.ts": oneSlide("one.html"),
        "one.html": "<section></section>",
        "deck.css": '@import "other.css";',
      });

      expect(srcset).toBe("one.html has srcset; a deck stores one image, so write it in src");
      expect(imported).toBe("deck.css has @import; write the styles of a deck in deck.css itself");
    }),
  );

  test.effect(
    "refuses images outside the deck, unsafe schemes, loose slides and missing ones",
    () =>
      Effect.gen(function* refused() {
        const outside = yield* refusal({
          "outline.ts": oneSlide("one.html"),
          "one.html": '<section><img src="../../../../etc/logo.png"></section>',
        });
        const unsafe = yield* refusal({
          "outline.ts": oneSlide("one.html"),
          "one.html": '<section><a href="javascript:alert(1)">x</a></section>',
        });
        const loose = yield* refusal({
          "outline.ts": oneSlide("one.html"),
          "one.html": "<h1>loose</h1>",
        });
        const missing = yield* refusal({ "outline.ts": oneSlide("missing.html") });

        expect(outside).toContain("outside the document folder");
        expect(unsafe).toContain("only http, https, mailto, tel and image data links");
        expect(loose).toContain("one <section>");
        expect(missing).toContain("missing.html");
      }),
  );
});

layer(services)("readDeck ids", (test) => {
  test.effect("refuses an id that two slides have", () =>
    Effect.gen(function* repeated() {
      const twice = yield* refusal({
        "outline.ts": outlineOf(
          '{ pages: [{ title: "A", file: "a.html" }, { title: "B", file: "b.html" }] }',
        ),
        "a.html": '<section><svg><path id="line"/></svg></section>',
        "b.html": '<section><svg><path id="line"/></svg></section>',
      });

      expect(twice).toContain("a.html and b.html both have the id line");
    }),
  );
});

layer(services)("renderDeck of a read deck", (test) => {
  test.effect("pins a message to the bottom and centers a statement slide", () =>
    Effect.gen(function* message() {
      const pinned = yield* read({
        "outline.ts": oneSlide("a.html"),
        "a.html": '<section><p>A</p><p class="message">Point</p></section>',
      });
      const html = renderDeck(pinned);

      expect(html).toContain('<p class="message">Point</p>');
      expect(html).toMatch(/\.slide > \.message \{ position: absolute;[^}]*bottom:/u);
      expect(html).toMatch(/\.slide\.statement \{ display: flex;[^}]*justify-content: center;/u);
      expect(html).toContain(".slide.statement > .message { position: static; }");
    }),
  );
});
