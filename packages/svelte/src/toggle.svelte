<script lang="ts">
  // The Svelte adapter for `Toggle` on the headless path: the primitive owns
  // the pressed machine; Svelte owns the one element. The icon prop is the
  // description channel when it is a Child list.
  import { togglePrimitive } from "@bevelo/core";
  import type { Child } from "@bevelo/core";
  import { usePrimitive, partProps } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  let {
    pressed = undefined, defaultPressed = undefined, disabled = undefined,
    label = "", ariaLabel = undefined, labelledBy = undefined, icon = undefined,
    children = undefined, onchange = undefined, onpressedchange = undefined,
    onChange = undefined, onPressedChange = undefined, ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(togglePrimitive, () => ({
    pressed, defaultPressed, disabled, label: label ?? "", ariaLabel, labelledBy,
    onChange: onChange ?? onchange,
    onPressedChange: onPressedChange ?? onpressedchange,
  } as never), _uid);

  const root = $derived(handle.part("root"));
  const iconPart = $derived(handle.part("icon"));
  const mark = $derived(icon !== undefined ? icon : (typeof children === "function" ? children : undefined));
  const markDescription = $derived(
    Array.isArray(mark) && mark.every((c) => c === null || typeof c !== "function") ? (mark as readonly Child[]) : undefined,
  );
  const hasMark = $derived(mark !== undefined);
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, rest)}>{#if hasMark && iconPart}<svelte:element this={iconPart.tag} {...partProps(iconPart)}>{#if markDescription}{#each markDescription as child}<Describe node={child} />{/each}{:else if typeof mark === "function"}{@render (mark as never)()}{/if}</svelte:element>{/if}{label as string}</svelte:element>
{/if}
