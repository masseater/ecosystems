import { Array as Arr, Option, pipe } from "effect";

/** A problem a linter reports, ready to print. */
export interface Reportable {
  readonly path: string;
  readonly line: number;
  readonly column?: number | undefined;
  readonly rule: string;
  readonly message: string;
  readonly detail?: string | undefined;
  readonly context?: string | undefined;
  readonly severity: string;
}

/** Writes the detail and context of a problem in brackets. */
export const diagnosticDetail = (diagnostic: Reportable): string =>
  pipe(
    [diagnostic.detail, diagnostic.context],
    Arr.flatMap((part) => Option.toArray(Option.fromNullishOr(part))),
    Arr.filter((part) => part !== ""),
    Arr.map((part) => ` [${part}]`),
    Arr.join(""),
  );

/** Writes a problem as one line with its place, severity, rule and message. */
export const formatDiagnostic = (diagnostic: Reportable): string => {
  const column = pipe(
    Option.fromNullishOr(diagnostic.column),
    Option.map((value) => `:${String(value)}`),
    Option.getOrElse(() => ""),
  );
  return `${diagnostic.path}:${String(diagnostic.line)}${column} ${diagnostic.severity} ${diagnostic.rule} ${diagnostic.message}${diagnosticDetail(diagnostic)}`;
};

/** A problem with a file that is not valid UTF-8. */
export interface NotUtf8 {
  readonly path: string;
  readonly line: number;
  readonly column: number;
  readonly rule: string;
  readonly message: string;
  readonly severity: "error";
}

/** Reports a file a linter cannot read because it is not UTF-8. */
export const notUtf8 =
  (tool: string) =>
  (path: string): NotUtf8 => ({
    path,
    line: 1,
    column: 1,
    rule: "utf8",
    message: `The file is not valid UTF-8, so ${tool} cannot read it`,
    severity: "error",
  });
