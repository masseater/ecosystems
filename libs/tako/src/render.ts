import { layer as nodeFileSystem } from "@effect/platform-node-shared/NodeFileSystem";
import { layer as nodePath } from "@effect/platform-node-shared/NodePath";
import { findPackageJson } from "@r_masseater/node-repo/kestrion/node";
import {
  Array as Arr,
  Effect,
  FileSystem,
  Match,
  Option,
  Path,
  Predicate,
  Record as Rec,
  String as Str,
  pipe,
} from "effect";

import type { RenderError } from "#/errors.ts";
import { failWith } from "#/errors.ts";
import type { Rendered, RenderRequest } from "#/figure/index.ts";
import { readFigure } from "#/language/index.ts";
import type { Read } from "#/language/index.ts";
import type { Figure } from "#/language/vocabulary.ts";
import { compileFigure } from "#/render-figure/index.ts";
import type { Mounted } from "#/render-figure/index.ts";

/** @hime5 tako.render.encoder-main */
const encoder = new TextEncoder();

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

/** @hime5 tako.render.icon-field */
const ICON_FIELD = "icon";

/** @hime5 tako.render.default-icon */
const DEFAULT_ICON = "person";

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

const iconsIn = (value: unknown): readonly string[] => {
  if (Arr.isArray(value)) {
    return pipe(value, Arr.flatMap(iconsIn));
  }
  if (!Predicate.isReadonlyObject(value)) {
    return [];
  }
  return pipe(
    Rec.toEntries(value),
    Arr.flatMap(([key, held]) => {
      if (key === ICON_FIELD && Predicate.isString(held)) {
        return [held];
      }
      return iconsIn(held);
    }),
  );
};

const figureOf = (file: string): Effect.Effect<Read, RenderError, FileSystem.FileSystem> =>
  FileSystem.FileSystem.pipe(
    Effect.flatMap((fileSystem) => fileSystem.readFileString(file)),
    Effect.flatMap((source) => readFigure(source, file)),
    Effect.mapError(failWith),
  );

const iconsOf = (figure: Figure): readonly string[] =>
  Match.value(figure).pipe(
    Match.tag("isotype", ({ icon }) => [icon ?? DEFAULT_ICON]),
    Match.orElse(iconsIn),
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
  words: readonly string[],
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
      Arr.dedupe(words),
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
    const path = yield* Path.Path;
    const draft = path.resolve(request.file);
    const root = path.dirname(draft);
    const { figure, typst } = yield* figureOf(draft);
    const main = { path: `${draft}.typ`, content: encoder.encode(typst) };
    const parts = yield* mountParts(root);
    const icons = yield* mountIcons(iconsOf(figure), root);
    const mounted = [...parts, ...icons, main];
    return yield* compileFigure({ ...request, file: main.path, root, mounted });
  });

export const renderFigure = (request: RenderRequest): Promise<Rendered> =>
  Effect.runPromise(renderWithServices(request).pipe(Effect.provide([nodeFileSystem, nodePath])));
