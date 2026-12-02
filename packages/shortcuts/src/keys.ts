// Chords: reading them, matching them, and writing them three ways.
//
// A shortcut is authored once ("mod+shift+k") and then read by three audiences
// that must agree: the KeyboardEvent that should run it, the hint a menu shows,
// and the aria-keyshortcuts value a screen reader announces. They live in one
// module because that agreement is the whole point — "mod" means Command on a
// Mac and Control elsewhere, and a hint that says "⌘K" while the matcher wants
// Control on Windows is a defect that only shows up on someone else's machine.
//
// Matching is by event.key, not event.code. code names a physical key, so a
// layout-independent "mod+;" would fire for whatever character sits where ";" sits
// on a US deck; key names the character the user actually sees. The price is that
// a symbol which only exists behind Shift ("!", "?") cannot be written as a chord,
// because the chord would have to demand Shift and the shifted character at once.
// Letters, digits, unshifted punctuation and named keys ("escape", "arrowup") are
// what the kit binds; the limitation is documented on matchesShortcut instead of
// being papered over with an event.code fallback, which would make one chord mean
// different keys on different layouts.
//
// @experimental — may change in any minor release.

/** Which modifier "mod" resolves to. Passed explicitly in tests and on a host
 * that renders hints for a platform other than the one it runs on. */
export type ShortcutPlatform = "mac" | "other";

/** The written form of one chord, parsed. The written string is what `list()`
 * reports; this is what dispatch compares against. */
export interface ParsedChord {
  /** "mod" was written; its meaning depends on the platform. */
  readonly mod: boolean;
  readonly ctrl: boolean;
  readonly alt: boolean;
  readonly shift: boolean;
  readonly meta: boolean;
  /** Canonical, lower-case key name compared against `event.key`. */
  readonly key: string;
}

type ModifierName = "mod" | "ctrl" | "alt" | "shift" | "meta";

const MODIFIER_ALIASES = new Map<string, ModifierName>([
  ["mod", "mod"],
  ["cmd", "meta"],
  ["command", "meta"],
  ["meta", "meta"],
  ["ctrl", "ctrl"],
  ["control", "ctrl"],
  ["alt", "alt"],
  ["option", "alt"],
  ["opt", "alt"],
  ["shift", "shift"],
]);

/** Spellings a host may write for keys whose `event.key` differs. */
const KEY_ALIASES = new Map<string, string>([
  ["esc", "escape"],
  ["return", "enter"],
  ["space", " "],
  ["spacebar", " "],
  ["del", "delete"],
  ["up", "arrowup"],
  ["down", "arrowdown"],
  ["left", "arrowleft"],
  ["right", "arrowright"],
  ["pgup", "pageup"],
  ["pgdn", "pagedown"],
]);

/** Lower-cases `event.key` without trimming, because Space is " ". */
function canonicalKey(raw: string): string {
  const lower = raw.toLowerCase();
  return KEY_ALIASES.get(lower) ?? lower;
}

function splitTokens(keys: string): readonly string[] {
  return keys
    .trim()
    .split("+")
    .map((token) => token.trim().toLowerCase());
}

/**
 * Parses "mod+shift+k" into flags and a key.
 *
 * `undefined` means the string is not a chord at all (empty, a lone modifier, two
 * plain keys, an empty token). Registering one is a programming error, so
 * `createShortcuts` throws on it rather than installing a binding that can never
 * fire — a dead shortcut is discovered by a user, not by the host that added it.
 *
 * Duplicated modifiers collapse ("shift+shift+k" is still one Shift) and the
 * modifiers may appear in any order; the written order is preserved for display.
 */
export function parseChord(keys: string): ParsedChord | undefined {
  const trimmed = keys.trim();
  if (trimmed === "") {
    return undefined;
  }
  // A lone "+" is the plus key. Inside a longer chord "+" is always the
  // separator, so the literal plus cannot be combined with a modifier; that is
  // rarer than misreading "mod++" as something meaningful.
  if (trimmed === "+") {
    return { mod: false, ctrl: false, alt: false, shift: false, meta: false, key: "+" };
  }
  let mod = false;
  let ctrl = false;
  let alt = false;
  let shift = false;
  let meta = false;
  let key: string | undefined;
  for (const token of splitTokens(trimmed)) {
    if (token === "") {
      return undefined;
    }
    const modifier = MODIFIER_ALIASES.get(token);
    if (modifier !== undefined) {
      if (key !== undefined) {
        return undefined;
      }
      mod = mod || modifier === "mod";
      ctrl = ctrl || modifier === "ctrl";
      alt = alt || modifier === "alt";
      shift = shift || modifier === "shift";
      meta = meta || modifier === "meta";
      continue;
    }
    if (key !== undefined) {
      return undefined;
    }
    key = canonicalKey(token);
  }
  if (key === undefined || key === "") {
    return undefined;
  }
  return { mod, ctrl, alt, shift, meta, key };
}

