import { Array as Arr, Option, pipe } from "effect";

/** @hime5 lint-host.diagnostic.reportable */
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

export const diagnosticDetail = (diagnostic: Reportable): string =>
  pipe(
    [diagnostic.detail, diagnostic.context],
    Arr.flatMap((part) => Option.toArray(Option.fromNullishOr(part))),
    Arr.filter((part) => part !== ""),
    Arr.map((part) => ` [${part}]`),
    Arr.join(""),
  );

export const formatDiagnostic = (diagnostic: Reportable): string => {
  const column = pipe(
    Option.fromNullishOr(diagnostic.column),
    Option.map((value) => `:${String(value)}`),
    Option.getOrElse(() => ""),
  );
  return `${diagnostic.path}:${String(diagnostic.line)}${column} ${diagnostic.severity} ${diagnostic.rule} ${diagnostic.message}${diagnosticDetail(diagnostic)}`;
};

/** @hime5 lint-host.diagnostic.not-utf8 */
export interface NotUtf8 {
  readonly path: string;
  readonly line: number;
  readonly column: number;
  readonly rule: string;
  readonly message: string;
  readonly severity: "error";
}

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
