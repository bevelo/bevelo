<script module lang="ts">
  import type { Snippet } from "svelte";
  import type { Child, PrimitiveIconButtonOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `IconButton`. */
  export interface IconButtonProps
    extends PrimitiveProps<
      PrimitiveIconButtonOptions,
      {
        /** The icon: a snippet inside the content part, or a description list. */
        children?: Snippet | readonly Child[] | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `IconButton` on the headless path: shares button
  // press semantics via `iconButtonPrimitive`. The press handler receives the
  // native event (or `undefined` for a programmatic press) and the details.
  import { iconButtonPrimitive } from "@bevelo/core/primitives/button";
  import { isDescriptionList } from "@bevelo/core";
  import type { PressDetails } from "@bevelo/core";
  import { onDestroy } from "svelte";
  import { usePrimitive, partProps, splitOptions } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  let { children, ...rest }: IconButtonProps = $props();

  let disposed = false;
  onDestroy(() => {
    disposed = true;
  });

  const split = $derived(splitOptions(iconButtonPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(
    iconButtonPrimitive,
    () => {
      const report = split.options.onClick ?? split.options.onPress;
      return {
        ...split.options,
        onClick: (event: unknown, details: Omit<PressDetails, "event"> & { event: unknown }) => {
          if (disposed || report === undefined) return;
          const native = typeof Event !== "undefined" && event instanceof Event ? event : undefined;
          return report(native, { ...details, event: native });
        },
        onPress: undefined,
      };
    },
    _uid,
  );

  const described = $derived(isDescriptionList(children) ? children : undefined);
  const snippet = $derived(typeof children === "function" ? children : undefined);

  const root = $derived(handle.part("root"));
  const host = $derived(handle.part("host"));
  const button = $derived(handle.part("button"));
  const content = $derived(handle.part("content"));
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>
    {#if host}
      <svelte:element this={host.tag} {...partProps(host)}>
        {#if button}
          <svelte:element this={button.tag} {...partProps(button)}>
            {#if content}
              <svelte:element this={content.tag} {...partProps(content)}>
                {#if snippet}{@render snippet()}{/if}
              </svelte:element>
            {/if}
            {#if described}
              {#each described as child}<Describe node={child} />{/each}
            {/if}
          </svelte:element>
        {/if}
      </svelte:element>
    {/if}
  </svelte:element>
{/if}
