---
name: check-alchemy-names
description: Use when an Alchemy stack that deploys Cloudflare resources must be named after its app and every named resource in it must start with the app name, so that resources of different apps in one Cloudflare account cannot collide or be mistaken for each other, with appNamed from @r_masseater/workers-otel/app-name. Covers naming resources with the prefix, sub-stacks of one app, the exceptions for Rules.List, Zone, DNS records and Access.Organization, and stopping the deploy when a name breaks the rule.
---

# check-alchemy-names

`appNamed(appName)` gives the prefix to name resources with and an Effect that fails the deploy when the stack or a resource does not follow the rule. The check reads the resources the stack has declared when it runs, so it must be the last step of the stack.

## Setup

```ts
import * as Cloudflare from "@alchemy.run/cloudflare";
import { appNamed } from "@r_masseater/workers-otel/app-name";
import * as Alchemy from "alchemy";
import { Effect } from "effect";

const APP = "field-notes";
const { prefix, requireAppPrefix } = appNamed(APP);

export default Alchemy.Stack(
  APP,
  { providers: Cloudflare.providers(), state: Cloudflare.state() },
  Effect.gen(function* fieldNotes() {
    const notes = yield* Cloudflare.D1.Database("Notes", { name: `${prefix}notes` });
    yield* Cloudflare.Rules.List("Blocked", { name: "field_notes_blocked", kind: "ip", items: [] });
    const website = yield* Cloudflare.Worker("Website", {
      name: `${prefix}website`,
      main: "./src/worker.ts",
      env: { NOTES: notes },
    });
    yield* requireAppPrefix;
    return { url: website.url };
  }),
);
```

Keep the app name in one module (for example `app-name.ts`) when the website code needs it too, and import it into the stack.

## Core Patterns

### The rule `requireAppPrefix` enforces

| What                                         | Must                                                                                                             |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| The stack                                    | be named the app name, or start with `prefix` when the app deploys several stacks (`field-notes-zone`)           |
| A Cloudflare resource with a `name` prop     | start with `prefix`, the app name and `-` (`field-notes-`)                                                       |
| `Rules.List`                                 | start with the app name with `-` replaced by `_`, then `_` (`field_notes_`), because list names allow no hyphens |
| `Zone`, `DNS.Record`                         | nothing: their name is the domain                                                                                |
| `Access.Organization`                        | nothing: its name is the team name                                                                               |
| A resource outside Cloudflare (GitHub, etc.) | nothing: its type has no `Cloudflare` segment, so its names do not share the Cloudflare account                  |
| A resource without a `name` prop             | nothing: Alchemy generates the name                                                                              |

When something breaks the rule, `requireAppPrefix` dies with one error that lists every offender as `<FQN>: <name>` (and `Stack: <name>` for the stack), so the stack program fails and the deploy stops. On success it yields an empty list.

The check knows only its own app: with the app name `field`, a database named `field-notes-db` passes although it reads like one of an app `field-notes`. Do not give an app a name that another app's name starts with, followed by `-`.

## Common Mistakes

### HIGH: checking before declaring the resources

```ts
Effect.gen(function* fieldNotes() {
  yield* requireAppPrefix;
  yield* Cloudflare.D1.Database("Cache", { name: "cache" });
});
```

At that point the stack holds no resources, so the check passes and the misnamed database is deployed. Yield `requireAppPrefix` after the last resource, just before the stack's return value.

Source: [src/name-app/app-name.ts](../../src/name-app/app-name.ts).

### MEDIUM: naming a `Rules.List` with the hyphen prefix

`` `${prefix}blocked` `` fails the check for a list. Write the list name with underscores, `field_notes_blocked`.

Source: [src/name-app/app-name.ts](../../src/name-app/app-name.ts), [src/name-app/app-name.boundary.test.ts](../../src/name-app/app-name.boundary.test.ts).

### MEDIUM: a stack named differently from the app

A stack called `web` while the app is `field-notes` fails with `Stack: web`. Pass the same constant to `Alchemy.Stack` and `appNamed`, or name a second stack of the app with `prefix` (`` `${prefix}zone` ``).

Source: [src/name-app/app-name.ts](../../src/name-app/app-name.ts).

## Completion

Deploy to a test stage (or run the stack against `inMemoryState()` from `alchemy/State` with `Stage` provided, as the package's tests do): it succeeds. Then rename one resource without the prefix: the deploy fails and the error names that resource. Revert the rename.

## 出典

- [src/name-app/app-name.ts](../../src/name-app/app-name.ts)
- [src/name-app/app-name.boundary.test.ts](../../src/name-app/app-name.boundary.test.ts)
- [AGENTS.md](../../AGENTS.md)
