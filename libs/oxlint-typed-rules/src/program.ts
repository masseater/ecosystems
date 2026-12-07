import {
  Cause,
  Effect,
  Exit,
  Function as Fn,
  Layer,
  ManagedRuntime,
  Option,
  String as Str,
} from "effect";
import { FetchHttpClient } from "effect/http";
import { OtlpSerialization, OtlpTracer } from "effect/observability";
import { createFileSystemLayer } from "tsrs/fs";
import { API } from "tsrs/sync";
import type { Project, Snapshot } from "tsrs/sync";

import { internProgram } from "./compat.ts";
import type { CompatProgram } from "./compat.ts";

/**
 * Layer that exports spans of the typed rules over OTLP, configured from the environment.
 * @hime5 oxlint-typed-rules.program.tracing
 */
const tracing = OtlpTracer.layerFromConfig({
  resource: { serviceName: "oxlint-typed-rules" },
}).pipe(Layer.provide(OtlpSerialization.layerJson), Layer.provide(FetchHttpClient.layer));

/**
 * Runtime with tracing that runs the program lookups and is disposed when the process ends.
 * @hime5 oxlint-typed-rules.program.runtime
 */
const runtime = ManagedRuntime.make(tracing);

/** Linted file as oxlint sees it: its name and the text currently being linted. */
export interface Overlay {
  readonly fileName: string;
  readonly text: string;
}

/** Starts the tsrs API and closes it, flushing traces, before the process exits. */
const startApi = (): API => {
  const started = new API();
  process.once("beforeExit", () => {
    started.close();
    Effect.runFork(runtime.disposeEffect);
  });
  return started;
};

/**
 * Shared tsrs API that every typed rule asks for programs.
 * @hime5 oxlint-typed-rules.program.api
 */
const api = startApi();

/**
 * Latest snapshot of the tsrs API, replaced each time a file is opened with new text.
 * @hime5 oxlint-typed-rules.program.snapshots
 */
const snapshots = new Map<API, Snapshot>([[api, api.createSnapshot()]]);

/** Returns the latest snapshot, creating one when none is held. */
const currentSnapshot = (): Snapshot =>
  snapshots.getOrInsertComputed(api, () => api.createSnapshot());

/** Tells whether a project's program holds the file with exactly the text being linted. */
const matchesText = (project: Project, overlay: Overlay): boolean =>
  Option.fromNullishOr(project.program.getSourceFile(overlay.fileName)).pipe(
    Option.exists((sourceFile) => sourceFile.text === overlay.text),
  );

/** Directory part of a file path, used to reuse a project for files in the same directory. */
const directoryOf = (fileName: string): string => Str.replace(/[\\/][^\\/]*$/u, "")(fileName);

/** Cache per snapshot of the project last found for each directory. */
const directoryProjects = Fn.memoize(
  (_snapshot: Snapshot): Map<string, Project> => new Map<string, Project>(),
);

/** Finds the project a snapshot assigns to a file and remembers it for the file's directory. */
const defaultProject = (snapshot: Snapshot, fileName: string): Option.Option<Project> =>
  Option.fromNullishOr(snapshot.getDefaultProjectForFile(fileName)).pipe(
    Option.map((project) => {
      directoryProjects(snapshot).set(directoryOf(fileName), project);
      return project;
    }),
  );

/** Finds a project in the current snapshot whose program already has the file's linted text. */
const currentProject = (overlay: Overlay): Option.Option<Project> => {
  const snapshot = currentSnapshot();
  return Option.fromNullishOr(directoryProjects(snapshot).get(directoryOf(overlay.fileName))).pipe(
    Option.filter((project) => matchesText(project, overlay)),
    Option.orElse(() =>
      defaultProject(snapshot, overlay.fileName).pipe(
        Option.filter((project) => matchesText(project, overlay)),
      ),
    ),
  );
};

/**
 * Opens the file with its linted text in a new snapshot and returns the project that then holds it.
 */
const openFile = (overlay: Overlay): Effect.Effect<Option.Option<Project>> =>
  Effect.sync(() => {
    const updated = currentSnapshot().update({
      openFiles: [overlay.fileName],
      fileSystem: createFileSystemLayer([[overlay.fileName, overlay.text]]),
    });
    snapshots.set(api, updated);
    return defaultProject(updated, overlay.fileName);
  }).pipe(
    Effect.withSpan("oxlint-typed-rules.open-file", {
      attributes: { fileName: overlay.fileName },
    }),
  );

/**
 * Returns a project holding the linted text, opening the file only when no current project matches.
 */
const projectOfFile = (overlay: Overlay): Effect.Effect<Option.Option<Project>> =>
  Effect.suspend(() =>
    Option.match(currentProject(overlay), {
      onSome: Effect.succeedSome,
      onNone: () => openFile(overlay),
    }),
  );

/** Gives the TypeScript program for the linted text of a file, so typed rules can query types. */
export const programFor = (overlay: Overlay): Option.Option<CompatProgram> =>
  Exit.match(runtime.runSyncExit(projectOfFile(overlay)), {
    onSuccess: Option.map(internProgram),
    onFailure: (cause) => {
      throw Cause.squash(cause);
    },
  });
