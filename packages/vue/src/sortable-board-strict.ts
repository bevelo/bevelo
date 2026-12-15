// The strict multi-container sortable board on Vue. The host composes the board in
// the default slot; Vue owns the elements, the shared binding owns measurement
// and DOM effects, and the primitive owns only board state and part contracts.
//
// @experimental — may change in any minor release.

import { defineComponent, h, onBeforeUnmount, onMounted, onUpdated, watchEffect } from "vue";
import type { ComponentPublicInstance, PropType } from "vue";
import { bindSortableBoard, syncSortableBoardParts } from "@bevelo/core/bindings/sortable-board";
import { sortableBoardStrictPrimitive } from "@bevelo/core/primitives/sortable-board-strict";
import type { PrimitiveSortableBoardCommit, PrimitiveSortableBoardContainerInput, PrimitiveSortableBoardOptions } from "@bevelo/core/primitives/sortable-board-strict";
import type { PreviewStrategy, SettleStrategy } from "@bevelo/dnd/dom";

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
    itemLabel: { type: Function as PropType<(id: string) => string>, required: false },
    disabledIds: { type: Array as PropType<readonly string[]>, required: false },
    hysteresis: { type: Number, required: false },
    hitPoint: { type: String as PropType<"preview-center" | "pointer">, required: false },
    preview: { type: Function as PropType<PreviewStrategy>, required: false },
    containerFlow: { type: String as PropType<"horizontal" | "vertical">, required: false },
    dropOutside: { type: String as PropType<"cancel" | "nearest">, required: false },
    handleOnly: { type: Boolean, default: false },
    dragOverlay: { type: Boolean, default: true },
    disabled: { type: Boolean, default: false },
    label: { type: String, default: "" },
    id: { type: String, default: "" },
    keyboardInstructions: { type: String, required: false },
    autoScroll: { type: [Boolean, Object] as PropType<PrimitiveSortableBoardOptions["autoScroll"]>, default: false },
    motion: { type: Function as PropType<SettleStrategy>, required: false },
    sourceFor: { type: Function as PropType<PrimitiveSortableBoardOptions["sourceFor"]>, required: false },
    reducedMotion: { type: Boolean as PropType<boolean | undefined>, default: undefined },
    onBoardChange: { type: Function as PropType<(containers: readonly PrimitiveSortableBoardContainerInput[]) => void>, required: false },
    onBoardCommit: { type: Function as PropType<(change: PrimitiveSortableBoardCommit) => void>, required: false },
    onSelectionChange: { type: Function as PropType<(ids: string[]) => void>, required: false },
  },
  emits: ["board-change", "board-commit", "selection-change"],
  setup(props, { attrs, slots, emit }) {
    const reportBoard = (containers: readonly PrimitiveSortableBoardContainerInput[]): void => {
      // Vue delivers a camelCase `onBoardChange` listener for this hyphenated
      // event already; invoking the prop as well would report one commit twice.
      emit("board-change", containers);
    };
    const reportCommit = (change: PrimitiveSortableBoardCommit): void => {
      emit("board-commit", change);
    };
    const reportSelection = (ids: string[]): void => {
      emit("selection-change", ids);
    };
    const primitiveOptions = () => ({
      containers: props.containers,
      onBoardChange: reportBoard,
      onBoardCommit: reportCommit,
      onSelectionChange: reportSelection,
      multiSelect: props.multiSelect,
      selectedIds: props.selectedIds,
      activationDistance: props.activationDistance,
      settleDurationMs: props.settleDurationMs,
      activationDelayMs: props.activationDelayMs,
      ...(props.activationDelayTolerance === undefined ? {} : { activationDelayTolerance: props.activationDelayTolerance }),
      ...(props.itemLabel === undefined ? {} : { itemLabel: props.itemLabel }),
      ...(props.disabledIds === undefined ? {} : { disabledIds: props.disabledIds }),
      ...(props.hysteresis === undefined ? {} : { hysteresis: props.hysteresis }),
      ...(props.hitPoint === undefined ? {} : { hitPoint: props.hitPoint }),
      ...(props.preview === undefined ? {} : { preview: props.preview }),
      ...(props.containerFlow === undefined ? {} : { containerFlow: props.containerFlow }),
      ...(props.dropOutside === undefined ? {} : { dropOutside: props.dropOutside }),
      handleOnly: props.handleOnly,
      dragOverlay: props.dragOverlay,
      disabled: props.disabled,
      label: props.label,
      id: props.id,
      ...(props.keyboardInstructions === undefined ? {} : { keyboardInstructions: props.keyboardInstructions }),
      ...(props.reducedMotion === undefined ? {} : { reducedMotion: props.reducedMotion }),
      autoScroll: props.autoScroll,
      ...(props.motion === undefined ? {} : { motion: props.motion }),
      ...(props.sourceFor === undefined ? {} : { sourceFor: props.sourceFor }),
    });
    const instance = sortableBoardStrictPrimitive(primitiveOptions());

    watchEffect(() => {
      instance.update(primitiveOptions());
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
