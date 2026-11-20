"use client";

import { MonitorIcon, MoonIcon, SunIcon } from "lucide-react";
import * as React from "react";
import { colorScheme, usePreference } from "@/lib/preferences";

const themes = [
  { value: "system", label: "System", icon: MonitorIcon },
  { value: "light", label: "Light", icon: SunIcon },
  { value: "dark", label: "Dark", icon: MoonIcon },
] as const;

const noSubscribe = () => () => {};

const toggleClass =
  "hit-area inline-flex size-8 items-center justify-center border border-transparent text-muted-foreground outline-none transition-colors select-none hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue data-pressed:border-foreground data-pressed:text-foreground [&_svg:not([class*='size-'])]:size-4";

function ThemeToggle() {
  const value = usePreference(colorScheme, "system");
  // The saved choice is only known after hydration, so the server's render
  // shows none pressed rather than the wrong one. The page's colors are right
  // before that, from `data-color-scheme`.
  const hydrated = React.useSyncExternalStore(noSubscribe, () => true, () => false);

  return (
    <div role="group" aria-label="Theme" className="flex w-fit items-center gap-1">
      {themes.map(({ value: theme, label, icon: Icon }) => {
        const pressed = hydrated && value === theme;
        return (
          <button
            key={theme}
            type="button"
            aria-pressed={pressed}
            aria-label={label}
            data-pressed={pressed ? "" : undefined}
            onClick={() => colorScheme.set(theme)}
            className={toggleClass}
          >
            <Icon />
          </button>
        );
      })}
    </div>
  );
}

export { ThemeToggle };
