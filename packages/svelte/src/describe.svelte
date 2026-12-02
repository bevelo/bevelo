<script lang="ts">
  // Renders the description channel (`Child[]`) as Svelte elements: the same
  // data the React and Vue adapters render, one mechanical mapping. Strings
  // are text, objects are elements with attributes and listeners; icons from
  // `@bevelo/icons` arrive in this shape. Recursion is the component importing
  // itself.
  //
  // Internal: not exported from any public subpath.
  import Describe from "./describe.svelte";
  import type { Child } from "@bevelo/core";

  let { node }: { node: Child } = $props();

  const isText = $derived(typeof node === "string" || typeof node === "number");
  const isElement = $derived(
    node !== null && node !== undefined && node !== false && !isText,
  );

  function propsOf(description: Exclude<Child, string | number | null | undefined | false>): Record<string, unknown> {
    const props: Record<string, unknown> = {};
    for (const [name, value] of Object.entries(description.attrs ?? {})) {
      if (value === undefined || value === false || value === null) continue;
      props[name] = value === true ? "" : value;
    }
    for (const [event, listener] of Object.entries(description.on ?? {})) {
      props["on" + event] = listener;
    }
    return props;
  }
</script>

{#if isText}
  {node}
{:else if isElement && node}
  {@const element = node as Exclude<Child, string | number | null | undefined | false>}
  <svelte:element this={element.tag} {...propsOf(element)}>
    {#each element.children ?? [] as child}
      <Describe node={child} />
    {/each}
  </svelte:element>
{/if}
