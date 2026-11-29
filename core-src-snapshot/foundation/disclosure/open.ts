// The open/close model behind a collapsible, an accordion, a dialog and a menu:
// one boolean for a single disclosure, one set of keys for a group, and the rule
// that a controlled caller's value wins over the component's own.
//
// The rule sounds obvious and is the thing four components had each written
// separately: the prop is the truth when it is present, the component's copy is
// the fallback when it is not, and a request that arrives while controlled is a
// report to the host rather than a second state. Writing it once means a host
// that switches a disclosure from uncontrolled to controlled mid-life gets the
// same answer from all of them, and a component never stores a value it will not
// render.
//
// The set is normalised on every read because "single" is a fact about the type,
// not a convention a host is trusted to keep: a controlled caller that hands over
// two open items in single mode gets the first one, and a duplicate key does not
// make an item count twice. That normalisation is the same one the accordion
// already published as `normalizeOpen`, which is why it keeps its name there
// while this module names it for what it takes.
//
// A disabled trigger is the component's policy, not this module's maths: the
// component knows whether it may transition. What this module decides is what
// the next set is once a transition is allowed.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

/** The two states every disclosure renders, as the value a stylesheet reads. */
export type DisclosureState = "open" | "closed";

/** How many items of a group may be open at once. */
export type DisclosureType = "single" | "multiple";

/** The state a resolved boolean means, for the `data-state` a panel and a trigger
 * carry. */
export function openState(open: boolean): DisclosureState {
  return open ? "open" : "closed";
}

/**
 * What a disclosure is, given the caller's value and the component's own.
 *
 * A present value (including an explicit `false`) controls; an absent one
 * leaves the component's copy in charge. That is the same precedence a native
 * input's `checked` has, and it is what lets a host switch control without the
 * component reporting a value it never agreed to.
 */
export function resolveOpen(
  controlled: boolean | undefined,
  uncontrolled: boolean,
): boolean {
  return controlled === undefined ? uncontrolled : controlled;
}

/**
 * A group's open set, normalised: duplicates dropped, and for `single` only the
 * first item kept.
 *
 * The first, not the last: a host that hands over two keys in single mode is
 * already out of contract, and keeping the earliest is the choice that keeps a
 * rendered list stable across reads. A value that is not a string is dropped
 * rather than stringified — a component keyed by `2` is not the same item as one
 * keyed by `"2"`, and a set that silently merged them would open the wrong panel.
 */
export function normalizeOpenSet(
  values: readonly string[],
  type: DisclosureType,
): readonly string[] {
  if (!Array.isArray(values)) {
    return [];
  }
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const value of values) {
    if (typeof value !== "string" || seen.has(value)) {
      continue;
    }
    seen.add(value);
    unique.push(value);
    if (type === "single") {
      // A single-open group has exactly one item to look at; scanning the rest
      // would only find more keys to drop.
      break;
    }
  }
  return unique;
}

/** What a group's open set is, given the caller's and the component's own. */
export function resolveOpenSet(
  controlled: readonly string[] | undefined,
  uncontrolled: readonly string[],
  type: DisclosureType,
): readonly string[] {
  return normalizeOpenSet(controlled ?? uncontrolled, type);
}

/** The other value of a single disclosure. */
export function toggleOpen(open: boolean): boolean {
  return !open;
}

/** What a toggle is allowed to do to a group. */
export interface TogglePolicy {
  /** `single` keeps one item open; `multiple` keeps a set.
   * @defaultValue "single" */
  readonly type?: DisclosureType;
  /**
   * In single mode, whether the open item may be closed again. A disclosure that
   * can always be closed lets a keyboard user collapse the only panel and lose
   * the state they came for, which is why the reference's accordion exposes it.
   * @defaultValue true
   */
  readonly collapsible?: boolean;
}

/**
 * The set after activating one item.
 *
 * A closed item opens; an open item closes unless `single` + `collapsible: false`
 * forbids it. Identity is preserved when nothing changes, so a component can skip
 * a render by comparing the result to the set it had.
 *
 * The input is normalised first: a toggle is a read of the current set, and a
 * caller that hands over an unnormalised one must get the normalised answer
 * rather than an empty item opening twice.
 */
export function toggleOpenSet(
  open: readonly string[],
  value: string,
  policy?: TogglePolicy,
): readonly string[] {
  if (typeof value !== "string") {
    // A key that is not a string is not one this model can add to the set; a
    // caller passing it through untyped JavaScript gets its set back unchanged.
    return open;
  }
  const type = policy?.type ?? "single";
  const collapsible = policy?.collapsible ?? true;
  const current = normalizeOpenSet(open, type);
  if (current.includes(value)) {
    if (type === "single" && !collapsible) {
      return open;
    }
    return current.filter((entry) => entry !== value);
  }
  if (type === "single") {
    return [value];
  }
  return [...current, value];
}