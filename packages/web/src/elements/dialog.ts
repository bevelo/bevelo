// <ui-dialog> — strict custom element: the panel and backdrop auto-portal
// per instance via `slot.portal` + `portalContainerOf(host)`, while Core's
// dialog binding owns the modal layer, focus trap, inert page, and scroll lock.
//
// @experimental — the distribution's shape may change in any minor release.

import { dialogPrimitive } from "@ui-kit/core/primitives/dialog";
import type { Child } from "@ui-kit/core";
import { defineStrictElement } from "../strict/element";

export const UiDialogElement = defineStrictElement(dialogPrimitive, {
  tag: "ui-dialog",
  events: {
    onOpenChange: "ui-open-change",
  },
  mapReport: (_callback, args) => {
    // The primitive reports (open, details); the element contract carries
    // (open, reason) — the string the legacy component passed.
    return args.map((arg) =>
      arg !== null && typeof arg === "object" && "reason" in arg
        ? (arg as { reason: unknown }).reason
        : arg,
    );
  },
  compose: ({ part, slot, options }) => {
    const label = typeof options.label === "string" && options.label !== "" ? options.label : "Dialog";
    const description = typeof options.description === "string" ? options.description : "";
    const body: Child[] = [
      part("content", [...slot]),
      part("panel"),
      part("title", [label]),
      part("description", [description]),
    ];
    const root = part("root", body);
    const backdrop = part("backdrop");
    return [backdrop, root];
  },
});
