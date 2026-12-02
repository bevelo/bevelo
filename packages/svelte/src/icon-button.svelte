<script lang="ts">
  // The Svelte adapter for `IconButton` on the headless path: shares button
  // press semantics via `iconButtonPrimitive`.
  import { iconButtonPrimitive } from "@bevelo/core/primitives/button";
  import { isDescriptionList } from "@bevelo/core";
  import type { Child, PressDetails } from "@bevelo/core";
  import type { Snippet } from "svelte";
  import { onDestroy } from "svelte";
  import { usePrimitive, partProps } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  let {
    label = undefined,
    size = undefined,
    variant = undefined,
    active = undefined,
    disabled = undefined,
    type = undefined,
    onClick = undefined,
    onclick = undefined,
    onPress = undefined,
    onpress = undefined,
    children = undefined,
    ...rest
  }: Record<string, unknown> = $props();

  let disposed = false;
  onDestroy(() => {
    disposed = true;
  });

  const _uid = $props.id();
  const handle = usePrimitive(
    iconButtonPrimitive as never,
    () => ({
      label,
      disabled,
      size,
      variant,
      active,
      type,
      onClick: (event: unknown, details: unknown) => {
        if (disposed) return;
        const handler = (onClick ?? onclick ?? onPress ?? onpress) as
          | ((ev: Event | undefined, d: { readonly event: Event | undefined; readonly source: PressDetails["source"] }) => unknown)
          | undefined;
        if (handler === undefined) return;
        const native = typeof Event !== "undefined" && event instanceof Event ? event : undefined;
        return handler(native, { ...(details as PressDetails), event: native });
      },
    }),
    _uid,
  );

  const described = $derived(isDescriptionList(children) ? (children as readonly Child[]) : undefined);
  const snippet = $derived(typeof children === "function" ? (children as Snippet) : undefined);

  const root = $derived(handle.part("root"));
  const host = $derived(handle.part("host"));
  const button = $derived(handle.part("button"));
  const content = $derived(handle.part("content"));
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, rest)}>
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
