// Description children as Solid markup.
//
// A few components take their content as the kit's `Child[]` — the description
// tree the view-based renderer owns ({ tag, attrs, on, children } | string |
// number | null | false). A headless wrapper owns its DOM, so it has to render
// that tree itself; this module is the small converter it uses.
//
// It is deliberately not a second renderer: the tag, the attributes, the native
// listeners and the text are the whole contract (`@ui-kit/core`'s Description),
// and nothing here interprets a component or a style object. A description
// listener becomes Solid's native `on:<type>` prop, the same path the headless
// adapter uses for a part's listeners, so the raw Event arrives and a
// non-bubbling event still fires.
//
// Batch-local: `field` and `toggle` use it for the description channel they keep
// after their migration. A shared helper in the adapter would be the right home
// once more than one batch needs it.
//
// @experimental — follows the primitives that use it.

import { Dynamic } from "solid-js/web";
import type { JSX } from "solid-js";
import { isDescription, isDescriptionChild, isDescriptionList } from "@ui-kit/core";
import type { Child, Description } from "@ui-kit/core";

export { isDescriptionChild, isDescriptionList };

/** Whether a value is description-shaped rather than Solid nodes. */
export function isDescriptionShaped(value: unknown): boolean {
  if (typeof value === "bigint" || typeof value === "boolean") {
    return true;
  }
  if (Array.isArray(value)) {
    return value.every(isDescriptionShaped);
  }
  return isDescriptionChild(value);
}

/** The description channel as a list, when `children` is one. */
export function descriptionChannel(children: unknown): readonly Child[] | undefined {
  if (children === undefined || children === null || children === false) {
    return undefined;
  }
  if (!isDescriptionShaped(children)) {
    return undefined;
  }
  return Array.isArray(children) ? (children as readonly Child[]) : [children as Child];
}

/**
 * Whether a whole children value is the description channel.
 *
 * An array is the description channel when every entry is a description; a
 * single value when it is one. Solid content — a DOM node, an array of them —
 * answers false, and that is what tells a composed field from the convenience
 * form.
 */
export function isDescriptionContent(value: unknown): boolean {
  if (Array.isArray(value)) {
    return value.every(isDescriptionChild);
  }
  return isDescriptionChild(value);
}

/** One description node as Solid markup. */
export function childNode(child: Child): JSX.Element {
  if (child === null || child === undefined || child === false) {
    return null;
  }
  if (typeof child === "string" || typeof child === "number") {
    return child;
  }
  if (!isDescription(child)) {
    return child as unknown as JSX.Element;
  }
  const description = child as Description;
  const props: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(description.attrs ?? {})) {
    if (value === undefined || value === null || value === false) {
      continue;
    }
    props[name] = value;
  }
  for (const [type, handler] of Object.entries(description.on ?? {})) {
    props["on:" + type] = handler;
  }
  return (
    <Dynamic component={description.tag} {...props}>
      {description.children === undefined
        ? undefined
        : description.children.map((entry) => childNode(entry))}
    </Dynamic>
  );
}

/** A children value from the description channel as Solid markup. */
export function renderDescriptionChildren(value: unknown): JSX.Element {
  if (Array.isArray(value)) {
    return value.map((child) => childNode(child as Child)) as unknown as JSX.Element;
  }
  return childNode(value as Child);
}

/** A description list as Solid markup. */
export function descriptionNodes(children: readonly Child[] | undefined): JSX.Element {
  return (children ?? []).map((child) => childNode(child)) as unknown as JSX.Element;
}

export const childNodes = descriptionNodes;
