import type { ReactNode } from "react";

/**
 * Gallery cell that shows a component under the code name of the variant it renders, so a
 * screenshot tells the variants apart.
 */
export const Labeled = ({
  name,
  children,
}: Readonly<{ name: string; children: ReactNode }>): ReactNode => (
  <div className="flex flex-col gap-2">
    <code className="text-muted-foreground text-xs">{name}</code>
    {children}
  </div>
);
