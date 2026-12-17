import { layer as nodeFileSystem } from "@effect/platform-node-shared/NodeFileSystem";
import { layer as nodePath } from "@effect/platform-node-shared/NodePath";
import { findPackageJson } from "@r_masseater/node-repo/kestrion/node";
import { Array as Arr, Effect, FileSystem, Option, Path, String as Str, pipe } from "effect";

import type { RenderError } from "#/errors.ts";
import { failWith } from "#/errors.ts";
import type { Rendered, RenderRequest } from "#/figure/index.ts";
import { compileFigure } from "#/render-figure/index.ts";
import type { Mounted } from "#/render-figure/index.ts";

/** @hime5 tako.render.icon-package */
const ICON_PACKAGE = "@material-symbols/svg-400";

/** @hime5 tako.render.icon-folder */
const ICON_FOLDER = "outlined";

/** @hime5 tako.render.parts-mount */
const PARTS_MOUNT = ".tako";

/** @hime5 tako.render.icons-mount */
const ICONS_MOUNT = "icons";

/** @hime5 tako.render.parts-extension */
const PARTS_EXTENSION = ".typ";

/** @hime5 tako.render.quote-delimiter */
const QUOTE_DELIMITER = '"';

/** @hime5 tako.render.quote-stride */
const QUOTE_STRIDE = 2;

/** @hime5 tako.render.quote-offset */
const QUOTE_OFFSET = 0;

/** @hime5 tako.render.quote-edge */
const QUOTE_EDGE = 1;

/** @hime5 tako.render.one-read-at-a-time */
const SEQUENTIAL = { concurrency: 1 } as const;

/** @hime5 tako.render.services */
type Services = FileSystem.FileSystem | Path.Path;

const folderContaining = (resolved: string): Effect.Effect<string, RenderError, Path.Path> =>
  Effect.gen(function* resolveFolder() {
    const path = yield* Path.Path;
    const file = yield* path.fromFileUrl(new URL(resolved));
    return path.dirname(file);
  }).pipe(Effect.mapError(failWith));

const isWordChar = (ch: string): boolean =>
  (ch >= "a" && ch <= "z") || (ch >= "0" && ch <= "9") || ch === "_";

const isIconWord = (part: string): boolean =>
  Str.isNonEmpty(part) && pipe(Arr.fromIterable(part), Arr.every(isWordChar));

const quotedWords = (source: string): readonly string[] =>
  pipe(
    Str.split(QUOTE_DELIMITER)(source),
    Arr.drop(QUOTE_EDGE),
    Arr.dropRight(QUOTE_EDGE),
    Arr.filter((_part, index) => index % QUOTE_STRIDE === QUOTE_OFFSET),
    Arr.filter(isIconWord),
    Arr.dedupe,
  );

const readInto = (
  from: string,
  to: string,
): Effect.Effect<Mounted, RenderError, FileSystem.FileSystem> =>
  FileSystem.FileSystem.pipe(
    Effect.flatMap((fileSystem) => fileSystem.readFile(from)),
    Effect.mapBoth({ onSuccess: (content) => ({ path: to, content }), onFailure: failWith }),
  );

const mountParts = (root: string): Effect.Effect<readonly Mounted[], RenderError, Services> =>
  Effect.gen(function* mountPartFiles() {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const partsFolder = yield* folderContaining(
      import.meta.resolve("@r_masseater/tako/typ/theme.typ"),
    );
    const names = yield* fileSystem.readDirectory(partsFolder).pipe(Effect.mapError(failWith));
    return yield* Effect.forEach(
      pipe(
        names,
        Arr.filter((name): boolean => Str.endsWith(PARTS_EXTENSION)(name)),
      ),
      (name) => readInto(path.join(partsFolder, name), path.join(root, PARTS_MOUNT, name)),
      SEQUENTIAL,
    );
  });

const mountIcons = (
  source: string,
  root: string,
): Effect.Effect<readonly Mounted[], RenderError, Services> =>
  Effect.gen(function* mountIconFiles() {
    const path = yield* Path.Path;
    const packageFolder = yield* pipe(
      findPackageJson(ICON_PACKAGE, import.meta.url),
      Option.map((manifest) => path.dirname(manifest)),
      Effect.fromOption,
      Effect.mapError(() => failWith(`${ICON_PACKAGE} is not installed`)),
    );
    const found = yield* Effect.forEach(
      quotedWords(source),
      (word) =>
        readInto(
          path.join(packageFolder, ICON_FOLDER, `${word}.svg`),
          path.join(root, PARTS_MOUNT, ICONS_MOUNT, `${word}.svg`),
        ).pipe(Effect.option),
      SEQUENTIAL,
    );
    return Arr.getSomes(found);
  });

const renderWithServices = (
  request: RenderRequest,
): Effect.Effect<Rendered, RenderError, Services> =>
  Effect.gen(function* renderInApp() {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const file = path.resolve(request.file);
    const root = path.dirname(file);
    const source = yield* fileSystem.readFileString(file).pipe(Effect.mapError(failWith));
    const parts = yield* mountParts(root);
    const icons = yield* mountIcons(source, root);
    return yield* compileFigure({ ...request, file, root, mounted: Arr.appendAll(parts, icons) });
  });

export const renderFigure = (request: RenderRequest): Promise<Rendered> =>
  Effect.runPromise(renderWithServices(request).pipe(Effect.provide([nodeFileSystem, nodePath])));
