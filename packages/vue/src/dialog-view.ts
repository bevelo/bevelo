/**
 * @experimental — internal shared markup helper for Vue Dialog and AlertDialog.
 */
import { defineComponent } from "vue";
import { alertDialogPrimitive, dialogPrimitive } from "@bevelo/core/primitives/dialog";
import type { Child } from "@bevelo/core";
import type { VNodeChild } from "vue";
import { usePrimitive, renderPart } from "./headless";
import { descriptionNodes, isDescriptionList } from "./describe";

export const DialogSurface = defineComponent({
  name: "DialogSurface",
  inheritAttrs: false,
  props: {
    alert: { type: Boolean, default: false },
    open: { type: Boolean, required: false, default: undefined },
    defaultOpen: { type: Boolean, required: false, default: undefined },
    modal: { type: Boolean, default: true },
    dismissible: { type: Boolean, required: false, default: undefined },
    initialFocus: { type: String, default: "first" },
    label: { type: String, required: false },
    id: { type: String, default: "" },
    description: { type: String, default: "" },
    confirmLabel: { type: String, required: false },
    cancelLabel: { type: String, required: false },
    children: { type: Array, required: false },
  },
  setup(props, { attrs, slots }) {
    const primitive = props.alert ? alertDialogPrimitive : dialogPrimitive;
    const dismissibleDefault = props.alert ? false : true;
    const handle = usePrimitive(primitive, () => ({
      open: props.open,
      defaultOpen: props.defaultOpen,
      modal: props.modal,
      dismissible: props.dismissible ?? dismissibleDefault,
      initialFocus: props.initialFocus,
      label: props.label ?? (props.alert ? "Alert" : "Dialog"),
      id: props.id,
      description: props.description,
      confirmLabel: props.confirmLabel,
      cancelLabel: props.cancelLabel,
      onOpenChange: attrs["onOpenChange"],
      onDismissAttempt: attrs["onDismissAttempt"],
      onConfirm: attrs["onConfirm"],
      onCancel: attrs["onCancel"],
    }));

    return () => {
      const given = props.children as readonly Child[] | undefined;
      const descriptionList = isDescriptionList(given) ? given : undefined;
      const slotContent = slots.default?.();
      const hostContent =
        descriptionList === undefined && slotContent !== undefined && slotContent.length > 0
          ? slotContent
          : undefined;
      const descriptionContent =
        descriptionList !== undefined && descriptionList.length > 0
          ? descriptionNodes(descriptionList)
          : null;

      const content = renderPart(handle, "content", { key: "content" }, hostContent);
      const panel = renderPart(handle, "panel", { key: "panel" });
      const title = renderPart(
        handle,
        "title",
        { key: "title" },
        props.label ?? (props.alert ? "Alert" : "Dialog"),
      );
      const description = renderPart(
        handle,
        "description",
        { key: "description" },
        props.description,
      );
      const cancel = renderPart(
        handle,
        "cancel",
        { key: "cancel" },
        props.cancelLabel ?? "Cancel",
      );
      const confirm = renderPart(
        handle,
        "confirm",
        { key: "confirm" },
        props.confirmLabel ?? "Confirm",
      );
      const actions = renderPart(
        handle,
        "actions",
        { key: "actions" },
        [cancel, confirm],
      );
      const backdrop = renderPart(
        handle,
        "backdrop",
        { key: "backdrop" },
        undefined,
        { portal: true },
      );

      const body: VNodeChild[] = [content, panel, title, description, descriptionContent];
      if (props.alert) {
        body.push(actions);
      }
      const host: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attrs)) {
        if (["onOpenChange", "onDismissAttempt", "onConfirm", "onCancel"].includes(key)) {
          continue;
        }
        host[key] = value;
      }
      const root = renderPart(handle, "root", host, body, { portal: true });
      return [backdrop, root];
    };
  },
});
