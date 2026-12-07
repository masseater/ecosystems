import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import {
  Array as Arr,
  Effect,
  FileSystem,
  Option,
  Path,
  Result,
  String as Str,
  pipe,
} from "effect";

import type { RenderError } from "#/errors.ts";
import { failWith } from "#/errors.ts";
import type { Rendered, RenderRequest } from "#/figure/index.ts";
import { compileFigure } from "#/render-figure/index.ts";
import type { Mounted } from "#/render-figure/index.ts";

/**
 * Material Symbols style whose SVG icons figures may use.
 * @hime5 tako.render.icon-folder
 */
const ICON_FOLDER = "outlined";

/**
 * Folder next to the figure where the Typst parts and icons are made visible to the compiler.
 * @hime5 tako.render.parts-mount
 */
const PARTS_MOUNT = ".tako";

/**
 * Folder inside the parts mount that holds the icons a figure names.
 * @hime5 tako.render.icons-mount
 */
const ICONS_MOUNT = "icons";

/**
 * Extension of the Typst part files that are mounted.
 * @hime5 tako.render.parts-extension
 */
const PARTS_EXTENSION = ".typ";

/**
 * Name of the regex group capturing a quoted word.
 * @hime5 tako.render.word-group
 */
const WORD_GROUP = "word";

/**
 * Finds quoted lowercase words in a figure, each a possible icon name.
 * @hime5 tako.render.quoted-word
 */
const QUOTED_WORD = /"(?<word>[a-z0-9_]+)"/gv;

/**
 * Runs file reads one at a time.
 * @hime5 tako.render.one-read-at-a-time
 */
const SEQUENTIAL = { concurrency: 1 } as const;

/** File system and path services that rendering needs. */
type Services = FileSystem.FileSystem | Path.Path;

/** Folder of a file given as a resolved module URL. */
const folderContaining = (resolved: string): Effect.Effect<string, RenderError, Path.Path> =>
  Effect.gen(function* resolveFolder() {
    const path = yield* Path.Path;
    const file = yield* path.fromFileUrl(new URL(resolved));
    return path.dirname(file);
  }).pipe(Effect.mapError(failWith));

/** Every distinct quoted word in a figure's source. */
const quotedWords = (source: string): readonly string[] =>
  pipe(
    Arr.fromIterable(Str.matchAll(QUOTED_WORD)(source)),
    Arr.filterMap((match) =>
      pipe(
        Option.fromNullishOr(match.groups),
        Option.flatMap((groups) => Option.fromNullishOr(groups[WORD_GROUP])),
        Option.match({ onNone: () => Result.fail(match), onSome: Result.succeed }),
      ),
    ),
    Arr.dedupe,
  );

/** Reads a file and mounts its bytes at another path for the compiler. */
const readInto = (
  from: string,
  to: string,
): Effect.Effect<Mounted, RenderError, FileSystem.FileSystem> =>
  FileSystem.FileSystem.pipe(
    Effect.flatMap((fileSystem) => fileSystem.readFile(from)),
    Effect.mapBoth({ onSuccess: (content) => ({ path: to, content }), onFailure: failWith }),
  );

/** Mounts every Typst part of the package beside the figure. */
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

/** Mounts the icon SVGs that the figure names, skipping words that are not icons. */
const mountIcons = (
  source: string,
  root: string,
): Effect.Effect<readonly Mounted[], RenderError, Services> =>
  Effect.gen(function* mountIconFiles() {
    const path = yield* Path.Path;
    const packageFolder = yield* folderContaining(
      import.meta.resolve("@material-symbols/svg-400/package.json"),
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

/** Reads a figure, mounts its parts and icons, and compiles it. */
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

/** Renders a Typst figure to SVG or PDF from plain JavaScript. */
export const renderFigure = (request: RenderRequest): Promise<Rendered> =>
  Effect.runPromise(renderWithServices(request).pipe(Effect.provide(nodeServices)));
