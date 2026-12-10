import {
  Cause,
  Effect,
  Exit,
  Function as Fn,
  Layer,
  ManagedRuntime,
  Option,
  String as Str,
  pipe,
} from "effect";
import { FetchHttpClient } from "effect/http";
import { OtlpSerialization, OtlpTracer } from "effect/observability";
import { createFileSystemLayer } from "tsrs/fs";
import { API } from "tsrs/sync";
import type { Project, Snapshot } from "tsrs/sync";

import { internProgram } from "./compat.ts";
import type { CompatProgram } from "./compat.ts";

/** @hime5 oxlint-typed-rules.program.tracing */
const tracing = OtlpTracer.layerFromConfig({
  resource: { serviceName: "oxlint-typed-rules" },
}).pipe(Layer.provide(OtlpSerialization.layerJson), Layer.provide(FetchHttpClient.layer));

/** @hime5 oxlint-typed-rules.program.runtime */
const runtime = ManagedRuntime.make(tracing);

/** @hime5 oxlint-typed-rules.program.overlay */
export interface Overlay {
  readonly fileName: string;
  readonly text: string;
}

const startApi = (): API => {
  const started = new API();
  process.once("beforeExit", () => {
    started.close();
    Effect.runFork(runtime.disposeEffect);
  });
  return started;
};

/** @hime5 oxlint-typed-rules.program.api */
const api = startApi();

/** @hime5 oxlint-typed-rules.program.snapshots */
const snapshots = new Map<API, Snapshot>([[api, api.createSnapshot()]]);

const currentSnapshot = (): Snapshot =>
  snapshots.getOrInsertComputed(api, () => api.createSnapshot());

const matchesText = (project: Project, overlay: Overlay): boolean =>
  Option.fromNullishOr(project.program.getSourceFile(overlay.fileName)).pipe(
    Option.exists((sourceFile) => sourceFile.text === overlay.text),
  );

/** @hime5 oxlint-typed-rules.program.start */
const START = 0;

const directoryOf = (fileName: string): string =>
  pipe(
    Str.lastIndexOf("/")(fileName),
    Option.match({
      onNone: () => ".",
      onSome: (slash) => Str.slice(START, slash)(fileName),
    }),
  );

const directoryProjects = Fn.memoize(
  (_snapshot: Snapshot): Map<string, Project> => new Map<string, Project>(),
);

const defaultProject = (snapshot: Snapshot, fileName: string): Option.Option<Project> =>
  Option.fromNullishOr(snapshot.getDefaultProjectForFile(fileName)).pipe(
    Option.map((project) => {
      directoryProjects(snapshot).set(directoryOf(fileName), project);
      return project;
    }),
  );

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

const projectOfFile = (overlay: Overlay): Effect.Effect<Option.Option<Project>> =>
  Effect.suspend(() =>
    Option.match(currentProject(overlay), {
      onSome: Effect.succeedSome,
      onNone: () => openFile(overlay),
    }),
  );

export const programFor = (overlay: Overlay): Option.Option<CompatProgram> =>
  Exit.match(runtime.runSyncExit(projectOfFile(overlay)), {
    onSuccess: Option.map(internProgram),
    onFailure: (cause) => {
      throw Cause.squash(cause);
    },
  });
