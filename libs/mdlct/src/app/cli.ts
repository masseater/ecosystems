import { sdkAgentQuery } from "@r_masseater/masseater-utils/agent-query";
import { runMainWith } from "@r_masseater/masseater-utils/node-main";
import manifest from "@r_masseater/mdlct/package.json" with { type: "json" };
import { Array as Arr, Boolean as Bool, Console, Effect, Layer, Option, Path, pipe } from "effect";
import { Argument, Command, Flag } from "effect/cli";
import { Digest } from "effect/crypto";

import {
  WaybackClient,
  archiveRepository,
  archivedLine,
  snapshotOf,
} from "#/features/archive-links/index.ts";
import { auditFixtures, auditRepository } from "#/features/audit-skills/index.ts";
import type { AuditFinding } from "#/features/audit-skills/index.ts";
import { checkRepository } from "#/features/check-skills/index.ts";
import type { Finding } from "#/features/check-skills/index.ts";
import { generateIntent } from "#/features/generate-intent/index.ts";

const DEFAULT_CACHE = "node_modules/.cache/mdlct-audit";
const AUDIT_FIXTURES = new URL(
  "./fixtures/audit",
  import.meta.resolve("@r_masseater/mdlct/package.json"),
).pathname;

const lineOf = (finding: Finding | AuditFinding): string =>
  `${finding.file}:${finding.line} ${finding.rule} ${finding.message}`;

const report = Effect.fn("report")(function* report(
  findings: readonly (Finding | AuditFinding)[],
  passed: string,
) {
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

const audit = Effect.fn("audit")(function* audit(directory: string, cache: string) {
  const path = yield* Path.Path;
  const root = path.resolve(directory);
  const findings = yield* auditRepository(sdkAgentQuery, root, path.resolve(root, cache));
  yield* report(findings, "the audit rules found nothing");
});

const auditRules = Effect.fn("auditRules")(function* auditRules(cache: string) {
  const path = yield* Path.Path;
  const mismatches = yield* auditFixtures(sdkAgentQuery, AUDIT_FIXTURES, path.resolve(cache));
  yield* Effect.forEach(
    mismatches,
    (mismatch) =>
      Console.error(
        `${mismatch.rule}: missed ${Arr.join(mismatch.missed, ", ")}; unexpected ${Arr.join(mismatch.unexpected, ", ")}`,
      ),
    { concurrency: 1, discard: true },
  );
  yield* Bool.match(Arr.isReadonlyArrayNonEmpty(mismatches), {
    onTrue: () => Effect.fail(`${mismatches.length} audit rule(s) disagree with their fixtures`),
    onFalse: () => Console.log("every audit rule agrees with its fixtures"),
  });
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

const cacheFlag = Flag.String("cache").pipe(
  Flag.withDescription("Directory that keeps decided answers between runs"),
  Flag.withDefault(DEFAULT_CACHE),
);

const checkCommand = Command.make("check", { directory: directoryArgument }, (input) =>
  check(input.directory),
);

const auditCommand = Command.make(
  "audit",
  { directory: directoryArgument, cache: cacheFlag },
  (input) => audit(input.directory, input.cache),
);

const auditRulesCommand = Command.make("audit-rules", { cache: cacheFlag }, (input) =>
  auditRules(input.cache),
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
  Command.withSubcommands([
    checkCommand,
    archiveCommand,
    auditCommand,
    auditRulesCommand,
    intentCommand,
  ]),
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
