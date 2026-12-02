# @bevelo/dom

The DOM layer of the Bevelo kit: layers and dismissal, focus restore, presence attributes,
portals, scroll lock, inertness, roving focus, and the platform readers (media
preferences, viewport, visibility, clipboard) that `@bevelo/core` and the framework
adapters build on. It owns the single layer stack; an adapter must not keep a second one.

This is the kit's DOM layer, not a general-purpose DOM library. Some exports are glue for
one component (for example `ratingStarFractionForPress`), shaped by what core needs.

## Install

```sh
pnpm add @bevelo/dom
```

Most hosts get it through `@bevelo/core` or an adapter rather than importing it directly.

## Usage

```ts
import { createRovingFocus } from "@bevelo/dom";

const toolbar = document.querySelector<HTMLElement>("[role=toolbar]")!;
const roving = createRovingFocus(toolbar, {
  itemSelector: "button:not([disabled])",
  orientation: "horizontal",
  loop: true,
});

// Arrow keys now move focus between the buttons; one of them holds tabindex=0.
roving.destroy();
```

## Stability

The package is `@experimental` and may change in any minor release.

## Docs

The repository is at https://github.com/bevelo/bevelo.
