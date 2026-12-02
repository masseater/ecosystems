# @r_masseater/model-server

This workspace runs local models for Claude Code plugin hooks. One resident process per user holds the models: the first call starts it, later calls reuse it over a Unix socket, and it exits when it has been idle. The first model is EmbeddingGemma 2 for text embeddings.

- Plugins depend on this package from npm and call `embed`, `prepare`, `warm` and `status` from `src/app/index.ts`. Do not add a second resident process or a model loader to a plugin; add the model or the operation here.
- The client and the server speak Effect RPC over the socket (`src/shared/api/rpc.ts`). The socket name carries a protocol version. Raise it when a change to the RPC group cannot be read by an older client or server.
- The server takes a lock beside the socket before it listens, and checks under the lock whether another server answers. Keep that order: it is what keeps one server when several hooks start at the same time.
- The inference runtime (`@huggingface/transformers` and ONNX Runtime) is not a dependency of this package. The server installs it once into the user's cache folder with npm's clean install from `src/features/load-transformers/model/runtime-lock.json`, so every plugin shares one copy and a plugin install stays small. When you change the runtime version, copy `runtime-manifest.json` to `package.json` in an empty directory, run `vp dlx npm install --package-lock-only --ignore-scripts` there, and copy the `package-lock.json` it writes back to `runtime-lock.json`.
- Models download into the same cache folder. Keep everything a run needs under `cacheRootOf(["model-server"])` from `plugin-kit`.
- Tests start real servers with the engine in `src/app/fixtures/fake-engine.ts`, so they need neither the runtime nor a model. Check a change to the real engine by hand with a script that calls `embed`; do not add a test that downloads a model.
