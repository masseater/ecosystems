import { describe, expect, it } from "vite-plus/test";

import { tracesUrl } from "#/shared/lib/portfolio.ts";

describe("where the browser sends its traces", () => {
  it("stays on the origin of the page, so a page on www passes connect-src 'self'", () => {
    expect(tracesUrl("https://www.masseater.dev/projects")).toBe(
      "https://www.masseater.dev/otlp/v1/traces",
    );
  });

  it("reaches the same route from a page under a path prefix", () => {
    expect(tracesUrl("https://masseater.dev/ai-produced/")).toBe(
      "https://masseater.dev/otlp/v1/traces",
    );
  });
});
