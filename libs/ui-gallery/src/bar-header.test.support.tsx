import { Button } from "@r_masseater/react-ui/button";
import { PageHeader } from "@r_masseater/react-ui/page-header";
import type { ReactNode } from "react";

const TITLE = "Interview notes";
const COPY = "Copy";
const SAVE = "Save";

export const BarHeader = (): ReactNode => (
  <PageHeader layout="bar" title={TITLE}>
    <Button variant="outline" size="sm">
      {COPY}
    </Button>
    <Button size="sm">{SAVE}</Button>
  </PageHeader>
);
