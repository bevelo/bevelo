// @bevelo/shortcuts — one key listener, layering, platform-correct chords.
//
// A component never owns a document key listener. This package does: it maps
// "mod" to Command or Control, matches chords against KeyboardEvent.key, pauses a
// shortcut while a layer above its element is topmost, and keeps plain typing out
// of shortcuts that have no modifier. The command palette's host binds
// "mod+k" here and calls api.open() from the handler.
//
// The three renderings of a chord are separate on purpose: formatShortcut for a
// hint, matchesShortcut for a host that drives its own listener, and the
// aria-keyshortcuts value behind keyshortcutsFor for assistive technology. See
// keys.ts for why they cannot be one string.
//
// Stability: the whole package is @experimental and may change in any minor release.

export { ariaShortcut, formatShortcut, matchesShortcut } from "./keys";
export type { FormatShortcutOptions, ShortcutPlatform } from "./keys";
export { createShortcuts } from "./registry";
export type {
  ShortcutHandler,
  ShortcutInfo,
  ShortcutOptions,
  Shortcuts,
  ShortcutsOptions,
} from "./registry";
