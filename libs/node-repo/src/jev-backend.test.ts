import { describe, expect, it } from "vite-plus/test";

import { jevBackend, placeOf, stateFor } from "./jev-backend.ts";

/**
 * Where a hook run comes from in the tests: a local Stop hook of one project in a known session,
 * used to check the user and session fields sent to OpenRouter.
 * @hime5 node-repo.test.jev-backend.origin
 */
const ORIGIN = { place: "local", project: "app", hook: "stop", sessionId: "s1" } as const;

/**
 * Plugin settings with a key, no model override, training refused and an attribution header, from
 * which the tests derive the expected OpenRouter request.
 * @hime5 node-repo.test.jev-backend.settings
 */
const SETTINGS = {
  openRouterKey: "key",
  openRouterModel: "",
  allowTraining: false,
  attribution: { "X-OpenRouter-Title": "plugin" },
};

describe("placeOf", () => {
  it("tells CI from a cloud session and a local one", () => {
    expect([
      placeOf({ githubActions: "true", remote: "true" }),
      placeOf({ githubActions: "", remote: "true" }),
      placeOf({ githubActions: "", remote: "" }),
    ]).toStrictEqual(["ci", "cloud", "local"]);
  });
});

describe("jevBackend", () => {
  it("asks System One on OpenRouter with the default model and no training", () => {
    expect(jevBackend(SETTINGS, ORIGIN)).toStrictEqual({
      apiKey: "key",
      baseURL: "https://openrouter.ai/api",
      model: "respan/span-01-lite",
      extra: { provider: { data_collection: "deny" }, user: "local:app:stop", session_id: "s1" },
      headers: { "X-OpenRouter-Title": "plugin" },
      textState: true,
    });
  });

  it("lets training through when allowed and leaves an empty session out", () => {
    const backend = jevBackend(
      { ...SETTINGS, openRouterModel: "typesafe/jev-1.13", allowTraining: true },
      { ...ORIGIN, sessionId: "" },
    );

    expect([backend.model, backend.extra, backend.textState]).toStrictEqual([
      "typesafe/jev-1.13",
      { provider: { data_collection: "allow" }, user: "local:app:stop" },
      false,
    ]);
  });
});

describe("stateFor", () => {
  it("turns the state into sections only for a text-state model", () => {
    const state = { goal: "fix", history: "[]" };
    const text = jevBackend(SETTINGS, ORIGIN);
    const json = jevBackend({ ...SETTINGS, openRouterModel: "typesafe/jev-1.13" }, ORIGIN);

    expect([stateFor(text, state), stateFor(json, state)]).toStrictEqual([
      "## goal\nfix\n\n## history\n[]",
      state,
    ]);
  });
});
