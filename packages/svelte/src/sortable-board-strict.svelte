<script lang="ts">
  // Strict multi-container sortable proof on Svelte. The host composes board
  // markup in the default slot; the shared binding owns measurement, input and
  // effects, and the primitive owns board state and part contracts.
  import { onMount } from "svelte";
  import {
    bindSortableBoard,
    syncSortableBoardParts,
  } from "@ui-kit/core/bindings/sortable-board";
  import { sortableBoardStrictPrimitive } from "@ui-kit/core/primitives/sortable-board-strict";
  import type { PrimitiveSortableBoardContainerInput } from "@ui-kit/core/primitives/sortable-board-strict";

  let {
    containers,
    multiSelect = false,
    selectedIds = [],
    activationDistance = 4,
    settleDurationMs = 0,
    activationDelayMs = 0,
    handleOnly = false,
    dragOverlay = true,
    disabled = false,
    label = "",
    id = "",
    keyboardInstructions,
    reducedMotion,
    onBoardChange,
    onSelectionChange,
  }: {
    containers: readonly PrimitiveSortableBoardContainerInput[];
    multiSelect?: boolean;
    selectedIds?: readonly string[];
    activationDistance?: number;
    settleDurationMs?: number;
    activationDelayMs?: number;
    handleOnly?: boolean;
    dragOverlay?: boolean;
    disabled?: boolean;
    label?: string;
    id?: string;
    keyboardInstructions?: string;
    reducedMotion?: boolean;
    onBoardChange?: (containers: readonly PrimitiveSortableBoardContainerInput[]) => void;
    onSelectionChange?: (ids: string[]) => void;
  } = $props();

  const primitiveOptions = () => ({
    containers,
    ...(onBoardChange === undefined ? {} : { onBoardChange }),
    multiSelect,
    selectedIds,
    activationDistance,
    settleDurationMs,
    activationDelayMs,
    handleOnly,
    dragOverlay,
    disabled,
    label,
    id,
    ...(keyboardInstructions === undefined ? {} : { keyboardInstructions }),
    ...(reducedMotion === undefined ? {} : { reducedMotion }),
  });
  const instance = sortableBoardStrictPrimitive(primitiveOptions());

  $effect(() => {
    instance.update(primitiveOptions());
  });

  let root: HTMLElement | undefined = $state(undefined);

  onMount(() => {
    if (root === undefined) return;
    const projection = syncSortableBoardParts(root, instance);
    projection.sync();
    const unbind = bindSortableBoard(root, instance, () => ({
      ...(reducedMotion === undefined ? {} : { reducedMotion }),
    }));
    return () => {
      unbind();
      projection.dispose();
      instance.dispose();
    };
  });
</script>

<div bind:this={root}>
  <div data-part="instructions"></div>
  <div data-part="announcer"></div>
  <slot />
</div>
