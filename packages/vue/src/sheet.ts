// The Vue adapter for `Sheet` and `SheetDrawer` on the headless path:
// `sheetPrimitive` owns the open state, detents, drag gestures, layer, and
// dismissal; Vue renders the backdrop, panel, grabber, scroll body, title,
// description, and close button.
//
// @experimental: the core foundation behind it is new; the shape may change in
// any minor release.

import { defineComponent, h, Fragment, onBeforeUnmount } from "vue";
import { sheetPrimitive } from "@bevelo/core/primitives/sheet";
import type { PrimitiveSheetApi } from "@bevelo/core/primitives/sheet";
import type { Child } from "@bevelo/core";
import { descriptionNodes, isDescriptionList } from "./describe";
import { usePrimitive, renderPart } from "./headless";

const SHEET_STRIP = ["onOpenChange", "onDismiss", "onDetentChange", "ref", "style"] as const;

function stripOwnedAttrs(attrs: Record<string, unknown>, owned: readonly string[]): Record<string, unknown> {
  const host: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(attrs)) {
    if (owned.includes(key)) continue;
    host[key] = value;
  }
  return host;
}

function mergeStyles(primitiveStyle: unknown, hostStyle: unknown): unknown {
  const base = typeof primitiveStyle === "string" && primitiveStyle !== "" ? primitiveStyle : undefined;
  if (hostStyle === undefined) return base;
  if (base === undefined) return hostStyle;
  if (typeof hostStyle === "string") return `${base}; ${hostStyle}`;
  return [base, hostStyle];
}

export const Sheet = defineComponent({
  name: "Sheet",
  inheritAttrs: false,
  props: {
    open: { type: Boolean, required: false, default: undefined },
    defaultOpen: { type: Boolean, required: false, default: undefined },
    modal: { type: Boolean, required: false, default: true },
    dismissible: { type: Boolean, required: false, default: undefined },
    initialFocus: { type: String, required: false, default: "first" },
    label: { type: String, required: false, default: "Sheet" },
    id: { type: String, required: false },
    description: { type: String, required: false, default: "" },
    children: { type: Array, required: false },
    side: { type: String, required: false, default: "bottom" },
    detents: { type: Array, required: false },
    defaultDetent: { type: Number, required: false, default: 0 },
    dismissDistance: { type: Number, required: false },
    flickVelocity: { type: Number, required: false },
    expandOnScroll: { type: Boolean, required: false, default: true },
    handleLabel: { type: String, required: false, default: "Drag to close" },
    closeLabel: { type: String, required: false, default: "Close" },
    reducedMotion: { type: Boolean, required: false, default: undefined },
    controller: { type: Object, required: false },
  },
  setup(props, { attrs, slots, expose }) {
    const handle = usePrimitive(sheetPrimitive, () => {
      const options: Record<string, unknown> = {
        modal: props.modal ?? true,
        dismissible: props.dismissible ?? true,
        initialFocus: props.initialFocus ?? "first",
        label: props.label ?? "Sheet",
        description: props.description ?? "",
        side: props.side ?? "bottom",
        defaultDetent: props.defaultDetent ?? 0,
        expandOnScroll: props.expandOnScroll ?? true,
        handleLabel: props.handleLabel ?? "Drag to close",
        closeLabel: props.closeLabel ?? "Close",
      };
      if (props.open !== undefined) options["open"] = props.open;
      if (props.defaultOpen !== undefined) options["defaultOpen"] = props.defaultOpen;
      if (props.id !== undefined) options["id"] = props.id;
      if (props.detents !== undefined) options["detents"] = props.detents;
      if (props.dismissDistance !== undefined) options["dismissDistance"] = props.dismissDistance;
      if (props.flickVelocity !== undefined) options["flickVelocity"] = props.flickVelocity;
      if (props.reducedMotion !== undefined) options["reducedMotion"] = props.reducedMotion;
      if (attrs["onOpenChange"] !== undefined) options["onOpenChange"] = attrs["onOpenChange"];
      if (attrs["onDismiss"] !== undefined) options["onDismiss"] = attrs["onDismiss"];
      if (attrs["onDetentChange"] !== undefined) options["onDetentChange"] = attrs["onDetentChange"];
      return options;
    });

    const api = handle.api as unknown as PrimitiveSheetApi;
    const controller = props.controller as { api?: PrimitiveSheetApi } | undefined;
    if (controller !== undefined) {
      controller.api = api;
    }
    onBeforeUnmount(() => {
      if (controller !== undefined) {
        delete controller.api;
      }
    });
    expose({ api });

    return () => {
      void handle.revision.value;
      const given = props.children as readonly Child[] | undefined;
      const descriptionList = isDescriptionList(given) ? given : undefined;
      const slotContent = slots.default?.();
      const hostContent =
        descriptionList === undefined && slotContent !== undefined && slotContent.length > 0
          ? slotContent
          : undefined;

      const content = renderPart(
        handle as never,
        "content",
        { key: "content" },
        descriptionList === undefined ? (hostContent as never) : null,
      );
      const bodyChildren: unknown[] = [content];
      if (descriptionList !== undefined) {
        bodyChildren.push(h(Fragment, { key: "descriptions" }, descriptionNodes(descriptionList) as never));
      }
      const bodyPart = renderPart(handle as never, "body", { key: "body" }, bodyChildren as never);
      const panelContent = renderPart(handle as never, "panel-content", { key: "panel-content" });
      const title = renderPart(handle as never, "title", { key: "title" }, props.label ?? "Sheet");
      const descriptionPart = renderPart(
        handle as never,
        "description",
        { key: "description" },
        props.description ?? "",
      );
      const grabber = renderPart(handle as never, "handle", { key: "handle" });
      const close = renderPart(handle as never, "close", { key: "close" }, "\u00d7");

      const rootPart = handle.part("root");
      const host: Record<string, unknown> = stripOwnedAttrs(attrs, SHEET_STRIP);
      if (attrs["ref"] !== undefined) host["ref"] = attrs["ref"];
      const style = mergeStyles(rootPart?.attrs["style"], attrs["style"]);
      if (style !== undefined) host["style"] = style;

      const panel = renderPart(
        handle as never,
        "root",
        host,
        [h(Fragment, null, [grabber, bodyPart, panelContent, title, descriptionPart, close] as never)],
        { portal: true },
      );
      const backdropPart = renderPart(handle as never, "backdrop", { key: "backdrop" }, undefined, { portal: true });
      return h(Fragment, null, [backdropPart, panel] as never);
    };
  },
});

