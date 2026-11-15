// Keyboard shortcuts for a React host: @ui-kit/shortcuts owns the one listener,
// the scopes and the layer awareness, so a host's shortcut and a component's
// hint go through the same registry.
export { createShortcuts, formatShortcut, matchesShortcut } from "@ui-kit/shortcuts";
export type {
  FormatShortcutOptions,
  ShortcutHandler,
  ShortcutInfo,
  ShortcutOptions,
  Shortcuts,
  ShortcutsOptions,
  ShortcutPlatform,
} from "@ui-kit/shortcuts";
