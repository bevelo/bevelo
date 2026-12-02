// Description types: the content shape primitives produce and renderers consume.
//
// A description is data: a tag, attributes, listeners, children and identity.
// These types deliberately have no renderer in them, because headless primitives
// expose the same attribute contract without owning a DOM tree. The markup
// serialiser in ./markup and the framework adapters consume this shape; this
// module never depends on them.
//
// @stable

export type AttrValue = string | number | boolean | null | undefined;

export interface Description {
  /** Tag name. Changing it across patches replaces the element. */
  tag: string;
  /** Written as attributes. `false`, `null` and `undefined` remove. */
  attrs?: Record<string, AttrValue>;
  /** Listeners, replaced per type when the function identity changes. */
  on?: Record<string, (event: Event) => void>;
  /** Text and element children. Strings are text, never HTML. */
  children?: readonly Child[];
  /** Stable identity among siblings. */
  key?: string | number;
  /** Called with the element after it is created, and with null when removed. */
  ref?: ((element: Element | null) => void) | undefined;
  /**
   * Renders under the layer root instead of under the natural parent.
   *
   * Render an overlay this way when an ancestor clips it or a stacking context
   * traps it. The element leaves the component's subtree, so a host finds it
   * through the element handed to `mount` (or a `ref`), not through the
   * component root. A portalled root is placed by `create`; changing this flag
   * on a mounted root does not reparent it, because moving a host-owned element
   * is the host's decision, not a patch.
   */
  portal?: boolean;
}

export type Child = Description | string | number | null | undefined | false;

/** Whether a value is a `Description` node (`{ tag, ... }`). */
export function isDescription(value: unknown): value is Description {
  return (
    typeof value === "object" &&
    value !== null &&
    "tag" in value &&
    typeof (value as { tag?: unknown }).tag === "string"
  );
}

/** Whether a value is valid inside the description channel (a `Description` or text/empty node). */
export function isDescriptionChild(value: unknown): value is Child {
  if (
    typeof value === "string" ||
    typeof value === "number" ||
    value === null ||
    value === undefined ||
    value === false
  ) {
    return true;
  }
  return isDescription(value);
}

/** Whether `value` is a list of description children. */
export function isDescriptionList(value: unknown): value is readonly Child[] {
  return Array.isArray(value) && value.every(isDescriptionChild);
}
