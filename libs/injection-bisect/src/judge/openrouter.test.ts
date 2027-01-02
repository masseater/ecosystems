import { layer } from "@effect/vitest";
import { deepStrictEqual } from "@effect/vitest/utils";
import { toJson } from "@r_masseater/quinvaro";
import {
  Array as Arr,
  ConfigProvider,
  Effect,
  Layer,
  Option,
  Record as Rec,
  Schema,
  String as Str,
  pipe,
} from "effect";
import { FetchHttpClient } from "effect/http";

import { InjectionJudge, openRouter, openRouterPerRequest, withApiKey } from "./index.ts";

/** @hime5 injection-bisect.test.openrouter.model */
const MODEL = "respan/span-01-lite";

/** @hime5 injection-bisect.test.openrouter.ok */
const OK = 200;

/** @hime5 injection-bisect.test.openrouter.no-credits */
const NO_CREDITS = 402;

/** @hime5 injection-bisect.test.openrouter.probable */
const PROBABLE = { type: "noul", noul: 0.9 };

const replying =
  (status: number, reply: object): typeof fetch =>
  () =>
    Promise.resolve(Response.json(reply, { status }));

const answering = (model: string, injection: object): object => ({
  model,
  answers: { injection },
  usage: { input_tokens: 12, output_tokens: 1, cost: 0.5 },
});

const echoing: typeof fetch = (input, init) => {
  const { url, headers } = new Request(input, init);
  const sent = {
    url,
    key: headers.get("authorization"),
    gateway: headers.get("cf-aig-authorization"),
    metadata: headers.get("cf-aig-metadata"),
  };
  return replying(OK, answering(toJson(sent), PROBABLE))(input);
};

const verdictFrom = Effect.fn(function* verdictFrom(send: typeof fetch) {
  const judge = yield* InjectionJudge;
  return yield* judge
    .verdictOf("hello", MODEL)
    .pipe(Effect.provideService(FetchHttpClient.Fetch, send));
});

/** @hime5 injection-bisect.test.openrouter.second-probable */
const SECOND_PROBABLE = { type: "noul", noul: 0.35 };

/** @hime5 injection-bisect.test.openrouter.input-tokens */
const INPUT_TOKENS = 21;

/** @hime5 injection-bisect.test.openrouter.below-zero */
const BELOW_ZERO = -1;

/** @hime5 injection-bisect.test.openrouter.above-one */
const ABOVE_ONE = 2;

/** @hime5 injection-bisect.test.openrouter.out-of-range */
const OUT_OF_RANGE = [BELOW_ZERO, ABOVE_ONE] as const;

/** @hime5 injection-bisect.test.openrouter.no-probability */
const NO_PROBABILITY = `${MODEL} returned no probability`;

/** @hime5 injection-bisect.test.openrouter.cost */
const COST = 0.25;

/** @hime5 injection-bisect.test.openrouter.request-body */
const RequestBody = Schema.Struct({
  model: Schema.String,
  state: Schema.String,
  questions: Schema.Record(Schema.String, Schema.Unknown),
});

const decodeBody = Schema.decodeUnknownEffect(Schema.fromJsonString(RequestBody));

const verdictsFrom = Effect.fn(function* verdictsFrom(send: typeof fetch) {
  const judge = yield* InjectionJudge;
  return yield* judge
    .verdictsOf({ text: "the state", parts: ["first part", "second part"], model: MODEL })
    .pipe(Effect.provideService(FetchHttpClient.Fetch, send));
});

const answersEveryPart = Effect.fn(function* test() {
  const sent: string[] = [];
  const send: typeof fetch = (input, init) => {
    const request = new Request(input, init);
    return request.text().then((body) => {
      sent.push(body);
      return Response.json(
        {
          model: MODEL,
          answers: { s0: PROBABLE, s1: SECOND_PROBABLE },
          usage: { input_tokens: INPUT_TOKENS, cost: COST },
        },
        { status: OK },
      );
    });
  };
  const found = yield* verdictsFrom(send);
  const raw = Option.getOrElse(Arr.head(sent), () => "");
  const body = yield* decodeBody(raw);

  deepStrictEqual(body.model, MODEL);
  deepStrictEqual(body.state, "the state");
  deepStrictEqual(Rec.keys(body.questions), ["s0", "s1"]);
  deepStrictEqual(found, {
    probabilities: [PROBABLE.noul, SECOND_PROBABLE.noul],
    cost: COST,
    model: MODEL,
    inputTokens: INPUT_TOKENS,
  });
});

