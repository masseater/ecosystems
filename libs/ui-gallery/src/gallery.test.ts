import { describe, expect, it } from "@effect/vitest";
import { Effect, Record } from "effect";
import type { Scope } from "effect";
import { createElement } from "react";
import type { ComponentType } from "react";
import type { Root } from "react-dom/client";
import { createRoot } from "react-dom/client";
import { page } from "vite-plus/test/browser";

import { SHOTS } from "./gallery.test.support.ts";

import styles from "./styles.test.support.css?inline";

/** @hime5 ui-gallery.test.gallery.mounted */
type Mounted = Readonly<{ style: HTMLStyleElement; host: HTMLElement; root: Root }>;

const mounted = (name: string, shot: ComponentType): Effect.Effect<Mounted, never, Scope.Scope> =>
  Effect.acquireRelease(
    Effect.sync(() => {
      const style = document.createElement("style");
      style.textContent = styles;
      document.head.append(style);
      const host = document.createElement("div");
      host.dataset["testid"] = name;
      host.style.display = "inline-block";
      document.body.append(host);
      const root = createRoot(host);
      root.render(createElement(shot));
      return { style, host, root };
    }),
    ({ style, host, root }) =>
      Effect.sync(() => {
        root.unmount();
        host.remove();
        style.remove();
      }),
  );

describe("the gallery of shared UI components", () => {
  it.live.each(Record.toEntries(SHOTS))("draws %s", ([name, shot]) =>
    Effect.gen(function* test() {
      yield* mounted(name, shot);
      const drawn = page.getByTestId(name);
      yield* Effect.promise(() => expect.element(drawn).toBeVisible());
      yield* Effect.promise(() => document.fonts.ready);
      yield* Effect.promise(() => expect(drawn).toMatchScreenshot(name));
    }).pipe(Effect.scoped),
  );
});
