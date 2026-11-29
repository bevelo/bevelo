// The colour scheme, as a decision: what the app chose (light, dark, or follow the
// system), what the system prefers, and what that resolves to. The "system" case is
// kept explicit rather than collapsed into light or dark, because three different
// readers need to see it: the app has to render a control that says "Follow system",
// the first paint has to know it may have to wait for the media query, and a server
// render has to know it does not know yet.
//
// The system preference comes in as a snapshot for the same reason the pointer
// does: prefers-color-scheme is a DOM edge, and a pure function over two booleans
// can be tested at the boundaries (no answer, one answer, both, contradictory) that
// a real browser will not produce on demand. Anything the host could not ask about
// is left out, and "did not say" resolves to "unknown" rather than to light: dark
// mode flickering from light on the first paint is the cost of guessing.
//
// The preference itself is a preference like any other, so colorSchemeDefinition
// hands back the definition (key, default, fixed codec) a host can pass to
// createPreferenceStore.

import { definePreference, enumCodec, type PreferenceDefinition } from "./definition";

/**
 * What the app chose. "system" is a real choice and not the absence of one.
 * @experimental
 */
export type ColorSchemePreference = "light" | "dark" | "system";

/**
 * What actually paints.
 * @experimental
 */
export type ResolvedColorScheme = "light" | "dark";

/**
 * What the system prefers, or "unknown" when the host could not ask — the server,
 * the first render, a browser without prefers-color-scheme.
 * @experimental
 */
export type SystemColorScheme = ResolvedColorScheme | "unknown";

/**
 * What the host read from the media feature. Either side may be left out; both may
 * be given, and a contradictory pair is treated as unknown rather than guessed at.
 * @experimental
 */
export interface ColorSchemeMedia {
  /** (prefers-color-scheme: dark).matches. */
  readonly prefersDark?: boolean;
  /** (prefers-color-scheme: light).matches. */
  readonly prefersLight?: boolean;
}

/**
 * The decision, with the "system" case still visible.
 * @experimental
 */
export interface ColorSchemeDecision {
  /** What the app chose. */
  readonly preference: ColorSchemePreference;
  /** What the system prefers, or "unknown". */
  readonly system: SystemColorScheme;
  /** What paints: the choice, or the system when the choice is "system". */
  readonly resolved: SystemColorScheme;
  /** Which of the two decided: the app's choice or the system's. */
  readonly source: "preference" | "system";
  /** True when "system" was chosen and the system is not known yet: the first
   * paint must not commit to light. */
  readonly pending: boolean;
}

/**
 * The values a colour scheme preference accepts, in the order a control shows
 * them: following the system first, because it is the default and the least
 * surprising choice.
 * @experimental
 */
export const COLOR_SCHEME_VALUES: readonly ColorSchemePreference[] = ["system", "light", "dark"];

/**
 * What the system prefers, from what the host could read.
 *
 * A query that does not match answers the other scheme, which is what a
 * two-valued media feature means: prefersDark false is a light system. Both false
 * or both true is a snapshot that cannot be true, and it resolves to unknown
 * rather than to whichever branch happened to be tested first.
 * @experimental
 */
export function systemColorScheme(media: ColorSchemeMedia = {}): SystemColorScheme {
  const dark = media.prefersDark;
  const light = media.prefersLight;
  if (dark === true && light !== true) {
    return "dark";
  }
  if (light === true && dark !== true) {
    return "light";
  }
  if (dark === false && light === undefined) {
    return "light";
  }
  if (light === false && dark === undefined) {
    return "dark";
  }
  return "unknown";
}

/**
 * What a choice and a system preference resolve to.
 *
 * The "system" case is the one worth naming: it resolves to what the system says,
 * keeps the system's own answer in the decision, and marks itself pending when
 * the system has not answered. A caller that ignores the system field sees a
 * resolved light or dark and a pending flag, which is enough to defer the paint
 * rather than flash the wrong theme.
 * @experimental
 */
export function decideColorScheme(
  preference: ColorSchemePreference,
  media: ColorSchemeMedia = {},
): ColorSchemeDecision {
  const system = systemColorScheme(media);
  if (preference !== "system") {
    return { preference, system, resolved: preference, source: "preference", pending: false };
  }
  return { preference, system, resolved: system, source: "system", pending: system === "unknown" };
}

/**
 * What colorSchemeDefinition may be told.
 * @experimental
 */
export interface ColorSchemeDefinitionOptions {
  /** The storage key; defaults to "color-scheme". */
  readonly key?: string;
  /** The choice before anything is stored; defaults to "system". */
  readonly defaultValue?: ColorSchemePreference;
}

/**
 * The colour scheme as a preference definition, ready for a store.
 *
 * The codec is the fixed list stored as itself, so a stored "sepia" is invalid
 * rather than a value the app has to defend against, and a stored value from an
 * older build that used JSON quotes is invalid too — the store removes it and the
 * default comes back, which is the repair policy doing its job.
 * @experimental
 */
export function colorSchemeDefinition(
  options: ColorSchemeDefinitionOptions = {},
): PreferenceDefinition<ColorSchemePreference> {
  return definePreference({
    key: options.key ?? "color-scheme",
    defaultValue: options.defaultValue ?? "system",
    codec: enumCodec(COLOR_SCHEME_VALUES),
  });
}
