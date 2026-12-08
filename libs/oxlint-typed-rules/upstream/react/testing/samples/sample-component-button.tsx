import React from "react";

/** @hime5 oxlint-typed-rules.sample-component-button.button-props */
type ButtonProps = {
  children: React.ReactNode;
  onClick: () => void;
};

export function Button({ children }: ButtonProps) {
  return <button type="button">{children}</button>;
}
