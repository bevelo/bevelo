<script lang="ts">
  // One part of a composed colour picker: the primitive's element for `name`,
  // with the host's attributes and content. The binding action is always
  // attached, because the area and the tracks run pointer sessions through it.
  //
  // Internal: not exported from any public subpath.
  import type { Snippet } from "svelte";
  import { bindPartAction, partProps } from "./headless.svelte.js";
  import { colorPickerScope } from "./color-picker-context.js";

  let {
    name,
    component,
    index,
    children,
    ...rest
  }: {
    name: string;
    component: string;
    index?: number | undefined;
    children?: Snippet | undefined;
    [key: string]: unknown;
  } = $props();

  const scope = colorPickerScope(component);
  const handle = scope.handle;
  const address = $derived(index === undefined ? undefined : { index });
  const part = $derived.by(() => {
    void handle.revision;
    return handle.part(name, address);
  });
</script>

{#if part}
  <svelte:element this={part.tag} use:bindPartAction={{ handle, name, address, revision: handle.revision }} {...partProps(part, rest)}>
    {#if children}{@render children()}{/if}
  </svelte:element>
{/if}
