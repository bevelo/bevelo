// Strict multi-container sortable proof on Vue. The host composes the board in
// the default slot; Vue owns the elements, the shared binding owns measurement
// and DOM effects, and the primitive owns only board state and part contracts.
//
// @experimental — proof adapter; the shape may change in any minor release.

import { defineComponent, h, onBeforeUnmount, onMounted, onUpdated, watchEffect } from "vue";
import type { ComponentPublicInstance, PropType } from "vue";
import {
  bindSortableBoard,
  sortableBoardMotionOptions,
  syncSortableBoardParts,
} from "@bevelo/core/bindings/sortable-board";
import { sortableBoardStrictPrimitive } from "@bevelo/core/primitives/sortable-board-strict";
import type { PrimitiveSortableBoardContainerInput, PrimitiveSortableBoardOptions } from "@bevelo/core/primitives/sortable-board-strict";
import type { DragOverlayMotion } from "@bevelo/dom";

/** Host-composed strict board. Rows and containers are light Vue markup inside the default slot. */
export const StrictSortableBoard = defineComponent({
  name: "StrictSortableBoard",
  inheritAttrs: false,
  props: {
    containers: { type: Array as PropType<readonly PrimitiveSortableBoardContainerInput[]>, required: true },
    multiSelect: { type: Boolean, default: false },
    selectedIds: { type: Array as PropType<readonly string[]>, default: () => [] },
    activationDistance: { type: Number, default: 4 },
    settleDurationMs: { type: Number, default: 0 },
    activationDelayMs: { type: Number, default: 0 },
    activationDelayTolerance: { type: Number, required: false },
    handleOnly: { type: Boolean, default: false },
    dragOverlay: { type: Boolean, default: true },
    disabled: { type: Boolean, default: false },
    label: { type: String, default: "" },
    id: { type: String, default: "" },
    keyboardInstructions: { type: String, required: false },
    autoScroll: { type: [Boolean, Object] as PropType<PrimitiveSortableBoardOptions["autoScroll"]>, default: false },
    motion: { type: Object as PropType<DragOverlayMotion>, required: false },
    onRevealItem: { type: Function as PropType<PrimitiveSortableBoardOptions["onRevealItem"]>, required: false },
    reducedMotion: { type: Boolean as PropType<boolean | undefined>, default: undefined },
    onBoardChange: { type: Function as PropType<(containers: readonly PrimitiveSortableBoardContainerInput[]) => void>, required: false },
    onSelectionChange: { type: Function as PropType<(ids: string[]) => void>, required: false },
  },
  emits: ["board-change", "selection-change"],
  setup(props, { attrs, slots, emit }) {
    const reportBoard = (containers: readonly PrimitiveSortableBoardContainerInput[]): void => {
      // Vue delivers a camelCase `onBoardChange` listener for this hyphenated
      // event already; invoking the prop as well would report one commit twice.
      emit("board-change", containers);
    };
    const reportSelection = (ids: string[]): void => {
      emit("selection-change", ids);
    };
    const primitiveOptions = () => ({
      containers: props.containers,
      onBoardChange: reportBoard,
      onSelectionChange: reportSelection,
      multiSelect: props.multiSelect,
      selectedIds: props.selectedIds,
      activationDistance: props.activationDistance,
      settleDurationMs: props.settleDurationMs,
      activationDelayMs: props.activationDelayMs,
      ...(props.activationDelayTolerance === undefined ? {} : { activationDelayTolerance: props.activationDelayTolerance }),
      handleOnly: props.handleOnly,
      dragOverlay: props.dragOverlay,
      disabled: props.disabled,
      label: props.label,
      id: props.id,
      ...(props.keyboardInstructions === undefined ? {} : { keyboardInstructions: props.keyboardInstructions }),
      ...(props.reducedMotion === undefined ? {} : { reducedMotion: props.reducedMotion }),
      autoScroll: props.autoScroll,
      ...(props.motion === undefined ? {} : { motion: props.motion }),
      ...(props.onRevealItem === undefined ? {} : { onRevealItem: props.onRevealItem }),
    });
    const instance = sortableBoardStrictPrimitive({
      ...primitiveOptions(),
      ...sortableBoardMotionOptions(primitiveOptions(), props.motion),
    });

    watchEffect(() => {
      const options = primitiveOptions();
      instance.update({
        ...options,
        ...sortableBoardMotionOptions(options, props.motion),
      });
    });

    let rootElement: HTMLElement | undefined;
    let unbind: (() => void) | undefined;
    let projection: ReturnType<typeof syncSortableBoardParts> | undefined;
    const bind = (node: Element | ComponentPublicInstance | null): void => {
      rootElement = node instanceof HTMLElement ? node : undefined;
    };

    onMounted(() => {
      if (rootElement === undefined) return;
      projection = syncSortableBoardParts(rootElement, instance);
      projection.sync();
      unbind = bindSortableBoard(rootElement, instance);
    });
    onUpdated(() => projection?.sync());
    onBeforeUnmount(() => {
      unbind?.();
      projection?.dispose();
      instance.dispose();
    });

    return () => h("div", { ...attrs, ref: bind }, [
      h("div", { "data-part": "instructions" }),
      h("div", { "data-part": "announcer" }),
      slots.default?.() ?? [],
    ]);
  },
});

export type StrictSortableBoardProps = InstanceType<typeof StrictSortableBoard>["$props"];
