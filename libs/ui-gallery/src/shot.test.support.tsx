import type { ReactNode } from "react";

/** Fixed-width frame on the page background that a gallery screenshot captures. */
export const Shot = ({
  width,
  children,
}: Readonly<{ width: string; children: ReactNode }>): ReactNode => (
  <section className={`bg-background flex flex-col gap-6 p-6 ${width}`}>{children}</section>
);
