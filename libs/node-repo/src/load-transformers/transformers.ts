import { Cache, Duration, Effect, Exit, Layer, Path, Predicate, Schema } from "effect";

import { Engine } from "#/model-engine/index.ts";
import { ModelServerError, VectorsSchema, modelName } from "#/model-server/index.ts";
import type { EmbedPayload, ModelKey, Vectors } from "#/model-server/index.ts";

import { ensureRuntime } from "./runtime.ts";
import type { Services } from "./runtime.ts";

/**
 * Path of the Node.js build of transformers.js inside the installed runtime.
 * @hime5 node-repo.transformers.entry
 */
const ENTRY = "node_modules/@huggingface/transformers/dist/transformers.node.mjs";

/**
 * How many loaded embedding models are kept in memory at once.
 * @hime5 node-repo.transformers.model-capacity
 */
const MODEL_CAPACITY = 4;

/**
 * Only one copy of the transformers.js library is cached.
 * @hime5 node-repo.transformers.library-capacity
 */
const LIBRARY_CAPACITY = 1;

/**
 * Cache key of the single loaded transformers.js library.
 * @hime5 node-repo.transformers.library-key
 */
const LIBRARY_KEY = "transformers";

/** Model output that can be turned into nested arrays. */
interface Tensor {
  readonly tolist: () => unknown;
}

/** Padding, truncation and token limit given to the tokenizer. */
interface TokenizeOptions {
  readonly padding: boolean;
  readonly truncation: boolean;
  readonly max_length: number;
}

/** Tokenizer that turns texts into model inputs. */
type Tokenize = (texts: readonly string[], options: TokenizeOptions) => unknown;

/** Model call that returns sentence embeddings for tokenized inputs. */
type Run = (inputs: unknown) => Promise<{ readonly sentence_embedding?: Tensor }>;

/** Config, device and precision a model is loaded with. */
interface ModelOptions {
  readonly config: object;
  readonly device: string;
  readonly dtype: string;
}

/** Part of the transformers.js module the engine uses. */
interface Transformers {
  readonly env: object;
  readonly AutoConfig: { readonly from_pretrained: (model: string) => Promise<object> };
  readonly AutoModel: {
    readonly from_pretrained: (model: string, options: ModelOptions) => Promise<Run>;
  };
  readonly AutoTokenizer: { readonly from_pretrained: (model: string) => Promise<Tokenize> };
}

/** A model ready to embed: its runner and its tokenizer. */
interface Loaded {
  readonly run: Run;
  readonly tokenize: Tokenize;
}

/** Recognizes the imported module as transformers.js by the exports the engine needs. */
const isTransformers = (value: unknown): value is Transformers =>
  Predicate.hasProperty(value, "env") &&
  Predicate.hasProperty(value, "AutoConfig") &&
  Predicate.hasProperty(value, "AutoModel") &&
  Predicate.hasProperty(value, "AutoTokenizer");

/** Turns a cause into a model server error naming the step that failed. */
const failure =
  (doing: string) =>
  (cause: unknown): ModelServerError =>
    ModelServerError.make({ message: `${doing} failed: ${String(cause)}` });

/** Runs a promise-returning step and reports its failure as a model server error. */
const attempt = <Value>(
  doing: string,
  run: () => Promise<Value>,
): Effect.Effect<Value, ModelServerError> => Effect.tryPromise({ try: run, catch: failure(doing) });

/** Cache lifetime that keeps successful loads forever and retries failures at once. */
const keepSuccess = (exit: Exit.Exit<unknown, unknown>): Duration.Duration =>
  Exit.match(exit, { onFailure: () => Duration.zero, onSuccess: () => Duration.infinity });

/** Imports a module by URL at run time. */
const importModule = (href: string): Promise<unknown> => import(href);

/**
 * Installs the runtime if needed, imports transformers.js from it and points its model cache at the
 * cache folder.
 */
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

/** Turns off the vision and audio parts of a model config so only the text model loads. */
const textOnly = (config: object): object => {
  Reflect.set(config, "vision_config", false);
  Reflect.set(config, "audio_config", false);
  return config;
};

/** Loads a model and its tokenizer for a model key on the CPU. */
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

/** Checks that model output is a list of embedding vectors. */
const decodeVectors = Schema.decodeUnknownEffect(VectorsSchema);

/** Tokenizes texts and returns their sentence embeddings from a loaded model. */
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

/** Builds the embedding engine with caches for the library and loaded models. */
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

/**
 * Layer providing the embedding engine backed by transformers.js in a cache folder.
 * @internal
 */
export const transformersEngine = (cache: string): Layer.Layer<Engine, never, Services> =>
  Layer.effect(Engine, makeEngine(cache));
