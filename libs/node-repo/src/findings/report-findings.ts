import {
  Array as Arr,
  Config,
  Console,
  Effect,
  Path,
  Predicate,
  Runtime,
  Schema,
  String as Str,
  pipe,
} from "effect";
import type { FileSystem } from "effect";

import { CommandName, errorAnnotation, inActions } from "#/run-main/index.ts";

import { placeOf } from "./finding.ts";
import type { Finding, Inspection } from "./finding.ts";
import { distinctInOrder, renderFindings } from "./render.ts";
import { summaryOf } from "./summary.ts";

/** @hime5 node-repo.findings.report-findings.failed */
const FAILED = 1;

/** @hime5 node-repo.findings.report-findings.shown-annotations */
const SHOWN_ANNOTATIONS = 10;

const taggedError = Schema.TaggedError;

class FindingsReported extends taggedError<FindingsReported, { readonly brand: unique symbol }>()(
  "FindingsReported",
  { count: Schema.Int },
) {
  public override readonly [Runtime.errorExitCode] = FAILED;
  public override readonly [Runtime.errorReported] = false;
}

const annotationOf =
  (fileOf: (file: string) => string) =>
  (finding: Finding): string => {
    const { rule, file, line, column, message } = finding;
    if (Predicate.isUndefined(line)) {
      return errorAnnotation(`${placeOf(finding)}: ${message}`, { title: rule });
    }
    return errorAnnotation(message, { file: fileOf(file), line, col: column, title: rule });
  };

const annotated = Effect.fn(function* annotated(root: string, findings: readonly Finding[]) {
  const path = yield* Path.Path;
  const workspace = yield* Config.NonEmptyString("GITHUB_WORKSPACE").pipe(
    Effect.orElseSucceed(() => root),
  );
  const fileOf = (file: string): string => path.relative(workspace, path.resolve(root, file));
  const lines = pipe(findings, Arr.take(SHOWN_ANNOTATIONS), Arr.map(annotationOf(fileOf)));
  yield* Effect.forEach(lines, (line) => Console.log(line), { concurrency: 1, discard: true });
});

/** @stability experimental */
export const reportFindings = (
  inspection: Inspection,
): Effect.Effect<void, FindingsReported, FileSystem.FileSystem | Path.Path> => {
  const findings = distinctInOrder(inspection.findings);
  const rules = pipe(
    findings,
    Arr.map(({ rule }) => rule),
    Arr.dedupe,
  );
  return Effect.gen(function* report() {
    const path = yield* Path.Path;
    const name = yield* CommandName;
    const root = path.resolve(".");
    const text = yield* renderFindings(root, findings);
    yield* Console.log(
      pipe(
        [text, summaryOf(name, { ...inspection, findings })],
        Arr.filter(Str.isNonEmpty),
        Arr.join("\n\n"),
      ),
    );
    yield* Effect.when(annotated(root, findings), inActions);
    if (Arr.isReadonlyArrayNonEmpty(findings)) {
      return yield* FindingsReported.make({ count: findings.length });
    }
    return yield* Effect.void;
  }).pipe(
    Effect.withSpan("reportFindings", {
      attributes: {
        "findings.count": findings.length,
        "findings.rules": rules,
      },
    }),
  );
};
