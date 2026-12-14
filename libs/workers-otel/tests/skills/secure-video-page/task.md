# Task: add security headers to the video site

Our Worker serves an `effect/http` router: `/watch` embeds a YouTube player from `www.youtube-nocookie.com` with a thumbnail from `i.ytimg.com`, `/api/videos` returns JSON, and `/legacy` sets its own Content-Security-Policy, which must stay. Add security headers to every response with `@r_masseater/workers-otel`, without breaking the embed.

## Starting files and grading

The starting Worker is `VIDEO_SOLUTIONS.start` in [the fixture](../../../src/skill-tasks.test.fixture.ts).

[The task check](../../../src/skill-tasks-workers.boundary.test.ts) runs a solution in Miniflare and grades four facts from the response headers: `/watch` allows the player origin and has no `Cross-Origin-Embedder-Policy`, `/watch` allows the thumbnail origin, `/api/videos` has `nosniff` and `Cross-Origin-Resource-Policy: same-origin`, and `/legacy` keeps its own policy. `VIDEO_SOLUTIONS.correct` passes all four; `withoutSources` (`securityHeadersFor({})`), the mistake the skill warns about, and the starting Worker fail. To grade another attempt, add its source to `VIDEO_SOLUTIONS` and a case that expects all four facts to be true.
