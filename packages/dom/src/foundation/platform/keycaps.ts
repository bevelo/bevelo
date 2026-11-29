// What a shortcut looks like when it is drawn as caps rather than written as a
// string: which glyph, and in which order.
//
// `@ui-kit/shortcuts` owns the string form (`formatShortcut`) and deliberately
// keeps the written order, so a documented binding reads the same in a menu and in
// the docs. A menu that renders one <kbd> per cap cannot keep the written order:
// the platform has one, and it is not the author's — "shift+mod+k" is ⇧⌘K on a Mac,
// where Command goes last, and Win+Shift+K or Ctrl+Shift+K elsewhere, where the
// Windows key goes first. That order, and the face of each cap, is this module.
//
// The chord arrives parsed, not as a string. A second chord grammar inside the
// foundation layer is exactly the drift this layer exists to remove, so the shape
// is structural — the shortcuts package's `ParsedChord` satisfies it — and this
// module never splits on "+". The labels are duplicated from that package's
// private tables instead of imported: core does not depend on shortcuts, and a
// component that renders caps and a hint beside them would otherwise disagree
// about the word for Escape. The report names the aliasing job.
//
// @experimental — the shape may change in any minor release; it becomes semver-stable
// when a component ships on it.

import type { KeyboardPlatform } from "./environment";

/** A modifier, as the chord parser named it. "mod" is not one of these: it is
 * resolved to meta or ctrl before the order is applied. */
export type ModifierKind = "ctrl" | "alt" | "shift" | "meta";

/**
 * A chord, already parsed. Structural on purpose: `ParsedChord` from
 * `@ui-kit/shortcuts` fits as it is, so a caller passes what it parsed instead of
 * the string it parsed it from.
 * @experimental
 */
export interface ChordShape {
  /** "mod" was written; it means meta on a Mac and ctrl elsewhere. */
  readonly mod?: boolean;
  readonly ctrl?: boolean;
  readonly alt?: boolean;
  readonly shift?: boolean;
  readonly meta?: boolean;
  /** Canonical, lower-case key name: "k", "escape", "arrowup", " ". */
  readonly key: string;
}

/**
 * One cap to render, as data. `name` is there for the stylesheet and the test;
 * `label` is what the user reads.
 * @experimental
 */
export interface Keycap {
  readonly kind: "modifier" | "key";
  readonly name: string;
  readonly label: string;
}

/**
 * The platform's modifier order, left to right.
 *
 * Apple prints ⌃⌥⇧⌘ — Command last, because it is the modifier every shortcut
 * holds and the eye should land on the distinctive key in the middle. Windows
 * prints the Windows key first ("Win+Shift+S"), and its documentation writes
 * Ctrl+Alt+ before Shift. A single order for both is what puts Ctrl before ⌘ on a
 * Mac and looks like a typo to every user of one.
 * @experimental
 */
const MAC_ORDER: readonly ModifierKind[] = Object.freeze(["ctrl", "alt", "shift", "meta"]);
const OTHER_ORDER: readonly ModifierKind[] = Object.freeze(["meta", "ctrl", "alt", "shift"]);

/**
 * The order the caps are drawn in, left to right.
 * @experimental
 */
export function keycapOrder(platform: KeyboardPlatform): readonly ModifierKind[] {
  return platform === "mac" ? MAC_ORDER : OTHER_ORDER;
}

/** The face of each modifier key on each platform. "Win" rather than "Meta"
 * because no Windows user calls it Meta and the cap is the hardware's own
 * label; Linux hosts pay for it, and `aria-keyshortcuts` stays correct either way. */
const MODIFIER_LABELS: Readonly<
  Record<KeyboardPlatform, Readonly<Record<ModifierKind, string>>>
> = {
  mac: { ctrl: "⌃", alt: "⌥", shift: "⇧", meta: "⌘" },
  other: { ctrl: "Ctrl", alt: "Alt", shift: "Shift", meta: "Win" },
};

/**
 * The keys whose printed face is worth a table.
 *
 * Arrows are glyphs on both platforms, which is the one place this table differs
 * from the string formatter: "ArrowUp" in a 24px cap is a reflow, and every
 * keyboard, Mac or PC, prints an arrow. A named key that is missing here is
 * title-cased ("f1" → "F1"), so the table only holds what a keyboard actually
 * prints.
 */
const KEY_LABELS: Readonly<Record<string, { readonly mac: string; readonly other: string }>> = {
  " ": { mac: "Space", other: "Space" },
  escape: { mac: "Esc", other: "Esc" },
  enter: { mac: "↩", other: "Enter" },
  backspace: { mac: "⌫", other: "Backspace" },
  delete: { mac: "⌦", other: "Delete" },
  tab: { mac: "⇥", other: "Tab" },
  arrowup: { mac: "↑", other: "↑" },
  arrowdown: { mac: "↓", other: "↓" },
  arrowleft: { mac: "←", other: "←" },
  arrowright: { mac: "→", other: "→" },
  pageup: { mac: "PageUp", other: "PageUp" },
  pagedown: { mac: "PageDown", other: "PageDown" },
  home: { mac: "Home", other: "Home" },
  end: { mac: "End", other: "End" },
  insert: { mac: "Insert", other: "Insert" },
};

/** Uppercases ASCII letters only. A cap shows the key's own face, and
 * `toUpperCase` turns "ß" into "SS" and "é" into "É" — neither is printed
 * anywhere. */
function asciiUpper(text: string): string {
  return text.replace(/[a-z]/g, (letter) => letter.toUpperCase());
}

/** The label for a key that is not in the table. */
function genericKeyLabel(name: string): string {
  const characters = [...name];
  if (characters.length === 1) {
    return asciiUpper(name);
  }
  const first = characters[0] ?? "";
  return asciiUpper(first) + name.slice(first.length);
}

/** The label for the main key of the chord. */
function keyLabel(name: string, platform: KeyboardPlatform): string {
  const lower = name.toLowerCase();
  const named = KEY_LABELS[lower];
  if (named !== undefined) {
    return named[platform];
  }
  return genericKeyLabel(name);
}

/** The modifiers of the chord, resolved, de-duplicated and ordered. */
function modifiersOf(chord: ChordShape, platform: KeyboardPlatform): ModifierKind[] {
  const written = new Set<ModifierKind>();
  if (chord.ctrl === true) {
    written.add("ctrl");
  }
  if (chord.alt === true) {
    written.add("alt");
  }
  if (chord.shift === true) {
    written.add("shift");
  }
  if (chord.meta === true) {
    written.add("meta");
  }
  if (chord.mod === true) {
    written.add(platform === "mac" ? "meta" : "ctrl");
  }
  return keycapOrder(platform).filter((modifier) => written.has(modifier));
}

/**
 * The caps for a chord: its modifiers in the platform's order, then the key.
 *
 * A chord with no main key answers its modifiers alone — a lone "shift" is what a
 * chord written as a modifier renders as, and returning a cap for an empty key
 * would draw a blank box. A chord that names nothing at all answers no caps, which
 * is what a caller that failed to parse should get rather than a placeholder.
 * @experimental
 */
export function keycaps(chord: ChordShape, platform: KeyboardPlatform): readonly Keycap[] {
  const caps: Keycap[] = [];
  for (const modifier of modifiersOf(chord, platform)) {
    caps.push({ kind: "modifier", name: modifier, label: MODIFIER_LABELS[platform][modifier] });
  }
  if (chord.key !== "") {
    caps.push({ kind: "key", name: chord.key.toLowerCase(), label: keyLabel(chord.key, platform) });
  }
  return caps;
}