export const SheetDrawer = defineComponent({
  name: "SheetDrawer",
  inheritAttrs: false,
  props: {
    open: { type: Boolean, required: false, default: undefined },
    defaultOpen: { type: Boolean, required: false, default: undefined },
    modal: { type: Boolean, required: false, default: true },
    dismissible: { type: Boolean, required: false, default: undefined },
    initialFocus: { type: String, required: false, default: "first" },
    label: { type: String, required: false, default: "Sheet" },
    id: { type: String, required: false },
    description: { type: String, required: false, default: "" },
    children: { type: Array, required: false },
    side: { type: String, required: false, default: "right" },
    detent: { type: [Number, String], required: false },
    defaultDetent: { type: Number, required: false, default: 0 },
    dismissDistance: { type: Number, required: false },
    flickVelocity: { type: Number, required: false },
    expandOnScroll: { type: Boolean, required: false, default: true },
    handleLabel: { type: String, required: false, default: "Drag to close" },
    closeLabel: { type: String, required: false, default: "Close" },
    reducedMotion: { type: Boolean, required: false, default: undefined },
    controller: { type: Object, required: false },
  },
  setup(props, { attrs, slots }) {
    return () => {
      const forwarded: Record<string, unknown> = {
        ...attrs,
        ...props,
        side: props.side ?? "right",
        detents: [props.detent ?? "content"],
      };
      delete forwarded["detent"];
      return h(Sheet, forwarded as never, slots);
    };
  },
});

/** Props for `Sheet`. */
export type SheetProps = InstanceType<typeof Sheet>["$props"];

/** Props for `SheetDrawer`. */
export type SheetDrawerProps = InstanceType<typeof SheetDrawer>["$props"];
