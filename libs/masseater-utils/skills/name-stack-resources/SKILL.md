---
name: name-stack-resources
description: >
  Use when an Alchemy stack must be named after its app and every Cloudflare resource in it must
  start with the app name, with @r_masseater/masseater-utils/app-name: appNamed, APP_NAME in
  app-name.ts, and yielding requireAppPrefix at the end of the stack.
metadata:
  type: core
  library: "@r_masseater/masseater-utils"
  library_version: 0.1.9
sources:
  - src/app/app-name.ts
  - src/features/name-app/**
---

# name-stack-resources

The Cloudflare resources of every app share one account, and a name alone does not say which app owns a resource.
Name the stack after the app and start every named resource with the app name, and the dashboard and the bill both point back to the owning app.
`appNamed` checks this rule before the deploy goes through.

## Declaring the name

Each app has one `app-name.ts` that holds the app name and the check.

```ts
import { appNamed } from "@r_masseater/masseater-utils/app-name";

export const APP_NAME = "example";

export const { prefix: PREFIX, requireAppPrefix } = appNamed(APP_NAME);
```

Pass `APP_NAME` as the stack name, put `PREFIX` in front of every resource `name`, and `yield*` `requireAppPrefix` last in the stack.

```ts
import { D1 } from "@alchemy.run/cloudflare";
import { Stack } from "alchemy";
import { Effect } from "effect";

import { APP_NAME, PREFIX, requireAppPrefix } from "./src/shared/config/app-name.ts";

export default Stack(
  APP_NAME,
  props,
  Effect.gen(function* stack() {
    yield* D1.Database("Db", { name: `${PREFIX}db` });
    yield* requireAppPrefix;
    return {};
  }),
);
```

## What it checks

- The stack name equals `APP_NAME`.
- Every resource that declares a `name` starts with `<APP_NAME>-`. A `Rules.List` cannot hold `-`, so it starts with `<APP_NAME>_`, the app name with `-` replaced by `_`. A `Zone` is named by its domain and an `Access.Organization` by its team, one per account, so neither is checked.
- A resource that declares no `name` is not checked, because Alchemy derives its name from the stack name.

When any resource is off, `requireAppPrefix` stops the deploy with an error that lists every offender.
