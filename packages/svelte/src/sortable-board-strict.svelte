<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { PrimitiveSortableBoardOptions } from "@bevelo/core/primitives/sortable-board-strict";
  import type { PreviewStrategy } from "@bevelo/dnd/dom";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `StrictSortableBoard`. `containers` and `selectedIds` are bindable. */
  export interface StrictSortableBoardProps
    extends PrimitiveProps<
      PrimitiveSortableBoardOptions<PreviewStrategy>,
      {
        /** The host's board markup: containers marked `data-container-id`, rows marked `data-id`. */
        children?: Snippet | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // Strict multi-container sortable for Svelte. The host composes board
  // markup in `children`; the shared binding owns measurement, input and
  // effects, and the primitive owns board state and part contracts.
  import { onMount } from "svelte";
  import { bindSortableBoard, syncSortableBoardParts } from "@bevelo/core/bindings/sortable-board";
  import type { SortableBoardInstance } from "@bevelo/core/bindings/sortable-board";
  import { sortableBoardStrictPrimitive } from "@bevelo/core/primitives/sortable-board-strict";
  import type { PrimitiveSortableBoardContainerInput } from "@bevelo/core/primitives/sortable-board-strict";
  import { usePrimitive, splitOptions } from "./headless.svelte.js";

  let {
    containers = $bindable(),
    selectedIds = $bindable(),
    children,
    ...rest
  }: StrictSortableBoardProps = $props();

  const split = $derived(splitOptions(sortableBoardStrictPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(sortableBoardStrictPrimitive, () => {
    const reportBoard = split.options.onBoardChange;
    const reportSelection = split.options.onSelectionChange;
    return {
      ...split.options,
      containers,
      onBoardChange: (next: readonly PrimitiveSortableBoardContainerInput[]) => {
        containers = next;
        reportBoard?.(next);
      },
      selectedIds,
      onSelectionChange: (ids: string[]) => {
        selectedIds = ids;
        reportSelection?.(ids);
      },
    };
  }, _uid);

  let root: HTMLElement | undefined = $state(undefined);

  onMount(() => {
    if (root === undefined) return;
    const instance = handle.instance as unknown as SortableBoardInstance;
    const projection = syncSortableBoardParts(root, instance);
    projection.sync();
    const unbind = bindSortableBoard(root, instance);
    return () => {
      unbind();
      projection.dispose();
    };
  });
</script>

<div bind:this={root} {...split.attrs}>
  <div data-part="instructions"></div>
  <div data-part="announcer"></div>
  {@render children?.()}
</div>
