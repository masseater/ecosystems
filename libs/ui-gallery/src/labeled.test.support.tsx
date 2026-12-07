import type { ReactNode } from "react";

export const Labeled = ({
  name,
  children,
}: Readonly<{ name: string; children: ReactNode }>): ReactNode => (
  <div className="flex flex-col gap-2">
    <code className="text-muted-foreground text-xs">{name}</code>
    {children}
  </div>
);
