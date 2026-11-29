// Rendering the description channel as Solid nodes.
//
// The headless primitives publish attributes and state, never children: a
// wrapper that accepts the legacy `Child[]` children has to render it. React's
// adapter already has this (`../../react/src/describe.tsx` `descriptionNodes`);
// this is the Solid counterpart, using `Dynamic` so a description's tag is data
// rather than a component.
//
// The mapping is the adapter's: attributes are DOM names already (Solid takes
// `class`, `for`, `data-*` as they are), a listener becomes an `on:<type>` prop
// (Solid routes that to addEventListener, so the handler sees the native event),
// and children recurse. `key` is dropped: Solid has no keyed child list here, and
// a description's key is the kit renderer's identity, not Solid's.
//
// @experimental — internal to the wrapper batch; it follows the primitives it
// renders for.

import { createComponent } from "solid-js";
import { Dynamic } from "solid-js/web";
import type { Child } from "@ui-kit/core";

/** Whether one value is the description channel rather than Solid content. */
export function isDescriptionChild(value: unknown): boolean {
  if (
    typeof value === "string" ||
    typeof value === "number" ||
    value === null ||
    value === undefined ||
    value === false
  ) {
    return true;
  }
  return typeof value === "object" && "tag" in (value as Record<string, unknown>);
}

/** Whether `children` is a description list. Description objects have a `tag`. */
export function isDescriptionList(value: unknown): value is readonly Child[] {
  return Array.isArray(value) && value.every(isDescriptionChild);
}

/** One description as a Solid node. */
export function childNode(child: Child): unknown {
  if (child === null || child === undefined || child === false) {
    return undefined;
  }
  if (typeof child === "string" || typeof child === "number") {
    return child;
  }
  const props: Record<string, unknown> = { ...(child.attrs ?? {}) };
  for (const [type, handler] of Object.entries(child.on ?? {})) {
    props["on:" + type] = handler;
  }
  if (child.children !== undefined) {
    props["children"] = child.children.map((nested) => childNode(nested));
  }
  return createComponent(Dynamic as never, { component: child.tag, ...props } as never);
}

/** A description list as Solid nodes. */
export function childNodes(children: readonly Child[] | undefined): unknown {
  return (children ?? []).map((child) => childNode(child));
}
