import { runMainWith } from "@r_masseater/masseater-utils/node-main";
import manifest from "@r_masseater/mdlct/package.json" with { type: "json" };
import { Array as Arr, Boolean as Bool, Console, Effect, Layer, Option, Path, pipe } from "effect";
import { Argument, Command } from "effect/cli";
import { Digest } from "effect/crypto";

import {
  WaybackClient,
  archiveRepository,
  archivedLine,
  snapshotOf,
} from "#/features/archive-links/index.ts";
import { checkRepository } from "#/features/check-skills/index.ts";
import type { Finding } from "#/features/check-skills/index.ts";
import { generateIntent } from "#/features/generate-intent/index.ts";

const lineOf = (finding: Finding): string =>
  `${finding.file}:${finding.line} ${finding.rule} ${finding.message}`;

const report = Effect.fn("report")(function* report(findings: readonly Finding[], passed: string) {
  yield* Effect.forEach(findings, (finding) => Console.error(lineOf(finding)), {
    concurrency: 1,
    discard: true,
  });
  yield* Bool.match(Arr.isReadonlyArrayNonEmpty(findings), {
    onTrue: () => Effect.fail(`${findings.length} problem(s) in skills`),
    onFalse: () => Console.log(passed),
  });
});

const check = Effect.fn("check")(function* check(directory: string) {
  const path = yield* Path.Path;
  const findings = yield* checkRepository(path.resolve(directory));
  yield* report(findings, "skills follow the mdlct dialect");
});

const intent = Effect.fn("intent")(function* intent(directory: string) {
  const path = yield* Path.Path;
  const written = yield* generateIntent(path.resolve(directory));
  yield* Console.log(`wrote the Intent frontmatter of ${written.length} skill(s)`);
});

const archive = Effect.fn("archive")(function* archive(directory: string) {
  const path = yield* Path.Path;
  const found = yield* archiveRepository(snapshotOf, path.resolve(directory));
  yield* Effect.forEach(found, (entry) => Console.log(archivedLine(entry)), {
    concurrency: 1,
    discard: true,
  });
  const missing = pipe(
    found,
    Arr.filter((entry) => Option.isNone(entry.snapshot)),
  );
  yield* Bool.match(Arr.isReadonlyArrayNonEmpty(missing), {
    onTrue: () => Effect.fail(`${missing.length} page(s) could not be archived`),
    onFalse: () => Console.log(`archived ${found.length} page(s)`),
  });
});

const directoryArgument = Argument.String("directory").pipe(
  Argument.withDescription("Repository to read (default: .)"),
  Argument.withDefault("."),
);

const checkCommand = Command.make("check", { directory: directoryArgument }, (input) =>
  check(input.directory),
);

const intentCommand = Command.make(
  "intent",
  {
    directory: Argument.String("directory").pipe(
      Argument.withDescription("Packed package whose skills get the Intent frontmatter"),
    ),
  },
  (input) => intent(input.directory),
);

const archiveCommand = Command.make("archive", { directory: directoryArgument }, (input) =>
  archive(input.directory),
);

const command = Command.make("mdlct").pipe(
  Command.withSubcommands([checkCommand, archiveCommand, intentCommand]),
);

/** @internal */
export const runCli = (): void => {
  command.pipe(
    Command.run({ version: manifest.version }),
    runMainWith({
      serviceName: "mdlct",
      services: Layer.mergeAll(Digest.layerWebCrypto, WaybackClient),
    }),
  );
};
