<script lang="ts">
  // The Svelte adapter for `Collapsible` on the headless path: the primitive
  // owns the open machine and the trigger's keyboard contract; Svelte owns the
  // elements and the panel's content.
  import { collapsiblePrimitive } from "@bevelo/core";
  import type { Child } from "@bevelo/core";
  import { usePrimitive, partProps } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  let {
    open = undefined, defaultOpen = undefined, disabled = undefined,
    variant = undefined, label = undefined, id = undefined,
    children = undefined, onopenchange = undefined, onOpenChange = undefined,
    ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(collapsiblePrimitive, () => ({
    open, defaultOpen, disabled, variant, label, id,
    onOpenChange: onOpenChange ?? onopenchange,
  } as never), _uid);

  const root = $derived(handle.part("root"));
  const trigger = $derived(handle.part("trigger"));
  const panel = $derived(handle.part("panel"));
  const description = $derived(
    Array.isArray(children) && children.every((c) => c === null || typeof c !== "function")
      ? (children as readonly Child[])
      : undefined,
  );
  const snippet = $derived(typeof children === "function" ? children : undefined);
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, rest)}>{#if trigger}<svelte:element this={trigger.tag} {...partProps(trigger)}>{label as string}</svelte:element>{/if}{#if panel}<svelte:element this={panel.tag} {...partProps(panel)}>{#if description}{#each description as child}<Describe node={child} />{/each}{:else if snippet}{@render (snippet as never)()}{/if}</svelte:element>{/if}</svelte:element>
{/if}
