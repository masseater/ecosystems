/** @hime5 react-ui.color-scheme.dark Media query that matches when the system prefers a dark appearance. */
const DARK = "(prefers-color-scheme: dark)";

export const followColorScheme = (): void => {
  const query = globalThis.matchMedia(DARK);
  const apply = (): void => {
    document.documentElement.classList.toggle("dark", query.matches);
  };
  apply();
  query.addEventListener("change", apply);
};
