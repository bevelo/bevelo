// Strict virtual-list proof on Vue: Vue owns the elements and the scroller,
// the shared binding turns them into plain facts, and the DOM-free primitive
// owns only the window calculation. Rows are rendered from `part()` on every
// primitive notification; there is no legacy component instance or hidden DOM.
//
// @experimental — proof adapter; the shape may change in any minor release.

import { defineComponent, h, isVNode, onBeforeUnmount, onMounted, onUpdated, ref, watchEffect } from "vue";
import type { ComponentPublicInstance, PropType, VNodeArrayChildren } from "vue";
import { createVirtualListBinding } from "@bevelo/core/bindings/virtual-list";
import { virtualListPrimitive } from "@bevelo/core/primitives/virtual-list";
import type { VirtualListAlign } from "@bevelo/core/primitives/virtual-list";
import type { AttrValue } from "@bevelo/core/description";

function attrsOf(part: { readonly attrs: Record<string, AttrValue> } | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(part?.attrs ?? {})) {
    if (value !== undefined && value !== false) out[key] = value === true ? "" : value;
  }
  return out;
}


function appendRowContent(content: unknown, out: VNodeArrayChildren): void {
  if (Array.isArray(content)) {
    for (const child of content) appendRowContent(child, out);
    return;
  }
  if (content === null || content === undefined) return;
  if (isVNode(content) || typeof content === "string" || typeof content === "number" || typeof content === "boolean") {
    out.push(content);
  }
}

function rowContent(renderRow: ((index: number) => unknown) | undefined, index: number): VNodeArrayChildren {
  if (renderRow === undefined) return [`Row ${index}`];
  const out: VNodeArrayChildren = [];
  appendRowContent(renderRow(index), out);
  return out;
}

/** Strict virtual-list adapter proof. The scoped `row` slot owns row content. */
export const StrictVirtualList = defineComponent({
  name: "StrictVirtualList",
  props: {
    count: { type: Number, required: true },
    itemSize: { type: Number, default: 32 },
    overscan: { type: Number, default: 3 },
    height: { type: Number, default: 300 },
    label: { type: String, default: "" },
    rowKey: { type: Function as PropType<(index: number) => string | number>, required: false },
    renderRow: { type: Function as PropType<(index: number) => unknown>, required: false },
  },
  setup(props, { slots, expose }) {
    const instance = virtualListPrimitive({
      count: props.count,
      itemSize: props.itemSize,
      overscan: props.overscan,
      height: props.height,
      label: props.label,
    });
    const binding = createVirtualListBinding(instance.api, instance.options);
    const version = ref(0);
    const unsubscribe = instance.subscribe(() => {
      version.value += 1;
    });

    watchEffect(() => {
      instance.update({
        count: props.count,
        itemSize: props.itemSize,
        overscan: props.overscan,
        height: props.height,
        label: props.label,
      });
    });

    const attach = (node: Element | ComponentPublicInstance | null): void => {
      binding.attach(node);
    };
    onMounted(() => binding.measure());
    onUpdated(() => binding.measure());
    onBeforeUnmount(() => {
      unsubscribe();
      binding.dispose();
      instance.dispose();
    });

    expose({
      scrollToIndex(index: number, align?: VirtualListAlign): void {
        binding.scrollToIndex(index, align);
      },
      visibleRange: () => instance.api.visibleRange(),
    });

    return () => {
      version.value;
      const state = instance.get();
      const root = instance.part("root");
      const children = [];
      for (let index = state.start; index < state.end; index += 1) {
        const part = instance.part("row", { index });
        if (part === undefined) continue;
        children.push(h(
          part.tag,
          { ...attrsOf(part), key: props.rowKey?.(index) ?? index },
          slots.row?.({ index }) ?? rowContent(props.renderRow, index),
        ));
      }
      const spacer = instance.part("spacer");
      if (spacer !== undefined) children.push(h(spacer.tag, { ...attrsOf(spacer), key: "spacer" }));
      const empty = instance.part("empty");
      if (empty !== undefined) children.push(h(empty.tag, { ...attrsOf(empty), key: "empty" }, slots.empty?.() ?? []));
      return h(root?.tag ?? "div", { ...attrsOf(root), ref: attach }, children);
    };
  },
});

export type StrictVirtualListProps = InstanceType<typeof StrictVirtualList>["$props"];
