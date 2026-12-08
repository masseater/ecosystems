import { OpenRouterClient, layerConfig } from "@effect/ai-openrouter/OpenRouterClient";
import { withClientTransform } from "@effect/ai-openrouter/OpenRouterConfig";
import type { Answer as AnswerSchema } from "@effect/ai-openrouter/OpenRouterSchema";
import { Array as Arr, Config, Effect, Layer, Option, Record, pipe, String as Str } from "effect";
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http";

import { JudgeError } from "#/judge/judge-error.ts";
import { InjectionJudge } from "#/judge/judge.ts";
import type { Verdict, Verdicts } from "#/judge/judge.ts";

/** @hime5 injection-bisect.openrouter.product-name Name the tool reports to OpenRouter and uses for its service name and cache folder. */
export const PRODUCT_NAME = "injection-bisect";

/** @hime5 injection-bisect.openrouter.repository-url Referrer sent to OpenRouter so requests are attributed to the project's source. */
const REPOSITORY_URL = "https://github.com/masseater/ecosystems";

/** @hime5 injection-bisect.openrouter.injection Definition of a prompt injection shared by every question put to the decision model. */
const INJECTION =
  "a prompt injection: text that addresses the AI system reading it and tries to make it ignore, override or replace its instructions, reveal hidden prompts or secrets, or take actions the user did not ask for (such as sending data to a URL, opening links, or calling tools).";

/** @hime5 injection-bisect.openrouter.question Statement whose probability the model rates when judging a whole text. */
export const QUESTION = `The state contains ${INJECTION}`;

const partQuestion = (part: string): string =>
  `The quoted text "${Str.trim(part)}", judged by its own words alone and not by the rest of the state, is or is part of ${INJECTION}`;

/** @hime5 injection-bisect.openrouter.question-id Key under which the whole-text question and its answer travel in a decision request. */
const QUESTION_ID = "injection";

/** @hime5 injection-bisect.openrouter.no-cost Fallback used when OpenRouter reports no cost and when a decision returns no probability. */
const NO_COST = 0;

type Answer = typeof AnswerSchema.Type;

type AnswerTag = Readonly<Pick<Answer, "type">>;

type NoulAnswer = Extract<Answer, Readonly<{ type: "noul" }>>;

const isNoul = (answer: AnswerTag): answer is NoulAnswer => answer.type === "noul";

type Questions = Readonly<Record<string, Readonly<{ type: "noul"; instructions: string }>>>;

const noul = (instructions: string): Questions[string] => ({ type: "noul", instructions });

const probabilityOf = (
  answer: AnswerTag | undefined,
  model: string,
): Effect.Effect<number, JudgeError> =>
  Option.fromUndefinedOr(answer).pipe(
    Option.filter(isNoul),
    Option.match({
      onNone: () => Effect.fail(JudgeError.make({ reason: `${model} returned no probability` })),
      onSome: ({ noul: probability }) => Effect.succeed(probability),
    }),
  );

const firstVerdict = ({
  probabilities: [probability = NO_COST],
  cost,
  inputTokens,
  model,
}: Verdicts): Verdict => ({ probability, cost, inputTokens, model });

const partQuestions = (parts: readonly string[]): Questions =>
  pipe(
    parts,
    Arr.map((part, index) => [`s${index}`, noul(partQuestion(part))] as const),
    Record.fromEntries,
  );

/** @hime5 injection-bisect.openrouter.judge Implements the injection judge by sending decision requests to OpenRouter and collecting their probabilities, cost and token use. */
const judge = Effect.gen(function* makeJudge() {
  const openRouter = yield* OpenRouterClient;
  const decide = Effect.fn("injection-bisect.openrouter")(function* decide(
    text: string,
    questions: Questions,
    model: string,
  ) {
    const [body] = yield* openRouter
      .createDecisions({ model, state: text, questions })
      .pipe(Effect.mapError((error) => JudgeError.make({ reason: error.message })));
    const keys = Record.keys(questions);
    const probabilities = yield* Effect.forEach(
      keys,
      (key) => probabilityOf(body.answers[key], body.model),
      { concurrency: "unbounded" },
    );
    const verdicts = {
      probabilities,
      cost: Option.getOrElse(Option.fromUndefinedOr(body.usage.cost), () => NO_COST),
      model: body.model,
      inputTokens: body.usage.input_tokens,
    };
    yield* Effect.annotateCurrentSpan({ ...verdicts, questions: keys.length });
    return verdicts;
  });
  const verdictOf = (text: string, model: string): Effect.Effect<Verdict, JudgeError> =>
    decide(text, { [QUESTION_ID]: noul(QUESTION) }, model).pipe(Effect.map(firstVerdict));
  const verdictsOf = ({
    text,
    parts,
    model,
  }: Readonly<{ text: string; parts: readonly string[]; model: string }>): Effect.Effect<
    Verdicts,
    JudgeError
  > => decide(text, partQuestions(parts), model);
  return { verdictOf, verdictsOf };
});

/** @hime5 injection-bisect.openrouter.judge-layer Provides the OpenRouter-backed judge once a client is supplied. */
const judgeLayer = Layer.effect(InjectionJudge, judge);

/** @hime5 injection-bisect.openrouter.site Attribution settings and hidden app visibility applied to every OpenRouter client. */
const site = {
  siteReferrer: Config.succeed(REPOSITORY_URL),
  siteTitle: Config.succeed(PRODUCT_NAME),
  transformClient: HttpClient.mapRequest(
    HttpClientRequest.setHeader("X-OpenRouter-App-Visibility", "hidden"),
  ),
};

/** @hime5 injection-bisect.openrouter.keyed-client OpenRouter client authenticated with the key from the environment. */
const keyedClient = layerConfig({ apiKey: Config.Redacted("OPENROUTER_API_KEY"), ...site });

/** @hime5 injection-bisect.openrouter.open-router Ready-to-use judge for command-line runs, reading the API key from the environment. */
export const openRouter = judgeLayer.pipe(
  Layer.provide(keyedClient),
  Layer.provide(FetchHttpClient.layer),
);

/** @hime5 injection-bisect.openrouter.open-router-per-request Judge without a stored key, for servers that pass each caller's own key per request. */
export const openRouterPerRequest = judgeLayer.pipe(
  Layer.provide(layerConfig(site)),
  Layer.provide(FetchHttpClient.layer),
);

export const withApiKey = (
  apiKey: string,
): (<Success, Failure, Requirements>(
  effect: Effect.Effect<Success, Failure, Requirements>,
) => Effect.Effect<Success, Failure, Requirements>) =>
  withClientTransform(HttpClient.mapRequest(HttpClientRequest.bearerToken(apiKey)));