/**
 * The platform a host most likely runs.
 *
 * Read at call time rather than frozen at import, so a test that stubs the
 * navigator and the host that formats a hint for the platform being viewed both
 * get the answer they expect. Every entry point accepts an explicit platform, so
 * this is only the default a caller can override.
 */
export function detectPlatform(): ShortcutPlatform {
  if (typeof navigator === "undefined") {
    return "other";
  }
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  const hint = nav.userAgentData?.platform ?? nav.platform ?? nav.userAgent ?? "";
  return /mac|iphone|ipad|ipod/i.test(hint) ? "mac" : "other";
}

interface ExpectedModifiers {
  readonly ctrl: boolean;
  readonly alt: boolean;
  readonly shift: boolean;
  readonly meta: boolean;
}

function expectedModifiers(chord: ParsedChord, platform: ShortcutPlatform): ExpectedModifiers {
  return {
    ctrl: chord.ctrl || (chord.mod && platform === "other"),
    alt: chord.alt,
    shift: chord.shift,
    meta: chord.meta || (chord.mod && platform === "mac"),
  };
}

/** Matches a parsed chord, the form dispatch uses after the first parse. */
export function matchesChord(
  event: KeyboardEvent,
  chord: ParsedChord,
  platform: ShortcutPlatform = detectPlatform(),
): boolean {
  const expected = expectedModifiers(chord, platform);
  // Exact equality, not "at least": a chord that says mod+k must not fire on
  // mod+shift+k, which is how every editor keeps its two bindings apart.
  if (event.ctrlKey !== expected.ctrl) {
    return false;
  }
  if (event.altKey !== expected.alt) {
    return false;
  }
  if (event.shiftKey !== expected.shift) {
    return false;
  }
  if (event.metaKey !== expected.meta) {
    return false;
  }
  return canonicalKey(event.key) === chord.key;
}

/**
 * Whether the event is the chord.
 *
 * "mod" is Command on a Mac and Control elsewhere, so the same host code binds
 * correctly on both. Every modifier must match exactly, and the key is compared
 * through `event.key` case-insensitively: "mod+shift+k" fires for a K typed with
 * Shift, while "shift+1" does not fire for "!", because the key became a symbol
 * and "1" is no longer what `event.key` reports.
 */
export function matchesShortcut(
  event: KeyboardEvent,
  keys: string,
  platform: ShortcutPlatform = detectPlatform(),
): boolean {
  const chord = parseChord(keys);
  if (chord === undefined) {
    return false;
  }
  return matchesChord(event, chord, platform);
}

const MAC_MODIFIER_LABELS: Readonly<Record<Exclude<ModifierName, "mod">, string>> = {
  ctrl: "⌃",
  alt: "⌥",
  shift: "⇧",
  meta: "⌘",
};

const OTHER_MODIFIER_LABELS: Readonly<Record<Exclude<ModifierName, "mod">, string>> = {
  ctrl: "Ctrl",
  alt: "Alt",
  shift: "Shift",
  meta: "Meta",
};

const MAC_KEY_LABELS: Readonly<Record<string, string>> = {
  escape: "Esc",
  enter: "↩",
  backspace: "⌫",
  delete: "⌦",
  tab: "⇥",
  " ": "Space",
  arrowup: "↑",
  arrowdown: "↓",
  arrowleft: "←",
  arrowright: "→",
  pageup: "PageUp",
  pagedown: "PageDown",
  home: "Home",
  end: "End",
  insert: "Insert",
};

const OTHER_KEY_LABELS: Readonly<Record<string, string>> = {
  escape: "Esc",
  enter: "Enter",
  backspace: "Backspace",
  delete: "Delete",
  tab: "Tab",
  " ": "Space",
  arrowup: "ArrowUp",
  arrowdown: "ArrowDown",
  arrowleft: "ArrowLeft",
  arrowright: "ArrowRight",
  pageup: "PageUp",
  pagedown: "PageDown",
  home: "Home",
  end: "End",
  insert: "Insert",
};

function titleKey(key: string): string {
  const first = key.charAt(0).toUpperCase();
  return first + key.slice(1);
}

