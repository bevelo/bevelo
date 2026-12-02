# @bevelo/shortcuts

Keyboard shortcuts with one document listener. Chords are written once (`"mod+k"`) and
read three ways that agree: the key event that runs them, the hint a menu shows
(`⌘K` on a Mac, `Ctrl+K` elsewhere) and the `aria-keyshortcuts` value. Shortcuts can be
grouped into scopes, pause while a layer above their element is open, and stay out of
plain typing.

## Install

```sh
pnpm add @bevelo/shortcuts
```

## Usage

```ts
import { createShortcuts, formatShortcut } from "@bevelo/shortcuts";

const shortcuts = createShortcuts();

const unregister = shortcuts.register("mod+k", () => {
  openPalette();
  return true; // claimed: the event is prevented
});

hint.textContent = formatShortcut("mod+k");

// Later:
unregister();
shortcuts.dispose();

declare function openPalette(): void;
declare const hint: HTMLElement;
```

## Stability

The package is `@experimental` and may change in any minor release.

## Docs

See the shortcuts utility page in the
[Bevelo docs](https://github.com/bevelo/bevelo/tree/main/apps/docs/src/content/docs).
