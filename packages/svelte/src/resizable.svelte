<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { Child, PrimitiveResizableOptions, ResizableController, ResizablePanel } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** One panel, as the `panel` snippet receives it. */
  export interface ResizablePanelState {
    readonly panel: ResizablePanel;
    readonly index: number;
  }

  /** Props for `Resizable`. Sizes are reported through `onResize`; the primitive has no controlled layout. */
  export interface ResizableProps
    extends PrimitiveProps<
      PrimitiveResizableOptions,
      {
        /** Renders a panel's content; the matching `children` entry when left out. */
        panel?: Snippet<[ResizablePanelState]> | undefined;
        /** Panel content as a description list, one entry per panel. */
        children?: readonly Child[] | undefined;
        /** The layout after a gesture, beside `onResize`. */
        onLayoutChange?: ((layout: number[], details: { readonly reason: string }) => void) | undefined;
        /** The committed layout, beside `onResize`. */
        onLayoutCommit?: ((layout: number[], details: { readonly reason: string }) => void) | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Resizable` on the headless path: the primitive owns
  // the layout machine; the dom probes measure and settle drags; Svelte owns
  // the panels. Panel content is the host's snippet, or its description list
  // dealt by index.
  import { resizableController, resizablePrimitive } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps, splitOptions } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  const EMPTY_PANELS: readonly ResizablePanel[] = [];

  let { panel: panelSnippet, children, onLayoutChange, onLayoutCommit, ...rest }: ResizableProps = $props();

  const split = $derived(splitOptions(resizablePrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(resizablePrimitive, () => {
    const report = split.options.onResize;
    return {
      ...split.options,
      panels: split.options.panels ?? EMPTY_PANELS,
      // The layout callbacks are the primitive's one committed report under the
      // names and `{ reason }` payload the other adapters use.
      onResize: (sizes: number[]) => {
        report?.(sizes);
        onLayoutChange?.(sizes, { reason: "drag" });
        onLayoutCommit?.(sizes, { reason: "drag" });
      },
    };
  }, _uid);

  /** Reads and sets the layout: sizes, resize by id, collapse and expand. */
  export function api(): ResizableController {
    return resizableController(handle.api, () => split.options.panels ?? EMPTY_PANELS);
  }

  const root = $derived(handle.part("root"));
  const panelList = $derived(split.options.panels ?? EMPTY_PANELS);
</script>

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle, name: "root", revision: handle.revision }} {...partProps(root, split.attrs)}>
    {#each panelList as panel, index (panel.id)}
      {#if index > 0}
        {@const separator = handle.part("handle", { index: index - 1 })}
        {#if separator}<svelte:element this={separator.tag} {...partProps(separator)}></svelte:element>{/if}
      {/if}
      {@const panelPart = handle.part("panel", { index })}
      {#if panelPart}
        <svelte:element this={panelPart.tag} {...partProps(panelPart)}>{#if panelSnippet}{@render panelSnippet({ panel, index })}{:else if children !== undefined && children[index] !== undefined}<Describe node={children[index]} />{/if}</svelte:element>
      {/if}
    {/each}
  </svelte:element>
{/if}