function displayKey(key: string, platform: ShortcutPlatform): string {
  const labels = platform === "mac" ? MAC_KEY_LABELS : OTHER_KEY_LABELS;
  const named = labels[key];
  if (named !== undefined) {
    return named;
  }
  // A single character keeps its own face ("K", ",", "1"); "f1" becomes "F1".
  return key.length === 1 ? key.toUpperCase() : titleKey(key);
}

/** The modifier labels for a platform, in the order the host wrote them. "mod"
 * resolves to Command on a Mac and Control elsewhere, which is the only mapping
 * a hint has to get right. */
function displayModifier(modifier: ModifierName, platform: ShortcutPlatform): string {
  if (modifier === "mod") {
    return platform === "mac" ? MAC_MODIFIER_LABELS.meta : OTHER_MODIFIER_LABELS.ctrl;
  }
  const labels = platform === "mac" ? MAC_MODIFIER_LABELS : OTHER_MODIFIER_LABELS;
  return labels[modifier];
}

export interface FormatShortcutOptions {
  /** Defaults to the running platform. */
  platform?: ShortcutPlatform;
}

/**
 * Renders a chord the way a hint row shows it: "mod+k" is "⌘K" on a Mac and
 * "Ctrl+K" elsewhere, "shift+alt+p" is "⇧⌥P" or "Shift+Alt+P".
 *
 * Modifier order follows the written order, not a canonical one: the host writes
 * the chord once and it is displayed the same way everywhere, so a menu and the
 * documented binding cannot drift. An invalid chord is returned unchanged — a
 * display helper must not throw in a render.
 */
export function formatShortcut(
  keys: string,
  options: FormatShortcutOptions = {},
): string {
  const platform = options.platform ?? detectPlatform();
  const chord = parseChord(keys);
  if (chord === undefined) {
    return keys;
  }
  const labels: string[] = [];
  const seen = new Set<string>();
  for (const token of splitTokens(keys)) {
    const modifier = MODIFIER_ALIASES.get(token);
    if (modifier === undefined || seen.has(modifier)) {
      continue;
    }
    seen.add(modifier);
    labels.push(displayModifier(modifier, platform));
  }
  labels.push(displayKey(chord.key, platform));
  // Apple writes its glyphs together ("⌘⇧K"); the word labels on other
  // platforms need the separator to stay readable ("Ctrl+Shift+K").
  return labels.join(platform === "mac" ? "" : "+");
}

const ARIA_MODIFIER_NAMES: Readonly<Record<Exclude<ModifierName, "mod">, string>> = {
  ctrl: "Control",
  alt: "Alt",
  shift: "Shift",
  meta: "Meta",
};

const ARIA_KEY_NAMES: Readonly<Record<string, string>> = {
  escape: "Escape",
  enter: "Enter",
  backspace: "Backspace",
  delete: "Delete",
  tab: "Tab",
  " ": "Space",
  arrowup: "ArrowUp",
  arrowdown: "ArrowDown",
  arrowleft: "ArrowLeft",
  arrowright: "ArrowRight",
  pageup: "PageUp",
  pagedown: "PageDown",
  home: "Home",
  end: "End",
  insert: "Insert",
};

function ariaKeyName(key: string): string {
  const named = ARIA_KEY_NAMES[key];
  if (named !== undefined) {
    return named;
  }
  return key.length === 1 ? key.toUpperCase() : titleKey(key);
}

/**
 * The `aria-keyshortcuts` value for a chord, in the DOM key vocabulary that
 * assistive technology understands ("Meta+K", "Control+Shift+P", "Escape").
 *
 * This is deliberately not `formatShortcut`: screen readers compare the value
 * with KeyboardEvent.key names, so the pretty glyphs would be unusable there.
 * `undefined` for a chord that cannot be parsed, so a caller can omit the
 * attribute instead of announcing a broken binding.
 */
export function ariaShortcut(
  keys: string,
  platform: ShortcutPlatform = detectPlatform(),
): string | undefined {
  const chord = parseChord(keys);
  if (chord === undefined) {
    return undefined;
  }
  const names: string[] = [];
  const seen = new Set<string>();
  const push = (name: string): void => {
    if (!seen.has(name)) {
      seen.add(name);
      names.push(name);
    }
  };
  for (const token of splitTokens(keys)) {
    const modifier = MODIFIER_ALIASES.get(token);
    if (modifier === undefined) {
      continue;
    }
    if (modifier === "mod") {
      push(platform === "mac" ? "Meta" : "Control");
    } else {
      push(ARIA_MODIFIER_NAMES[modifier]);
    }
  }
  names.push(ariaKeyName(chord.key));
  return names.join("+");
}
