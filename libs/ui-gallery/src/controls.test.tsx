import { describe, expect, it } from "@effect/vitest";
import { badgeOf } from "@r_masseater/react-ui/badge";
import { Button } from "@r_masseater/react-ui/button";
import { PageFooter } from "@r_masseater/react-ui/page-footer";
import { PageHeader } from "@r_masseater/react-ui/page-header";
import { Array as Arr, Effect, pipe, Record } from "effect";
import type { Scope } from "effect";
import type { ComponentProps, ReactNode } from "react";
import type { Root } from "react-dom/client";
import { createRoot } from "react-dom/client";
import { page } from "vite-plus/test/browser";

import styles from "./styles.test.css?inline";

const Badge = badgeOf({
  base: "inline-flex w-fit shrink-0 items-center rounded-full border border-transparent px-2 py-0.5 text-xs font-bold whitespace-nowrap",
  variants: {
    default: "bg-primary text-primary-foreground",
    secondary: "bg-secondary text-secondary-foreground",
    outline: "border-border text-foreground",
  },
  fallback: "default",
});

/** @hime5 ui-gallery.test.badge-shot.samples */
const BADGE_SAMPLES: readonly Readonly<{
  label: string;
  variant: "default" | "secondary" | "outline";
}>[] = [
  { label: "Published", variant: "default" },
  { label: "Draft", variant: "secondary" },
  { label: "Video", variant: "outline" },
];

/** @hime5 ui-gallery.test.button-row.button-sample */
type ButtonSample = Readonly<{
  label: string;
  variant?: ComponentProps<typeof Button>["variant"];
  size?: ComponentProps<typeof Button>["size"];
  disabled?: boolean;
}>;

/** @hime5 ui-gallery.test.link-button.label */
const LINK_BUTTON_LABEL = "Link styled as a button";

/** @hime5 ui-gallery.test.button-shot.variants */
const BUTTON_VARIANTS: readonly ButtonSample[] = [
  { label: "Save" },
  { label: "Draft", variant: "secondary" },
  { label: "Cancel", variant: "outline" },
  { label: "Close", variant: "ghost" },
  { label: "Delete", variant: "destructive" },
  { label: "Details", variant: "link" },
];

/** @hime5 ui-gallery.test.button-shot.sizes */
const BUTTON_SIZES: readonly ButtonSample[] = [
  { label: "xs", size: "xs" },
  { label: "sm", size: "sm" },
  { label: "default", size: "default" },
  { label: "lg", size: "lg" },
  { label: "Disabled", disabled: true },
];

/** @hime5 ui-gallery.test.bar-header.title */
const BAR_HEADER_TITLE = "Interview notes";

/** @hime5 ui-gallery.test.bar-header.copy */
const BAR_HEADER_COPY = "Copy";

/** @hime5 ui-gallery.test.bar-header.save */
const BAR_HEADER_SAVE = "Save";

/** @hime5 ui-gallery.test.stacked-header.title */
const STACKED_HEADER_TITLE = "Page title";

/** @hime5 ui-gallery.test.stacked-header.introduction */
const STACKED_HEADER_INTRODUCTION = "A page that opens with an introduction.";

/** @hime5 ui-gallery.test.footer-links.links */
const FOOTER_LINKS: readonly Readonly<{ href: string; label: string }>[] = [
  { href: "#a", label: "GitHub" },
  { href: "#b", label: "X" },
];

/** @hime5 ui-gallery.test.page-footer-shot.rule */
const FOOTER_RULE = "Site name, what the site is";

/** @hime5 ui-gallery.test.page-footer-shot.credit */
const FOOTER_CREDIT = "Illustration by someone";

/** @hime5 ui-gallery.test.link-button.element */
const LINK_BUTTON = (
  <Button asChild>
    <a href="#link">{LINK_BUTTON_LABEL}</a>
  </Button>
);

/** @hime5 ui-gallery.test.stacked-header.element */
const STACKED_HEADER = (
  <PageHeader layout="stacked" title={STACKED_HEADER_TITLE}>
    <p className="text-muted-foreground">{STACKED_HEADER_INTRODUCTION}</p>
  </PageHeader>
);

/** @hime5 ui-gallery.test.bar-header.element */
const BAR_HEADER = (
  <PageHeader layout="bar" title={BAR_HEADER_TITLE}>
    <Button variant="outline" size="sm">
      {BAR_HEADER_COPY}
    </Button>
    <Button size="sm">{BAR_HEADER_SAVE}</Button>
  </PageHeader>
);

