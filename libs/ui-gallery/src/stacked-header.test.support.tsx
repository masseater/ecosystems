import { PageHeader } from "@r_masseater/react-ui/page-header";
import type { ReactNode } from "react";

/** @hime5 ui-gallery.test.stacked-header.title */
const TITLE = "Page title";

/** @hime5 ui-gallery.test.stacked-header.introduction */
const INTRODUCTION = "A page that opens with an introduction.";

export const StackedHeader = (): ReactNode => (
  <PageHeader layout="stacked" title={TITLE}>
    <p className="text-muted-foreground">{INTRODUCTION}</p>
  </PageHeader>
);
