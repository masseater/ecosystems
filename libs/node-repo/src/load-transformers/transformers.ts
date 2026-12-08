import { Cache, Duration, Effect, Exit, Layer, Path, Predicate, Schema } from "effect";

import { Engine } from "#/model-engine/index.ts";
import { ModelServerError, VectorsSchema, modelName } from "#/model-server/index.ts";
import type { EmbedPayload, ModelKey, Vectors } from "#/model-server/index.ts";

import { ensureRuntime } from "./runtime.ts";
import type { Services } from "./runtime.ts";

/** @hime5 node-repo.transformers.entry */
const ENTRY = "node_modules/@huggingface/transformers/dist/transformers.node.mjs";

/** @hime5 node-repo.transformers.model-capacity */
const MODEL_CAPACITY = 4;

/** @hime5 node-repo.transformers.library-capacity */
const LIBRARY_CAPACITY = 1;

/** @hime5 node-repo.transformers.library-key */
const LIBRARY_KEY = "transformers";

/** @hime5 node-repo.transformers.tensor */
interface Tensor {
  readonly tolist: () => unknown;
}

/** @hime5 node-repo.transformers.tokenize-options */
interface TokenizeOptions {
  readonly padding: boolean;
  readonly truncation: boolean;
  readonly max_length: number;
}

/** @hime5 node-repo.transformers.tokenize */
type Tokenize = (texts: readonly string[], options: TokenizeOptions) => unknown;

/** @hime5 node-repo.transformers.run */
type Run = (inputs: unknown) => Promise<{ readonly sentence_embedding?: Tensor }>;

/** @hime5 node-repo.transformers.model-options */
interface ModelOptions {
  readonly config: object;
  readonly device: string;
  readonly dtype: string;
}

/** @hime5 node-repo.transformers.transformers */
interface Transformers {
  readonly env: object;
  readonly AutoConfig: { readonly from_pretrained: (model: string) => Promise<object> };
  readonly AutoModel: {
    readonly from_pretrained: (model: string, options: ModelOptions) => Promise<Run>;
  };
  readonly AutoTokenizer: { readonly from_pretrained: (model: string) => Promise<Tokenize> };
}

/** @hime5 node-repo.transformers.loaded */
interface Loaded {
  readonly run: Run;
  readonly tokenize: Tokenize;
}

const isTransformers = (value: unknown): value is Transformers =>
  Predicate.hasProperty(value, "env") &&
  Predicate.hasProperty(value, "AutoConfig") &&
  Predicate.hasProperty(value, "AutoModel") &&
  Predicate.hasProperty(value, "AutoTokenizer");

const failure =
  (doing: string) =>
  (cause: unknown): ModelServerError =>
    ModelServerError.make({ message: `${doing} failed: ${String(cause)}` });

const attempt = <Value>(
  doing: string,
  run: () => Promise<Value>,
): Effect.Effect<Value, ModelServerError> => Effect.tryPromise({ try: run, catch: failure(doing) });

const keepSuccess = (exit: Exit.Exit<unknown, unknown>): Duration.Duration =>
  Exit.match(exit, { onFailure: () => Duration.zero, onSuccess: () => Duration.infinity });

const importModule = (href: string): Promise<unknown> => import(href);

const importLibrary = Effect.fnUntraced(function* importLibrary(cache: string) {
  const path = yield* Path.Path;
  const directory = yield* ensureRuntime(cache).pipe(
    Effect.mapError(failure("installing the runtime")),
  );
  const url = yield* path
    .toFileUrl(path.join(directory, ENTRY))
    .pipe(Effect.mapError(failure("locating the runtime")));
  const loaded = yield* attempt("importing the runtime", () => importModule(url.href));
  if (!isTransformers(loaded)) {
    return yield* ModelServerError.make({ message: `${ENTRY} is not transformers.js` });
  }
  Reflect.set(loaded.env, "cacheDir", path.join(cache, "models"));
  return loaded;
});

const textOnly = (config: object): object => {
  Reflect.set(config, "vision_config", false);
  Reflect.set(config, "audio_config", false);
  return config;
};

const loadModel = Effect.fnUntraced(function* loadModel(library: Transformers, key: ModelKey) {
  const config = yield* attempt("reading the config", () =>
    library.AutoConfig.from_pretrained(key.model),
  );
  const options = { config: textOnly(config), device: "cpu", dtype: key.dtype };
  const [run, tokenize] = yield* Effect.all(
    [
      attempt(`loading ${modelName(key)}`, () =>
        library.AutoModel.from_pretrained(key.model, options),
      ),
      attempt("loading the tokenizer", () => library.AutoTokenizer.from_pretrained(key.model)),
    ],
    { concurrency: "unbounded" },
  );
  return { run, tokenize } satisfies Loaded;
});

const decodeVectors = Schema.decodeUnknownEffect(VectorsSchema);

const embedWith = Effect.fnUntraced(function* embedWith(
  loaded: Loaded,
  payload: EmbedPayload,
): Effect.fn.Return<Vectors, ModelServerError> {
  const options = { padding: true, truncation: true, max_length: payload.maxTokens };
  const inputs = yield* Effect.try({
    try: () => loaded.tokenize(payload.texts, options),
    catch: failure("tokenizing"),
  });
  const output = yield* attempt("embedding", () => loaded.run(inputs));
  if (!Predicate.isNotUndefined(output.sentence_embedding)) {
    return yield* ModelServerError.make({
      message: `${payload.model} returns no sentence_embedding`,
    });
  }
  return yield* decodeVectors(output.sentence_embedding.tolist()).pipe(
    Effect.mapError(failure("reading the embeddings")),
  );
});

const makeEngine = Effect.fnUntraced(function* makeEngine(cache: string) {
  const libraries = yield* Cache.makeWith(
    (key: typeof LIBRARY_KEY) =>
      importLibrary(cache).pipe(Effect.withSpan("model-server.runtime", { attributes: { key } })),
    { capacity: LIBRARY_CAPACITY, timeToLive: keepSuccess, requireServicesAt: "construction" },
  );
  const models = yield* Cache.makeWith(
    (key: ModelKey) =>
      Cache.get(libraries, LIBRARY_KEY).pipe(Effect.flatMap((library) => loadModel(library, key))),
    { capacity: MODEL_CAPACITY, timeToLive: keepSuccess },
  );
  const loaded = ({ model, dtype }: ModelKey): Effect.Effect<Loaded, ModelServerError> =>
    Cache.get(models, { model, dtype });
  return Engine.of({
    load: (key) => Effect.asVoid(loaded(key)),
    embed: (payload) => loaded(payload).pipe(Effect.flatMap((model) => embedWith(model, payload))),
  });
});

/** @internal */
export const transformersEngine = (cache: string): Layer.Layer<Engine, never, Services> =>
  Layer.effect(Engine, makeEngine(cache));
