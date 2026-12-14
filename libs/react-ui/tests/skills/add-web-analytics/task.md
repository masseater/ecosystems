# Task: count visits with Cloudflare Web Analytics

A Vite site should report page views to Cloudflare Web Analytics with the beacon that `@r_masseater/react-ui` provides, only when a site token is configured, and its Content-Security-Policy must let the beacon work.
Write `analytics.ts`, exporting `webAnalytics(token)`, a Vite plugin that adds the beacon to the HTML, and `contentSecurityPolicy`, the policy header value.

## Starting files and grading

There are no starting files besides the installed package.

[The task check](../../../src/skill-tasks.test.ts) imports the solution as a module through the `virtual:skill-task/` plugin of the package's Vite config, which takes the fixture string encoded in the module id, runs the plugin's `transformIndexHtml` with a token and without one, and reads the `script-src` and `connect-src` directives of the policy.
`ANALYTICS_CORRECT` in [the fixture](../../../src/skill-tasks.test.fixture.ts) passes; `ANALYTICS_SCRIPT_ONLY`, whose `connect-src` allows only the script's origin, fails because the beacon's reports are blocked.
To grade another attempt, add its source as a constant of the fixture and a case that expects it to pass.