/** @hime5 ui-gallery.test.footer-links.elements */
const FOOTER_LINK_ELEMENTS = pipe(
  FOOTER_LINKS,
  Arr.map(({ href, label }) => (
    <a key={href} href={href}>
      {label}
    </a>
  )),
);

/** @hime5 ui-gallery.test.button-shot.variant-elements */
const BUTTON_VARIANT_ELEMENTS = pipe(
  BUTTON_VARIANTS,
  Arr.map(({ label, variant, size, disabled }) => (
    <Button key={label} variant={variant} size={size} disabled={disabled}>
      {label}
    </Button>
  )),
);

/** @hime5 ui-gallery.test.button-shot.size-elements */
const BUTTON_SIZE_ELEMENTS = pipe(
  BUTTON_SIZES,
  Arr.map(({ label, variant, size, disabled }) => (
    <Button key={label} variant={variant} size={size} disabled={disabled}>
      {label}
    </Button>
  )),
);

/** @hime5 ui-gallery.test.stacked-header.label */
const STACKED_LABEL = 'layout="stacked"';

/** @hime5 ui-gallery.test.bar-header.label */
const BAR_LABEL = 'layout="bar"';

/** @hime5 ui-gallery.test.page-footer-shot.rule-label */
const RULE_LABEL = 'variant="rule"';

/** @hime5 ui-gallery.test.page-footer-shot.links-label */
const LINKS_LABEL = 'variant="links"';

/** @hime5 ui-gallery.test.page-footer-shot.credit-label */
const CREDIT_LABEL = 'variant="credit"';

/** @hime5 ui-gallery.test.button-shot.size-row */
const BUTTON_SIZE_ROW = (
  <div className="flex flex-wrap items-center gap-3">
    {BUTTON_SIZE_ELEMENTS}
    {LINK_BUTTON}
  </div>
);

/** @hime5 ui-gallery.test.gallery.shots */
const SHOTS: Readonly<Record<string, ReactNode>> = {
  button: (
    <section className="bg-background flex w-160 flex-col gap-6 p-6">
      <div className="flex flex-wrap items-center gap-3">{BUTTON_VARIANT_ELEMENTS}</div>
      {BUTTON_SIZE_ROW}
    </section>
  ),
  badge: (
    <section className="bg-background flex w-160 flex-col flex-row gap-6 p-6">
      {pipe(
        BADGE_SAMPLES,
        Arr.map(({ label, variant }) => (
          <Badge key={label} variant={variant}>
            {label}
          </Badge>
        )),
      )}
    </section>
  ),
  "page-header": (
    <section className="bg-background flex w-180 flex-col gap-6 p-6">
      <div className="flex flex-col gap-2">
        <code className="text-muted-foreground text-xs">{STACKED_LABEL}</code>
        {STACKED_HEADER}
      </div>
      <div className="flex flex-col gap-2">
        <code className="text-muted-foreground text-xs">{BAR_LABEL}</code>
        {BAR_HEADER}
      </div>
    </section>
  ),
  "page-footer": (
    <section className="bg-background flex w-180 flex-col gap-6 p-6">
      <div className="flex flex-col gap-2">
        <code className="text-muted-foreground text-xs">{RULE_LABEL}</code>
        <PageFooter variant="rule">{FOOTER_RULE}</PageFooter>
      </div>
      <div className="flex flex-col gap-2">
        <code className="text-muted-foreground text-xs">{LINKS_LABEL}</code>
        <PageFooter variant="links">{FOOTER_LINK_ELEMENTS}</PageFooter>
      </div>
      <div className="flex flex-col gap-2">
        <code className="text-muted-foreground text-xs">{CREDIT_LABEL}</code>
        <PageFooter variant="credit">{FOOTER_CREDIT}</PageFooter>
      </div>
    </section>
  ),
};

/** @hime5 ui-gallery.test.gallery.mounted */
type Mounted = Readonly<{ style: HTMLStyleElement; host: HTMLElement; root: Root }>;

const mounted = (name: string, shot: ReactNode): Effect.Effect<Mounted, never, Scope.Scope> =>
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
      root.render(shot);
      return { style, host, root };
    }),
    ({ style, host, root }) =>
      Effect.sync(() => {
        root.unmount();
        host.remove();
        style.remove();
      }),
  );

describe("the gallery of shared UI controls and chrome", () => {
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