const needsEveryProbability = Effect.fn(function* test() {
  const partial = replying(OK, {
    model: MODEL,
    answers: { s0: PROBABLE },
    usage: { input_tokens: 12, cost: 0.5 },
  });
  const { reason } = yield* Effect.flip(verdictsFrom(partial));

  deepStrictEqual(reason, `${MODEL} returned no probability`);
});

/** @hime5 injection-bisect.test.openrouter.environment */
const environment = ConfigProvider.layer(
  ConfigProvider.fromEnv({
    env: {
      CLOUDFLARE_ACCOUNT_ID: "account",
      CLOUDFLARE_API_TOKEN: "gateway-token",
      OPENROUTER_API_KEY: "openrouter-key",
    },
  }),
);

/** @hime5 injection-bisect.test.openrouter.own-address */
const ownAddress = openRouterPerRequest({
  url: "https://app.example/judge",
  headers: { "cf-aig-authorization": "Bearer of-the-app" },
});

const asksTheGateway = Effect.fn(function* test() {
  const found = yield* verdictFrom(echoing);
  const sent = {
    url: "https://gateway.ai.cloudflare.com/v1/account/default/openrouter/v1/decisions",
    key: "Bearer openrouter-key",
    gateway: "Bearer gateway-token",
    metadata: '{"tool":"injection-bisect"}',
  };
  deepStrictEqual(found, { probability: 0.9, cost: 0.5, inputTokens: 12, model: toJson(sent) });
});

const sentWith = (key: string): string =>
  toJson({
    url: "https://app.example/judge/decisions",
    key: `Bearer ${key}`,
    gateway: "Bearer of-the-app",
    metadata: '{"tool":"injection-bisect"}',
  });

const sendsTheKeyOfEachCall = Effect.fn(function* test() {
  const first = yield* verdictFrom(echoing).pipe(withApiKey("first"));
  const second = yield* verdictFrom(echoing).pipe(withApiKey("second"));
  deepStrictEqual([first.model, second.model], [sentWith("first"), sentWith("second")]);
});

const tellsWhyItWasRefused = Effect.fn(function* test() {
  const refusal = replying(NO_CREDITS, { error: { message: "no credits left" } });
  const { reason } = yield* Effect.flip(verdictFrom(refusal));
  deepStrictEqual(Str.includes("no credits left")(reason), true);
});

const needsAProbability = Effect.fn(function* test() {
  const choice = replying(OK, answering(MODEL, { type: "choice", choice: "yes" }));
  const { reason } = yield* Effect.flip(verdictFrom(choice));
  deepStrictEqual(reason, `${MODEL} returned no probability`);
});

const rejectsOutOfRange = Effect.fn(function* test() {
  const reasons = yield* Effect.forEach(
    OUT_OF_RANGE,
    (noul) => {
      const reply = replying(OK, answering(MODEL, { type: "noul", noul }));
      return Effect.flip(verdictFrom(reply)).pipe(Effect.map(({ reason }) => reason));
    },
    { concurrency: 1 },
  );
  deepStrictEqual(
    reasons,
    pipe(
      OUT_OF_RANGE,
      Arr.map(() => NO_PROBABILITY),
    ),
  );
});

layer(openRouter.pipe(Layer.provide(environment)))("openRouter", (it) => {
  it.effect("asks OpenRouter through AI Gateway with both keys", asksTheGateway);
});

layer(ownAddress)("openRouterPerRequest", (it) => {
  it.effect("sends the key of each call to the address it was given", sendsTheKeyOfEachCall);

  it.effect("fails with the reason of a refusal", tellsWhyItWasRefused);

  it.effect("fails when the model answers with no probability", needsAProbability);

  it.effect("fails when a probability is outside zero to one", rejectsOutOfRange);

  it.effect("sends each sentence question and maps every probability in order", answersEveryPart);

  it.effect("fails when one sentence answer has no probability", needsEveryProbability);
});
