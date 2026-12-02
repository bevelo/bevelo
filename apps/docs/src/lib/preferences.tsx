import { createPreferences } from "@bevelo/react/preferences";
import * as React from "react";
import { frameworkIds, isFramework, type Framework } from "./framework-meta";

// Ported from the reference docs' lib/preferences.ts. The reference builds on
// @ui-sdk/core's attribute-reflecting preferences; this app's kit ships
// createPreferences (a JSON localStorage store), so the attribute half lives
// here: every store below mirrors its value onto a data-* attribute on
// <html>, which is what global.css's light-dark() tokens and dark: variant
// already read. An inline script in __root sets the same attributes before
// first paint, so a saved choice never flashes.

function pref<T extends string>(key: string, values: readonly T[], fallback: T) {
  const store = createPreferences<T>({
    key,
    default: fallback,
    schema: (value) => (typeof value === "string" && values.includes(value as T) ? (value as T) : undefined),
  });
  return store;
}

const colorScheme = pref("theme", ["system", "light", "dark"] as const, "system");
const framework = pref("framework", ["", ...frameworkIds] as const, "");
const packageManager = pref("tabs:package-manager", ["npm", "pnpm", "yarn", "bun"] as const, "npm");
const styling = pref("tabs:styling", ["css", "tailwind"] as const, "css");

const attributes: [store: { get(): string; subscribe(l: () => void): () => void }, name: string][] = [
  [colorScheme, "data-color-scheme"],
  [framework, "data-framework"],
  [packageManager, "data-package-manager"],
  [styling, "data-styling"],
];

function reflect(store: { get(): string }, name: string): void {
  const value = store.get();
  if (value === "") {
    document.documentElement.removeAttribute(name);
  } else {
    document.documentElement.setAttribute(name, value);
  }
}

/** The preferences' document attributes, kept in step with the stores. Mount
 * once near the root; the pre-paint script in __root covers first paint. */
function Preferences({ children }: { children: React.ReactNode }) {
  React.useEffect(() => {
    const unsubs = attributes.map(([store, name]) => {
      reflect(store, name);
      return store.subscribe(() => reflect(store, name));
    });
    return () => unsubs.forEach((unsub) => unsub());
  }, []);
  return <>{children}</>;
}

// The server snapshot is the default, not store.get(): on the client that reads
// localStorage, so a saved choice would hydrate-mismatch the server's HTML. The
// live value takes over after hydration, which is the intended progressive
// enhancement (the reference's initialState.value plays the same role).
function usePreference<T extends string>(
  store: { get(): T; subscribe(l: () => void): () => void },
  fallback: T,
) {
  return React.useSyncExternalStore(store.subscribe, () => store.get(), () => fallback);
}

/** "" until the reader picks one; the pages are static, so nothing reads it
 * on the server. */
function setFramework(next: Framework) {
  framework.set(next);
}

function useSavedFramework(): Framework | undefined {
  const value = usePreference(framework, "");
  return isFramework(value) ? value : undefined;
}

/** The framework the page was built for. Shared pages pass theirs through
 * context; until the lens lands, every shared page reads React. */
const RenderedFramework = React.createContext<Framework | undefined>(undefined);

function useFramework(): [Framework, (next: Framework) => void] {
  const rendered = React.useContext(RenderedFramework);
  const saved = useSavedFramework();
  return [rendered ?? saved ?? "react", setFramework];
}

export {
  colorScheme,
  framework,
  packageManager,
  Preferences,
  RenderedFramework,
  setFramework,
  styling,
  useFramework,
  usePreference,
  useSavedFramework,
};
