import { PageHeader } from "@r_masseater/react-ui/page-header";
import type { ReactNode } from "react";

/** @hime5 ui-gallery.test.stacked-header.title Sample heading shown in the gallery's stacked header. */
const TITLE = "Page title";

/** @hime5 ui-gallery.test.stacked-header.introduction Sample lead paragraph placed under the stacked header's title. */
const INTRODUCTION = "A page that opens with an introduction.";

export const StackedHeader = (): ReactNode => (
  <PageHeader layout="stacked" title={TITLE}>
    <p className="text-muted-foreground">{INTRODUCTION}</p>
  </PageHeader>
);
