import { PageHeader } from "@r_masseater/react-ui/page-header";
import type { ReactNode } from "react";

/**
 * Sample heading shown in the gallery's stacked header.
 * @hime5 ui-gallery.test.stacked-header.title
 */
const TITLE = "Page title";

/**
 * Sample lead paragraph placed under the stacked header's title.
 * @hime5 ui-gallery.test.stacked-header.introduction
 */
const INTRODUCTION = "A page that opens with an introduction.";

/** Gallery sample of the page header with its content stacked below the title. */
export const StackedHeader = (): ReactNode => (
  <PageHeader layout="stacked" title={TITLE}>
    <p className="text-muted-foreground">{INTRODUCTION}</p>
  </PageHeader>
);
