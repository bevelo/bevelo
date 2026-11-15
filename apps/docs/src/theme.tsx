import { useEffect, useState } from "react";

/**
 * The theme, in three states rather than two: `system` follows the operating
 * system and is the default, `light` and `dark` pin it. The choice is a single
 * value because a theme toggle that remembers "system" as two booleans cannot
 * explain itself — clicking from system to light to dark and back has to return
 * to "follow the OS", not to "whatever the OS was at the time".
 *
 * The docs site sets its own variables (see styles.css) — @ui-kit/styles is a
 * host choice, and this page has to work without it.
 */
export type Theme = "system" | "light" | "dark";

/** The key the preference is stored under. Exported so a test does not retype it. */
export const THEME_STORAGE_KEY = "ui-kit-theme";

/** The order the toggle cycles in: what the page shows now, then the two pins. */
export const THEMES: readonly Theme[] = ["system", "light", "dark"];

function isTheme(value: unknown): value is Theme {
  return value === "system" || value === "light" || value === "dark";
}

/**
 * The stored preference, or `system` when there is none or storage is
 * unavailable (a file URL, a blocked cookie, a private window that throws).
 * Reading never writes: a first visit must not look like a choice.
 */
export function readTheme(): Theme {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isTheme(stored) ? stored : "system";
  } catch {
    return "system";
  }
}

/**
 * Writes the theme where CSS reads it. The attribute stays on `<html>` in all
 * three states, including `system`: the stylesheet uses the attribute to know
 * that "no preference" is a real value rather than a missing one, and the
 * toggle's accessible label is derived from the same value.
 */
export function applyTheme(theme: Theme): void {
  const root = document.documentElement;
  root.dataset.theme = theme;
  // Keep the CSS system colours in step with the explicit pins; `light dark`
  // hands the choice back to the browser, which is exactly what system means.
  root.style.colorScheme = theme === "system" ? "light dark" : theme;
}

/** Persists the choice. A failed write is not a failed toggle: the DOM still changed. */
export function storeTheme(theme: Theme): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Storage denied: the theme still applies for this page.
  }
}

/** The next theme in the cycle, wrapped. */
export function nextTheme(theme: Theme): Theme {
  if (theme === "system") {
    return "light";
  }
  return theme === "light" ? "dark" : "system";
}

/** The label the button shows: the current state, in one word. */
export function themeLabel(theme: Theme): string {
  return theme === "system" ? "System" : theme === "light" ? "Light" : "Dark";
}

/**
 * Reads the stored theme before React mounts, so the first paint is already in
 * the right theme. Called once from main.tsx; kept out of module scope so
 * importing this file is not a side effect.
 */
export function initTheme(): Theme {
  const theme = readTheme();
  applyTheme(theme);
  return theme;
}

/**
 * The header control: one button that cycles system → light → dark → system.
 * A three-state cycle is smaller than a select and honest about the third
 * state, which a binary switch has to fake.
 */
export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(readTheme);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const upcoming = nextTheme(theme);
  return (
    <button
      type="button"
      className="theme-toggle"
      data-theme-state={theme}
      aria-label={`Theme: ${themeLabel(theme)}. Switch to ${themeLabel(upcoming)}.`}
      title={`Theme: ${themeLabel(theme)} — switch to ${themeLabel(upcoming)}`}
      onClick={() => {
        setTheme(upcoming);
        storeTheme(upcoming);
      }}
    >
      <span aria-hidden="true">{theme === "system" ? "◐" : theme === "light" ? "☀" : "☾"}</span>
      <span>{themeLabel(theme)}</span>
    </button>
  );
}
