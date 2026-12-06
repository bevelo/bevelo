// Named slot props as React portals.
//
// `children` is content: the component's description tree owns it, the renderer
// builds and patches it, and an element whose type is a function is refused by
// ./children - because the renderer cannot mount a React tree inside the DOM it
// patches, and a converter that pretended otherwise would put the component's
// JSX nowhere.
//
// A named slot prop (`action`, `footer`, `leading`, `trailing`, `icon`,
// `fallback`) is the opposite case, and that is what this module exists for:
//
//   a slot is a node the description hands over; content is a tree we patch.
//
// The core component renders the slot's element (`propSlot` in @bevelo/core) and
// records it on `instance.slots[<prop>]`. Nothing but the ref is added to the
// description, so the kit's markup, its stylesheet and every other adapter see
// the same markup. This module then renders the host's React nodes
// through `createPortal` into that element, which is what makes
// `<Card action={<Button>Open</Button>}>` a button the host can press rather
// than a hole in the page. React keeps ownership of what it portals - state,
// context and handlers survive every patch of the kit's own DOM - and the portal
// is dropped, with its nodes, the moment the prop stops carrying React content.
//
// What a slot prop still refuses: a value that mixes `{ tag }` descriptions with
// React elements. One half would have to be mounted by React and the other
// written by the renderer, into one node, with no way to order them; the throw
// names the prop and says to give the slot one channel. Text is at home in
// either: a string list converts to description children, and a string beside
// an element is portalled with it.
//
// Internal: not exported from any public subpath.

import { isValidElement } from "react";
import type { ReactNode } from "react";
import { isDescription } from "@bevelo/core";

/** The React content one slot prop contributes, and the prop it came from. */
export interface SlotContent {
  readonly name: string;
  readonly content: ReactNode;
}

/**
 * Which channel a slot prop's value belongs to.
 *
 * A React element (or a list holding one) is React content and is portalled; text,
 * numbers and descriptions are the description channel and convert exactly as
 * they always did. The refusal is the one thing this function adds: a value that
 * holds both is one the adapter cannot place.
 */
export function slotChannel(prop: string, value: unknown): "description" | "react" {
  if (Array.isArray(value)) {
    const items = value as readonly unknown[];
    const react = items.some((item) => isValidElement(item));
    if (!react) {
      return "description";
    }
    for (const item of items) {
      if (isDescription(item)) {
        throw mixed(prop, "a description child");
      }
      if (!isReactNode(item)) {
        throw mixed(prop, describe(item));
      }
    }
    return "react";
  }
  return isValidElement(value) ? "react" : "description";
}

/** Whether React itself can render the value inside a portal. */
function isReactNode(value: unknown): boolean {
  if (value === null || value === undefined) {
    return true;
  }
  const type = typeof value;
  if (type === "string" || type === "number" || type === "bigint" || type === "boolean") {
    return true;
  }
  if (isValidElement(value)) {
    return true;
  }
  if (Array.isArray(value)) {
    return (value as readonly unknown[]).every(isReactNode);
  }
  // A portal is a React node: React renders it wherever it is asked to, which is
  // still inside the slot. It is the host's own decision to make one.
  return type === "object" && typeof (value as { $$typeof?: unknown }).$$typeof === "symbol";
}

function describe(value: unknown): string {
  if (Array.isArray(value)) {
    return "an array";
  }
  if (typeof value === "function") {
    return "a function";
  }
  if (typeof value === "object") {
    return "an object";
  }
  return "a " + typeof value;
}

function mixed(prop: string, what: string): Error {
  return new Error(
    "slotChannel: the \"" + prop + "\" slot cannot hold both React content and description children (" +
      what +
      " arrived beside a React element). A React element in a slot is mounted by React inside the element the component rendered, and a description child is written by the kit's renderer; there is no order the two could be placed in. Give the slot one channel: React elements (text is allowed beside them), or description children ({ tag, attrs, on } | string | number).",
  );
}
