// Renders the description channel (`Child[]`) as Vue vnodes: the same data the
// React adapter renders, one mechanical mapping. Strings are text, objects are
// elements with attributes and listeners; icons from `@bevelo/icons` arrive in
// this shape.
//
// @experimental — the headless Vue path is new; the shape may change in any
// minor release.

import { h } from "vue";
import type { VNodeChild } from "vue";
import type { Child, Description } from "@bevelo/core";

/** One description as a Vue vnode. */
export function descriptionNode(description: Child, key?: number | string): VNodeChild {
  if (description === null || description === undefined || description === false) {
    return null;
  }
  if (typeof description === "string" || typeof description === "number") {
    return String(description);
  }
  const props: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(description.attrs ?? {})) {
    if (value === undefined || value === false || value === null) continue;
    props[name] = value;
  }
  for (const [event, listener] of Object.entries(description.on ?? {})) {
    props["on" + event.charAt(0).toUpperCase() + event.slice(1)] = listener;
  }
  if (description.key !== undefined || key !== undefined) {
    props["key"] = description.key ?? key;
  }
  const children = (description.children ?? []).map((child, index) => descriptionNode(child, index));
  return h(description.tag, props, children.length === 0 ? undefined : children);
}

/** Whether a value is the description channel rather than slot markup. */
export function isDescriptionList(value: unknown): value is readonly Child[] {
  return (
    Array.isArray(value) &&
    value.every(
      (child) =>
        child === null ||
        child === undefined ||
        child === false ||
        typeof child === "string" ||
        typeof child === "number" ||
        (typeof child === "object" && "tag" in (child as Record<string, unknown>)),
    )
  );
}

/** A description or description list as vnode children. */
export function descriptionNodes(description: Child | readonly Child[]): VNodeChild[] {
  const list = Array.isArray(description) ? description : [description];
  return list.map((child, index) => descriptionNode(child, index));
}

export type { Description };
