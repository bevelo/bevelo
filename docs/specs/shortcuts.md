# @ui-kit/shortcuts — one listener, many scopes

The reference kit keeps shortcuts in foundation/shortcuts: one key listener, named scopes, layer
awareness (a modal pauses page shortcuts), platform-correct modifier mapping, and
`aria-keyshortcuts` text. We have none of that; the command palette's `openShortcut` was left
unimplemented for exactly this reason.

## Files
- packages/shortcuts/package.json, tsconfig.json, vite.config.ts (copy the shape of packages/web)
- packages/shortcuts/src/index.ts (or split: keys.ts, registry.ts, index.ts)
- packages/shortcuts/test/shortcuts.test.ts  (>= 20 tests)

Read packages/core/src/platform.ts (the layer stack) and packages/core/src/components/command.ts.

## API
- `formatShortcut(keys: string, options?: { platform?: "mac" | "other" }): string` — normalises
  "mod+k" to "⌘K" on a Mac and "Ctrl+K" elsewhere; "shift+alt+p" -> "⇧⌥P"/"Shift+Alt+P";
  single letters uppercase; a non-modifier key keeps its own name ("escape" -> "Esc").
- `matchesShortcut(event: KeyboardEvent, keys: string, platform?): boolean` — a chord like
  "mod+shift+k" matches only when exactly those modifiers are down (a chord requiring shift does
  not match when shift is also what changed the key into a symbol: compare `event.code`-free
  lowercased `event.key` for letters/digits, and the named key for "escape"/"arrowup"/…).
- `createShortcuts(options?: { target?: Document; platform?: "mac" | "other" }): Shortcuts` where
  Shortcuts is:
  - `register(keys, handler, options?: { scope?: string; element?: Element; when?: () => boolean;
    id?: string; description?: string }): () => void` (unregister)
  - `setScope(scope: string, active: boolean): void`
  - `list(): readonly ShortcutInfo[]` (keys, id, description, scope, enabled)
  - `handle(event: KeyboardEvent): boolean` — the pure dispatch used by the listener (exported so
    tests and a host with its own listener can share it)
  - `dispose(): void`
  - `keyshortcutsFor(id: string): string | undefined` — the `aria-keyshortcuts` value for a control.
- Semantics to pin: a shortcut runs only when its scope is active (no scope = always), when its
  `when()` allows it, and when the key event is not already handled (`event.defaultPrevented`);
  a handler that calls `preventDefault` stops the event; typing in an input/textarea/contenteditable
  skips shortcuts that have no modifier ("k" alone must not fire in a text field), while
  "mod+k" still works there; `element` shortcuts only fire while the layer stack says that element's
  layer is topmost (use the platform's `isTopLayer`/`layers`), so a modal pauses page shortcuts;
  Escape is never claimed unless registered explicitly (the platform owns dismissal).

## Tests
formatShortcut on both platforms for mod/shift/alt/punctuation; matchesShortcut positive and
negative (wrong modifier, extra modifier, shift-symbol case); register/unregister/dispose removes
the listener; scope activation; `when` veto; already-defaultPrevented ignored; typing guard for
plain vs mod combos; element shortcut paused by a modal layer and resumed after; list() shape;
keyshortcutsFor; two shortcuts on the same keys prefer the later registration? (decide and pin:
first registered wins, documented); repeated keys do not fire twice for one event.

Write ONLY the files listed. Never edit another package's files, root configs, or capabilities.json
(the lead updates it). No new dependencies beyond what the spec allows (offline). A hanging test is
your bug. No console/process debug output in committed code.
Report: files, tests, decisions, deviations, what you could not do and why.