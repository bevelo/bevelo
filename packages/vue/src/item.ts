// The Vue adapter for `Item`: renders flat list rows and
// swipeable action rows backed by `itemPrimitive` and `createSwipeActions`.
//
// @stable — follows semver.

import { defineComponent, h, Fragment, onBeforeUnmount, shallowRef, watchEffect } from "vue";
import type { PropType, VNodeChild } from "vue";
import { isDescriptionList } from "@bevelo/core";
import type { Child, SwipeSide } from "@bevelo/core";
import { itemPrimitive } from "@bevelo/core/primitives/item";
import type { PrimitiveItemState } from "@bevelo/core/primitives/item";
import { createSwipeActions } from "@bevelo/core/interactions";
import { descriptionNodes } from "./describe";
import { usePrimitive, renderPart } from "./headless";
import { vueOptions } from "./options";
import { assignVueRef, contentOf, slotOrProp } from "./vue-helpers";

const schema = vueOptions(itemPrimitive);

export const Item = defineComponent({
  name: "Item",
  inheritAttrs: false,
  props: {
    ...schema.props,
    title: { type: String, required: false },
    description: { type: String, required: false },
    meta: { type: String, required: false },
    leading: { type: [String, Object, Array] as PropType<VNodeChild | readonly Child[]>, required: false },
    trailing: { type: [String, Object, Array] as PropType<VNodeChild | readonly Child[]>, required: false },
    children: { type: Array, required: false },
    size: { type: String, required: false },
    variant: { type: String, required: false },
    selected: { type: Boolean, required: false, default: undefined },
    disabled: { type: Boolean, required: false, default: undefined },
    actionsStart: { type: [String, Object, Array] as PropType<VNodeChild | readonly Child[]>, required: false },
    actionsEnd: { type: [String, Object, Array] as PropType<VNodeChild | readonly Child[]>, required: false },
    /** A full swipe past an action; return true to commit it. */
    onFullSwipe: { type: Function as PropType<(key: string, side: SwipeSide, event: Event) => boolean>, required: false },
  },
  emits: schema.emits,
  setup(props, { attrs, slots, expose }) {
    const leadingValue = () => slotOrProp(slots.leading, props.leading);
    const trailingValue = () => slotOrProp(slots.trailing, props.trailing);
    const actionsStartValue = () => slotOrProp(slots.actionsStart, props.actionsStart);
    const actionsEndValue = () => slotOrProp(slots.actionsEnd, props.actionsEnd);

    const handle = usePrimitive(itemPrimitive, schema.bind(props, () => {
      const leading = leadingValue();
      const trailing = trailingValue();
      const actionsStart = actionsStartValue();
      const actionsEnd = actionsEndValue();
      const options: Record<string, unknown> = {
        title: props.title ?? "",
        description: props.description ?? "",
        meta: props.meta ?? "",
        size: props.size ?? "md",
        variant: props.variant ?? "default",
        selected: props.selected === true,
        disabled: props.disabled === true,
      };
      if (leading !== undefined) options["leading"] = leading;
      if (trailing !== undefined) options["trailing"] = trailing;
      if (actionsStart !== undefined) options["actionsStart"] = actionsStart;
      if (actionsEnd !== undefined) options["actionsEnd"] = actionsEnd;
      return options;
    }));

    const hasActions = (): boolean =>
      (handle.state as unknown as PrimitiveItemState).hasActions === true;

    const swipe = createSwipeActions({
      onFullSwipe: (key: string, side: SwipeSide, event: Event) => {
        return props.onFullSwipe?.(key, side, event) ?? false;
      },
      disabled: () => props.disabled === true,
    });
    onBeforeUnmount(() => {
      swipe.dispose();
    });
    expose({ api: swipe.api });

    const rowEl = shallowRef<HTMLElement | null>(null);
    watchEffect((onCleanup) => {
      if (!hasActions()) return;
      const node = rowEl.value;
      if (node === null) return;
      const unbind = swipe.bind(node);
      onCleanup(unbind);
    });

    return () => {
      void handle.revision.value;
      const descriptions = isDescriptionList(props.children)
        ? (props.children as readonly Child[])
        : undefined;
      const innerSlot = h(
        "div",
        { key: "slot", "data-slot": "content" },
        descriptions === undefined ? (slots.default?.()) : undefined,
      );

      const leadingPart = renderPart(
        handle,
        "leading",
        { key: "leading" },
        contentOf(leadingValue()),
      );
      const titlePart = renderPart(handle, "title", { key: "title" }, props.title);
      const descriptionPart = renderPart(
        handle,
        "description",
        { key: "description" },
        props.description,
      );
      const contentChildren: VNodeChild[] = [innerSlot, titlePart, descriptionPart];
      if (descriptions !== undefined) {
        contentChildren.push(h(Fragment, { key: "descriptions" }, descriptionNodes(descriptions)));
      }
      const contentPart = renderPart(handle, "content", { key: "content" }, contentChildren);
      const metaPart = renderPart(handle, "meta", { key: "meta" }, props.meta);
      const trailingPart = renderPart(
        handle,
        "trailing",
        { key: "trailing" },
        [metaPart, contentOf(trailingValue())],
      );

      const bodyChildren = hasActions()
        ? renderPart(
            handle,
            "swipe-row",
            { key: "swipe-row" },
            [
              renderPart(
                handle,
                "swipe-actions",
                { key: "actions-start" },
                contentOf(actionsStartValue()),
                { scope: "start" },
              ),
              renderPart(
                handle,
                "swipe-content",
                { key: "swipe-content" },
                [leadingPart, contentPart, trailingPart],
              ),
              renderPart(
                handle,
                "swipe-actions",
                { key: "actions-end" },
                contentOf(actionsEndValue()),
                { scope: "end" },
              ),
            ],
          )
        : [leadingPart, contentPart, trailingPart];

      const hostRef = attrs["ref"];
      const rootProps = {
        ...{ ...attrs },
        ref: (el: unknown) => {
          rowEl.value = el instanceof HTMLElement ? el : null;
          assignVueRef(hostRef, el);
        },
      };

      return renderPart(handle, "root", rootProps, bodyChildren);
    };
  },
});

export {
  ItemContentPart,
  ItemDescriptionPart,
  ItemLeadingPart,
  ItemMetaPart,
  ItemRootPart,
  ItemTitlePart,
  ItemTrailingPart,
} from "./item-parts";

/** Props for `Item`. */
export type ItemProps = InstanceType<typeof Item>["$props"];
