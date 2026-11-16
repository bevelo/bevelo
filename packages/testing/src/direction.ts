// Proof that a component's horizontal arrows follow the reading direction.
//
// The kit's contract is the platform's: in right-to-left text, ArrowLeft moves
// forward and ArrowRight moves back (vertical groups never flip). Nothing about
// that needs a provider — only `dir` on an ancestor — and nothing about it is
// visible in a left-to-right-only test.
//
// The check is a comparison, not an assertion about a specific component: press
// the same key in both directions and require the *mirrored* key to produce the
// result the original produced. That way one function checks a tablist, a radio
// group, a segmented control and a slider, and a component that ignores `dir`
// fails without needing to know which component it is.
//
// @stable — follows semver.

import { mount } from "./mount";
import type { MountableInstance, Mounted } from "./mount";

/** Reads the identity of the item a component landed on. */
export type DirectionReader<Props extends object, Instance extends MountableInstance<Props, unknown>> = (
  mounted: Mounted<Props, Instance>,
) => string;

export interface DirectionOptions<Props extends object, Instance extends MountableInstance<Props, unknown>> {
  /** The item to move between. Defaults to the roving items the kit renders. */
  readonly selector?: string;
  /** The key to press. Defaults to "ArrowRight", the forward key in LTR. */
  readonly key?: string;
  /** The key that should do the same thing in RTL. Defaults to "ArrowLeft". */
  readonly mirrored?: string;
  /** What "landed on" means. Defaults to the focused element's `data-value`, then
   * its text; a slider passes one that reads `aria-valuenow`. */
  readonly read?: DirectionReader<Props, Instance>;
}

export interface DirectionReport {
  readonly forward: { readonly ltr: string; readonly rtl: string };
  readonly mirrored: { readonly ltr: string; readonly rtl: string };
}

/**
 * The items a horizontal group moves between, by role.
 *
 * Roles, not `[data-value]`: several components put `data-value` on their panels
 * and on their root as well (a tabpanel names the tab it belongs to), and the
 * panels are focusable, so a data-attribute selector would walk into them. A
 * header host whose group renders buttons rather than items passes its own
 * selector.
 */
const DEFAULT_SELECTOR = [
  '[role="tab"]',
  '[role="radio"]',
  '[role="option"]',
  '[role="menuitem"]',
  '[role="menuitemcheckbox"]',
  '[role="menuitemradio"]',
  '[role="treeitem"]',
  '[role="slider"]',
  '[role="switch"]',
  '[role="checkbox"]',
  // A toggle group's items are plain buttons with aria-pressed and no explicit role.
  '[aria-pressed]',
].join(", ");

function defaultRead(mounted: Mounted<object, MountableInstance<object, unknown>>): string {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || !mounted.root.contains(active)) {
    return "";
  }
  return active.getAttribute("data-value") ?? (active.textContent ?? "").trim();
}

type AnyInstance = MountableInstance<object, unknown>;
type AnyMounted = Mounted<object, AnyInstance>;

interface Landing {
  readonly before: string;
  readonly after: string;
}

/**
 * Focuses the first item, walks to the middle using the component's own "forward"
 * key, then presses `key` and reports where it started and what it landed on.
 *
 * Two details matter. The walk uses the public keyboard contract rather than
 * `focus()` on an item, because a group keeps its own idea of where the movement
 * starts from (a radio group moves from its checked item, not from whatever has
 * DOM focus). And starting in the middle matters: a clamped group at its first
 * item cannot move backwards, so one end would make a correct RTL component look
 * like it ignored the direction.
 */
