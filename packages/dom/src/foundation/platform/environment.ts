// Which platform the page is running on, as a value instead of a global read.
//
// Two consumers have to agree on it: the glyph a hint prints ("⌘K" against
// "Ctrl+K") and the order those caps are drawn in. `@bevelo/shortcuts` answers the
// first from `navigator` at call time, which is right for a hint rendered in a
// browser and unusable for a server render, a test, or a host previewing another
// platform. So the read is split: this module classifies what a navigator reports,
// and the adapter in `dom.ts` fills the probe from a window. A pure decision, a
// dumb read.
//
// The probe carries the three fields browsers actually disagree on:
// `userAgentData.platform` (where Chromium is moving the answer), the deprecated
// `navigator.platform` (frozen at "Win32" on Windows whatever the hardware, and
// "MacIntel" on an iPad in desktop mode) and `maxTouchPoints` (5 on that iPad, 0
// on a Mac). The shortcuts package reads the UA string alone, which is why its
// answer treats an iPad with no keyboard the same as a desktop Mac; this probe
// keeps the fields apart so a caller that cares can ask about touch separately.
//
// @experimental — the shape may change in any minor release; it becomes semver-stable
// when a component ships on it.

/** The two answers a keyboard hint needs: Apple's glyphs, or words. */
export type KeyboardPlatform = "mac" | "other";

/**
 * What a navigator reports, as plain fields.
 *
 * Every field is optional because every field is missing somewhere: a server has
 * no navigator at all, Safari has no `userAgentData`, and a privacy browser
 * reports an empty `platform` rather than lie about it.
 * @experimental
 */
export interface PlatformProbe {
  readonly userAgent?: string;
  readonly platform?: string;
  readonly userAgentDataPlatform?: string;
  /** `navigator.maxTouchPoints`: 5 on an iPad, 0 on a Mac, 10 on a touchscreen laptop. */
  readonly maxTouchPoints?: number;
}

/** A hint is Apple-shaped if any of the three places it can appear says so. Used
 * case-insensitively because UA strings are not consistent about it. */
const APPLE_HINT = /mac|iphone|ipad|ipod/i;

/** A device reports touch through the point count or through a mobile UA; a
 * touchscreen laptop is honestly both. */
const TOUCH_HINT = /mobi|android|iphone|ipad|ipod|tablet/i;

/**
 * The first hint that is actually a string.
 *
 * Taking one field at a time, in the order browsers moved, is deliberate: joining
 * all three and testing the result lets a UA string that mentions a Mac win over a
 * `platform` that says Windows, and the more specific field should answer first.
 * An empty or blank field is skipped rather than counted as an answer, because
 * "`userAgentData.platform` is `""`" is what a privacy browser sends.
 */
function firstHint(probe: PlatformProbe): string {
  for (const hint of [probe.userAgentDataPlatform, probe.platform, probe.userAgent]) {
    if (typeof hint === "string" && hint.trim() !== "") {
      return hint;
    }
  }
  return "";
}

/**
 * Whether a Mac, iPhone or iPad is running the page, which decides between ⌘ and
 * Ctrl in a hint and between the two cap orders.
 *
 * "other" is the answer for a server, a worker and every failed probe: a hint that
 * prints Ctrl on a Mac is wrong but readable, while a glyph the platform does not
 * have is not.
 * @experimental
 */
export function platformOf(probe: PlatformProbe): KeyboardPlatform {
  return APPLE_HINT.test(firstHint(probe)) ? "mac" : "other";
}

/**
 * Whether the device has a touchscreen, which is not the same question as whether
 * it is being used by touch: a touchscreen laptop answers true here and "mouse" to
 * the media layer. Both answers are needed — this one decides whether to offer
 * touch affordances at all, and the media snapshot decides which affordance is the
 * primary one.
 *
 * `maxTouchPoints` is preferred over the UA: it is what the browser knows about
 * the hardware rather than what it decided to say about itself, and an iPad in
 * desktop mode reports a Mac UA with 5 points.
 * @experimental
 */
export function isTouchDevice(probe: PlatformProbe): boolean {
  const points = probe.maxTouchPoints;
  if (typeof points === "number" && Number.isFinite(points) && points > 0) {
    return true;
  }
  return TOUCH_HINT.test(probe.userAgent ?? "");
}
