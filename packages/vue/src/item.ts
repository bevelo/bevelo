// The Vue adapter for `Item` on the headless path: renders flat list rows and
// swipeable action rows backed by `itemPrimitive` and `createSwipeActions`.
//
// @experimental: the core primitive is new; the shape may change in any minor
// release.

import { defineComponent, h, Fragment, onBeforeUnmount, shallowRef, watchEffect } from "vue";
import { isDescriptionList } from "@bevelo/core";
import type { Child, SwipeSide } from "@bevelo/core";
import { itemPrimitive } from "@bevelo/core/primitives/item";
import type { PrimitiveItemState } from "@bevelo/core/primitives/item";
import { createSwipeActions } from "@bevelo/core/interactions";
import { descriptionNodes } from "./describe";
import { usePrimitive, renderPart } from "./headless";

function contentOf(value: unknown): unknown {
  if (value === undefined) return undefined;
  return isDescriptionList(value) ? descriptionNodes(value as readonly Child[]) : value;
}

function stripOwnedAttrs(attrs: Record<string, unknown>, owned: readonly string[]): Record<string, unknown> {
  const host: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(attrs)) {
    if (owned.includes(key)) continue;
    host[key] = value;
  }
  return host;
}

const ITEM_STRIP = ["onFullSwipe", "ref"] as const;

export const Item = defineComponent({
  name: "Item",
  inheritAttrs: false,
  props: {
    title: { type: String, required: false },
    description: { type: String, required: false },
    meta: { type: String, required: false },
    leading: { type: [String, Object, Array], required: false },
    trailing: { type: [String, Object, Array], required: false },
    children: { type: Array, required: false },
    size: { type: String, required: false },
    variant: { type: String, required: false },
    selected: { type: Boolean, required: false, default: undefined },
    disabled: { type: Boolean, required: false, default: undefined },
    actionsStart: { type: [String, Object, Array], required: false },
    actionsEnd: { type: [String, Object, Array], required: false },
  },
  setup(props, { attrs, slots }) {
    const leadingValue = () => {
      const slotted = slots.leading?.();
      return slotted !== undefined && slotted.length > 0 ? slotted : props.leading;
    };
    const trailingValue = () => {
      const slotted = slots.trailing?.();
      return slotted !== undefined && slotted.length > 0 ? slotted : props.trailing;
    };
    const actionsStartValue = () => {
      const slotted = slots.actionsStart?.();
      return slotted !== undefined && slotted.length > 0 ? slotted : props.actionsStart;
    };
    const actionsEndValue = () => {
      const slotted = slots.actionsEnd?.();
      return slotted !== undefined && slotted.length > 0 ? slotted : props.actionsEnd;
    };

    const handle = usePrimitive(itemPrimitive, () => {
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
    });

    const hasActions = (): boolean =>
      (handle.state as unknown as PrimitiveItemState).hasActions === true;

    const swipe = createSwipeActions({
      onFullSwipe: (key: string, side: SwipeSide, event: Event) => {
        const listener = attrs["onFullSwipe"] as
          | ((k: string, s: SwipeSide, ev: Event) => boolean)
          | undefined;
        return listener?.(key, side, event) ?? false;
      },
      disabled: () => props.disabled === true,
    });
    onBeforeUnmount(() => {
      swipe.dispose();
    });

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
        descriptions === undefined ? (slots.default?.() as never) : undefined,
      );

      const leadingPart = renderPart(
        handle as never,
        "leading",
        { key: "leading" },
        contentOf(leadingValue()) as never,
      );
      const titlePart = renderPart(handle as never, "title", { key: "title" }, props.title);
      const descriptionPart = renderPart(
        handle as never,
        "description",
        { key: "description" },
        props.description,
      );
      const contentChildren: unknown[] = [innerSlot, titlePart, descriptionPart];
      if (descriptions !== undefined) {
        contentChildren.push(h(Fragment, { key: "descriptions" }, descriptionNodes(descriptions) as never));
      }
      const contentPart = renderPart(handle as never, "content", { key: "content" }, contentChildren as never);
      const metaPart = renderPart(handle as never, "meta", { key: "meta" }, props.meta);
      const trailingPart = renderPart(
        handle as never,
        "trailing",
        { key: "trailing" },
        [metaPart, contentOf(trailingValue())] as never,
      );

      const bodyChildren = hasActions()
        ? renderPart(
            handle as never,
            "swipe-row",
            { key: "swipe-row" },
            [
              renderPart(
                handle as never,
                "swipe-actions",
                { key: "actions-start" },
                contentOf(actionsStartValue()) as never,
                { scope: "start" },
              ),
              renderPart(
                handle as never,
                "swipe-content",
                { key: "swipe-content" },
                [leadingPart, contentPart, trailingPart] as never,
              ),
              renderPart(
                handle as never,
                "swipe-actions",
                { key: "actions-end" },
                contentOf(actionsEndValue()) as never,
                { scope: "end" },
              ),
            ] as never,
          )
        : [leadingPart, contentPart, trailingPart];

      const hostRef = attrs["ref"];
      const rootProps = {
        ...stripOwnedAttrs(attrs, ITEM_STRIP),
        ref: (el: unknown) => {
          rowEl.value = el instanceof HTMLElement ? el : null;
          if (typeof hostRef === "function") {
            (hostRef as (target: unknown) => void)(el);
          } else if (hostRef !== null && typeof hostRef === "object" && "value" in hostRef) {
            (hostRef as { value: unknown }).value = el;
          }
        },
      };

      return renderPart(handle as never, "root", rootProps, bodyChildren as never);
    };
  },
});

export {
  ItemContent,
  ItemDescription,
  ItemLeading,
  ItemMeta,
  ItemRoot,
  ItemTitle,
  ItemTrailing,
} from "./item-parts";

/** Props for `Item`. */
export type ItemProps = InstanceType<typeof Item>["$props"];