function pressIn(
  factory: (props?: object) => AnyInstance,
  props: object,
  dir: "ltr" | "rtl",
  key: string,
  forward: string,
  mirrored: string,
  options: { readonly selector: string; readonly read: DirectionReader<object, AnyInstance> },
): Landing {
  const html = document.documentElement;
  const previous = html.getAttribute("dir");
  html.setAttribute("dir", dir);
  const mounted = mount(factory, props as never);
  try {
    // The root can be the item itself (a slider's thumb IS the component), but a
    // container that carries `data-value` for its own state must not be mistaken
    // for one of its items: keep only matches that do not contain another match.
    const all = [
      ...(mounted.root.matches(options.selector) ? [mounted.root] : []),
      ...mounted.root.querySelectorAll<HTMLElement>(options.selector),
    ];
    const items = all.filter(
      (candidate) => !all.some((other) => other !== candidate && candidate.contains(other)),
    );
    if (items.length === 0) {
      throw new Error(`checkDirection: no item matches "${options.selector}"`);
    }
    const fire = (pressed: string): void => {
      const target =
        document.activeElement instanceof Element ? document.activeElement : mounted.root;
      target.dispatchEvent(
        new KeyboardEvent("keydown", { key: pressed, bubbles: true, cancelable: true, composed: true }),
      );
    };
    items[0]!.focus();
    // "Forward" is a different physical key in each direction, so the walk uses
    // the one this direction calls forward and the comparison then presses the
    // same physical key in both.
    const forwardKey = dir === "ltr" ? forward : mirrored;
    for (let step = 0; step < Math.floor((items.length - 1) / 2); step += 1) {
      fire(forwardKey);
    }
    const before = options.read(mounted);
    fire(key);
    return { before, after: options.read(mounted) };
  } finally {
    mounted.dispose();
    if (previous === null) {
      html.removeAttribute("dir");
    } else {
      html.setAttribute("dir", previous);
    }
  }
}

/**
 * Mounts a component left to right and right to left and presses the two
 * horizontal arrows, checking the direction contract:
 *
 * - the mirrored key in RTL lands where the forward key lands in LTR, and
 * - the forward key in RTL does **not** land there (it moves the other way, or
 *   stays put at the end of a clamped group).
 *
 * Throws one error with every problem when the component ignores `dir`, when the
 * arrows do nothing at all (there is nothing to check), and when the two
 * directions agree.
 */
export function checkDirection<
  Props extends object,
  Instance extends MountableInstance<Props, unknown>,
>(
  factory: (props?: Props) => Instance,
  props: NoInfer<Props> = {} as Props,
  options: DirectionOptions<Props, Instance> = {},
): DirectionReport {
  const selector = options.selector ?? DEFAULT_SELECTOR;
  const key = options.key ?? "ArrowRight";
  const mirrored = options.mirrored ?? "ArrowLeft";
  const read = (options.read ?? defaultRead) as DirectionReader<object, AnyInstance>;
  const run = (direction: "ltr" | "rtl", pressed: string): Landing =>
    pressIn(
      factory as unknown as (props?: object) => AnyInstance,
      props,
      direction,
      pressed,
      key,
      mirrored,
      { selector, read },
    );

  const forward = { ltr: run("ltr", key), rtl: run("rtl", key) };
  const crossed = { ltr: run("ltr", mirrored), rtl: run("rtl", mirrored) };

  const problems: string[] = [];
  if (forward.ltr.before === forward.ltr.after) {
    problems.push(`"${key}" moved nothing in LTR, so there is nothing to compare`);
  }
  if (forward.rtl.after === forward.ltr.after) {
    problems.push(
      `"${key}" lands on "${forward.rtl.after}" in both directions: the component ignores dir=rtl`,
    );
  }
  if (crossed.rtl.after !== forward.ltr.after) {
    problems.push(
      `"${mirrored}" in RTL lands on "${crossed.rtl.after}", but "${key}" in LTR lands on "${forward.ltr.after}"`,
    );
  }
  if (crossed.ltr.after !== forward.rtl.after) {
    problems.push(
      `"${mirrored}" in LTR lands on "${crossed.ltr.after}", but "${key}" in RTL lands on "${forward.rtl.after}"`,
    );
  }
  if (problems.length > 0) {
    throw new Error(`checkDirection found ${problems.length} problem(s):\n  - ${problems.join("\n  - ")}`);
  }
  return {
    forward: { ltr: forward.ltr.after, rtl: forward.rtl.after },
    mirrored: { ltr: crossed.ltr.after, rtl: crossed.rtl.after },
  };
}
