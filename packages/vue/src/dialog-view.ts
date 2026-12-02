// The markup `Dialog` and `AlertDialog` share: the content slot or the
// description list, the title, the description, the alert's actions, and the
// portalled backdrop and root.
//
// Internal: not exported from any public subpath.

import type { Slots, VNodeChild } from "vue";
import type { Child, PrimitiveOptions } from "@bevelo/core";
import { renderPart } from "./headless";
import type { HeadlessHandle } from "./headless";
import { descriptionNodes, isDescriptionList } from "./describe";

export interface DialogSurfaceProps {
  readonly label?: string | undefined;
  readonly description?: string | undefined;
  readonly confirmLabel?: string | undefined;
  readonly cancelLabel?: string | undefined;
  readonly children?: unknown;
}

/** Renders one dialog-family instance. `alert` adds the confirm/cancel actions. */
export function renderDialogSurface<Options extends PrimitiveOptions, State, Api>(
  handle: HeadlessHandle<Options, State, Api>,
  props: DialogSurfaceProps,
  attrs: Record<string, unknown>,
  slots: Slots,
  alert: boolean,
  slotProps?: object,
): VNodeChild[] {
  const given = props.children as readonly Child[] | undefined;
  const descriptionList = isDescriptionList(given) ? given : undefined;
  const slotContent = slots["default"]?.(slotProps);
  const hostContent =
    descriptionList === undefined && slotContent !== undefined && slotContent.length > 0
      ? slotContent
      : undefined;
  const descriptionContent =
    descriptionList !== undefined && descriptionList.length > 0 ? descriptionNodes(descriptionList) : null;

  const label = props.label ?? (alert ? "Alert" : "Dialog");
  const body: VNodeChild[] = [
    renderPart(handle, "content", { key: "content" }, hostContent),
    renderPart(handle, "panel", { key: "panel" }),
    renderPart(handle, "title", { key: "title" }, slots["title"]?.() ?? label),
    renderPart(handle, "description", { key: "description" }, slots["description"]?.() ?? props.description),
    descriptionContent,
  ];
  if (alert) {
    const cancel = renderPart(handle, "cancel", { key: "cancel" }, props.cancelLabel ?? "Cancel");
    const confirm = renderPart(handle, "confirm", { key: "confirm" }, props.confirmLabel ?? "Confirm");
    body.push(renderPart(handle, "actions", { key: "actions" }, [cancel, confirm]));
  }
  const backdrop = renderPart(handle, "backdrop", { key: "backdrop" }, undefined, { portal: true });
  const root = renderPart(handle, "root", { ...attrs }, body, { portal: true });
  return [backdrop, root];
}
