import { describe, expect, it } from "@effect/vitest";
import { Heading } from "@r_masseater/react-ui/heading";
import { INPUT_CLASS } from "@r_masseater/react-ui/input-class";
import { NATIVE_SELECT_CLASS } from "@r_masseater/react-ui/native-select-class";
import { ColumnHeadings, Table, TableBody, TableCell, TableRow } from "@r_masseater/react-ui/table";
import type { TableHeadVariant } from "@r_masseater/react-ui/table";
import { Array as Arr, Effect, pipe, Record } from "effect";
import type { Scope } from "effect";
import type { ComponentProps, ReactNode } from "react";
import type { Root } from "react-dom/client";
import { createRoot } from "react-dom/client";
import { page } from "vite-plus/test/browser";

import styles from "./styles.test.css?inline";

/** @hime5 ui-gallery.test.heading-shot.samples */
const HEADING_SAMPLES: readonly Readonly<{
  variant: ComponentProps<typeof Heading>["variant"];
  count: number | string;
  title: string;
}>[] = [
  { variant: "marked", count: 12, title: "Latest" },
  { variant: "ruled", count: "3 items", title: "Categories" },
];

/** @hime5 ui-gallery.test.input-shot.option */
const INPUT_OPTION = "A select option";

/** @hime5 ui-gallery.test.sample-row.sample */
type Sample = Readonly<{ name: string; kind: string; count: string }>;

/** @hime5 ui-gallery.test.sample-table.columns */
const TABLE_COLUMNS = [
  { label: "Name" },
  { label: "Kind" },
  { label: "Count", className: "text-right" },
];

/** @hime5 ui-gallery.test.sample-table.rows */
const TABLE_ROWS: readonly Sample[] = [
  { name: "Button", kind: "Action", count: "71" },
  { name: "Badge", kind: "Label", count: "2" },
  { name: "Table", kind: "Data", count: "20" },
];

/** @hime5 ui-gallery.test.table-shot.variants */
const TABLE_VARIANTS: readonly TableHeadVariant[] = ["plain", "tinted", "ruled", "compact"];

/** @hime5 ui-gallery.test.sample-table.row-elements */
const TABLE_ROW_ELEMENTS = pipe(
  TABLE_ROWS,
  Arr.map((sample) => (
    <TableRow key={sample.name}>
      <TableCell>{sample.name}</TableCell>
      <TableCell>{sample.kind}</TableCell>
      <TableCell className="text-right">{sample.count}</TableCell>
    </TableRow>
  )),
);

/** @hime5 ui-gallery.test.sample-table.body */
const TABLE_BODY = <TableBody>{TABLE_ROW_ELEMENTS}</TableBody>;

/** @hime5 ui-gallery.test.table-shot.items */
const TABLE_SHOT_ITEMS = pipe(
  TABLE_VARIANTS,
  Arr.map((variant) => {
    const label = `variant="${variant}"`;
    const table = (
      <Table label={label}>
        <ColumnHeadings columns={TABLE_COLUMNS} variant={variant} />
        {TABLE_BODY}
      </Table>
    );
    return (
      <div key={variant} className="flex flex-col gap-2">
        <code className="text-muted-foreground text-xs">{label}</code>
        {table}
      </div>
    );
  }),
);

/** @hime5 ui-gallery.test.content.shots */
const SHOTS: Readonly<Record<string, ReactNode>> = {
  heading: (
    <section className="bg-background flex w-160 flex-col gap-6 p-6">
      {pipe(
        HEADING_SAMPLES,
        Arr.map(({ variant, count, title }) => (
          <div key={variant} className="flex flex-col gap-2">
            <code className="text-muted-foreground text-xs">{`variant="${variant}"`}</code>
            <Heading variant={variant} count={count}>
              {title}
            </Heading>
          </div>
        )),
      )}
    </section>
  ),
  table: (
    <section className="bg-background flex w-160 flex-col gap-6 p-6">{TABLE_SHOT_ITEMS}</section>
  ),
  input: (
    <section className="bg-background flex w-120 flex-col gap-3 gap-6 p-6">
      <input className={INPUT_CLASS} placeholder="Text input" />
      <input className={INPUT_CLASS} aria-invalid defaultValue="Invalid value" />
      <select className={NATIVE_SELECT_CLASS} defaultValue="a">
        <option value="a">{INPUT_OPTION}</option>
      </select>
    </section>
  ),
};

/** @hime5 ui-gallery.test.content.mounted */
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

describe("the gallery of shared UI content and inputs", () => {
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
