const THEME_KEY = "komsu_theme";

export type Theme = "light" | "dark";

function storage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function readTheme(store: Pick<Storage, "getItem"> | null = storage()): Theme {
  return store?.getItem(THEME_KEY) === "dark" ? "dark" : "light";
}

export function applyTheme(theme: Theme) {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
}

export function setTheme(theme: Theme, store: Pick<Storage, "setItem"> | null = storage()) {
  store?.setItem(THEME_KEY, theme);
  if (!store || store === storage()) applyTheme(theme);
}
