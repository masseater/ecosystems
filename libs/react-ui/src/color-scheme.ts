/**
 * Media query that matches when the system prefers a dark appearance.
 * @hime5 react-ui.color-scheme.dark
 */
const DARK = "(prefers-color-scheme: dark)";

/**
 * Keeps the document's dark class in step with the system color scheme, including later changes.
 */
export const followColorScheme = (): void => {
  const query = globalThis.matchMedia(DARK);
  const apply = (): void => {
    document.documentElement.classList.toggle("dark", query.matches);
  };
  apply();
  query.addEventListener("change", apply);
};
