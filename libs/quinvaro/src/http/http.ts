import type { Duration } from "effect";
import { Array as Arr, Effect, Number as Num, Option, Schedule, String as Str, pipe } from "effect";

/** @hime5 quinvaro.http.ok-first */
const OK_FIRST = 200;

/** @hime5 quinvaro.http.ok-last */
const OK_LAST = 299;

/** @hime5 quinvaro.http.bearer-prefix */
const BEARER_PREFIX = "Bearer ";

/** @hime5 quinvaro.http.data-prefix */
const DATA_PREFIX = "data:";

/** @hime5 quinvaro.http.line-break */
const LINE_BREAK = "\n";

/** @hime5 quinvaro.http.answered */
export interface Answered<TextError> {
  readonly status: number;
  readonly text: Effect.Effect<string, TextError>;
}

/** @hime5 quinvaro.http.serving-options */
export interface ServingOptions {
  readonly timeout: Duration.Input;
  readonly poll?: Duration.Input;
  readonly fetch?: typeof globalThis.fetch;
}

const isOk = (status: number): boolean =>
  Num.between(status, { minimum: OK_FIRST, maximum: OK_LAST });

export const okOr =
  <Failure>(toError: (status: number, body: string) => Failure) =>
  <TextError, Response extends Answered<TextError>>(
    response: Response,
  ): Effect.Effect<Response, Failure> => {
    if (isOk(response.status)) {
      return Effect.succeed(response);
    }
    return response.text.pipe(
      Effect.orElseSucceed(() => ""),
      Effect.flatMap((body) => Effect.fail(toError(response.status, body))),
    );
  };

const answers = (url: string, fetch: typeof globalThis.fetch): Effect.Effect<void, string> =>
  Effect.tryPromise({ try: () => fetch(url), catch: String }).pipe(
    Effect.filterOrFail(
      (response) => isOk(response.status),
      (response) => `${response.status}`,
    ),
    Effect.asVoid,
  );

export const isServing = (
  url: string,
  { timeout, poll, fetch = globalThis.fetch }: ServingOptions,
): Effect.Effect<boolean> =>
  pipe(
    Option.fromNullishOr(poll),
    Option.match({
      onNone: () => answers(url, fetch),
      onSome: (every) => answers(url, fetch).pipe(Effect.retry(Schedule.spaced(every))),
    }),
    Effect.timeoutOption(timeout),
    Effect.map(Option.isSome),
    Effect.orElseSucceed(() => false),
  );

export const bearerToken = (request: Request): Option.Option<string> =>
  pipe(
    Option.fromNullishOr(request.headers.get("authorization")),
    Option.filter(Str.startsWith(BEARER_PREFIX)),
    Option.map(Str.slice(BEARER_PREFIX.length)),
  );

export const sseData = (text: string): readonly string[] =>
  pipe(
    Str.split(text, LINE_BREAK),
    Arr.map((line) =>
      pipe(
        Option.liftPredicate(line, Str.startsWith(DATA_PREFIX)),
        Option.map((data) => Str.trim(Str.slice(DATA_PREFIX.length)(data))),
      ),
    ),
    Arr.getSomes,
  );
