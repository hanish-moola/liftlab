export const storageKey = "next-set-appearance";

// Run synchronously in <head>, before the first paint. CSS tracks OS changes
// when there is no explicit override, including when storage is blocked.
export const initializeAppearance = `try {
  const theme = localStorage.getItem("${storageKey}");
  if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
} catch {}`;

export const choices = ["system", "light", "dark"] as const;
type Theme = typeof choices[number];

export function setTheme(theme: Theme) {
  const root = document.documentElement;
  if (theme === "system") delete root.dataset.theme;
  else root.dataset.theme = theme;
  try {
    if (theme === "system") localStorage.removeItem(storageKey);
    else localStorage.setItem(storageKey, theme);
  } catch {
    // Private browsing may only allow a change for the current document.
  }
}
