import type { ReactNode } from "react";

export const Shot = ({
  width,
  children,
}: Readonly<{ width: string; children: ReactNode }>): ReactNode => (
  <section className={`bg-background flex flex-col gap-6 p-6 ${width}`}>{children}</section>
);
