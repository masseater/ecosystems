import { Effect, FileSystem, Option, Path } from "effect";

import { SLIDE, browserCall, printedDeck } from "./browser.ts";
import { readDeck } from "./deck.ts";
import { renderDeck, script } from "./render.ts";

const writePdf = Effect.fn(function* writePdf(htmlPath: string, pdfPath: string) {
  const page = yield* printedDeck(htmlPath);
  yield* browserCall(() =>
    page.pdf({
      path: pdfPath,
      width: `${SLIDE.width}px`,
      height: `${SLIDE.height}px`,
      printBackground: true,
      preferCSSPageSize: true,
    }),
  );
}, Effect.scoped);

const pdfOf = Effect.fn(function* pdfOf(outDir: string, htmlPath: string, wanted: boolean) {
  const path = yield* Path.Path;
  if (!wanted) {
    return Option.none<string>();
  }
  const pdfPath = path.join(outDir, "slides.pdf");
  yield* writePdf(htmlPath, pdfPath);
  return Option.some(pdfPath);
});

const writtenDeck = Effect.fn(function* writtenDeck(outlineFile: string, outDir: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* fs.makeDirectory(outDir, { recursive: true });
  const deck = yield* readDeck(outlineFile);
  const htmlPath = path.join(outDir, "index.html");
  const scriptPath = path.join(outDir, "script.md");
  yield* fs.writeFileString(htmlPath, renderDeck(deck));
  yield* fs.writeFileString(scriptPath, script(deck));
  return { htmlPath, scriptPath };
});

/** @internal */
export const writeSlides = Effect.fn(function* writeSlides(
  outlineFile: string,
  outDir: string,
  pdf: boolean,
) {
  const { htmlPath, scriptPath } = yield* writtenDeck(outlineFile, outDir);
  const pdfPath = yield* pdfOf(outDir, htmlPath, pdf);
  return {
    file_path: htmlPath,
    script: scriptPath,
    ...Option.match(pdfPath, { onNone: () => ({}), onSome: (file) => ({ pdf: file }) }),
  };
});
