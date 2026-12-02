// <bevelo-sheet> — strict custom element: the dialog family's modal surface plus
// the sheet's own detent gesture. The panel ports into the layer root; the
// host's authored children land in the body scroll region, inside the content
// slot, so a pull over them scrolls before the sheet moves.
//
// @experimental — the distribution's shape may change in any minor release.

import { sheetPrimitive } from "@bevelo/core/primitives/sheet";
import type { Child } from "@bevelo/core";
import { defineStrictElement } from "../strict/element";

function portalled(child: Child): Child {
  if (child !== null && typeof child === "object") {
    (child as { portal?: boolean }).portal = true;
  }
  return child;
}

export const UiSheetElement = defineStrictElement(sheetPrimitive, {
  tag: "bevelo-sheet",
  bindings: {
    open: "boolean",
    defaultOpen: "boolean",
    modal: "boolean",
    dismissible: "boolean",
    initialFocus: "text",
    label: "text",
    id: "text",
    description: "text",
    side: "text",
    defaultDetent: "number",
    dismissDistance: "number",
    flickVelocity: "number",
    expandOnScroll: "boolean",
    handleLabel: "text",
    closeLabel: "text",
    reducedMotion: "boolean",
  },
  events: {
    onOpenChange: "bevelo-open-change",
    onDetentChange: "bevelo-detent-change",
    onDismiss: "bevelo-dismiss",
  },
  mapReport: (callback, args) => {
    if (callback !== "onOpenChange") return args;
    return args.map((arg) =>
      arg !== null && typeof arg === "object" && "reason" in arg
        ? (arg as { reason: unknown }).reason
        : arg,
    );
  },
  compose: ({ part, slot, options }) => {
    const label = typeof options.label === "string" && options.label !== "" ? options.label : "Sheet";
    const description = typeof options.description === "string" ? options.description : "";
    const contentSlot = {
      tag: "div",
      key: "content",
      attrs: { "data-slot": "content" },
      children: [...slot] as unknown as readonly Child[],
    } as unknown as Child;
    const body = part("body", [contentSlot]);
    const root = part("root", [
      part("handle"),
      part("title", [label]),
      part("description", [description]),
      body,
      part("close", ["×"]),
    ]);
    return [portalled(part("backdrop")), portalled(root)];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-sheet": InstanceType<typeof UiSheetElement>;
  }
}
