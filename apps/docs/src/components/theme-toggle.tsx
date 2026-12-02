// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
"use client";

import { Toggle, ToggleGroup } from "@/components/ui/toggle-group";
import { colorScheme, usePreference } from "@/lib/preferences";
import { MonitorIcon, MoonIcon, SunIcon } from "lucide-react";
import * as React from "react";

const themes = [
  { value: "system", label: "System", icon: MonitorIcon },
  { value: "light", label: "Light", icon: SunIcon },
  { value: "dark", label: "Dark", icon: MoonIcon },
] as const;

const noSubscribe = () => () => {};

function ThemeToggle() {
  const value = usePreference(colorScheme, "system");
  // The saved choice is only known after hydration, so the server's render
  // shows none pressed rather than the wrong one. The page's colors are right
  // before that, from `data-color-scheme`.
  const hydrated = React.useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false,
  );

  return (
    <ToggleGroup
      aria-label="Theme"
      value={hydrated ? [value] : []}
      onChange={(next) => {
        // A pressed toggle stays pressed: there's always a theme.
        if (!next.length) {
          return;
        }
        colorScheme.set(next[next.length - 1] as "system" | "light" | "dark");
      }}
    >
      {themes.map(({ value: themeValue, label, icon: Icon }) => (
        <Toggle key={themeValue} value={themeValue} aria-label={label}>
          <Icon />
        </Toggle>
      ))}
    </ToggleGroup>
  );
}

export { ThemeToggle };
