<script lang="ts">
  // Strict virtual-list proof on Svelte: Svelte owns the elements, the shared
  // binding reports plain scroll facts, and the primitive owns only windowing.
  import { onDestroy } from "svelte";
  import { createVirtualListBinding } from "@ui-kit/core/bindings/virtual-list";
  import { virtualListPrimitive } from "@ui-kit/core/primitives/virtual-list";
  import type { AttrValue } from "@ui-kit/core/description";

  let {
    count,
    itemSize = 32,
    overscan = 3,
    height = 300,
    label = "",
    renderRow,
  }: {
    count: number;
    itemSize?: number;
    overscan?: number;
    height?: number;
    label?: string;
    renderRow?: (index: number) => unknown;
  } = $props();

  function attrsOf(part: { readonly attrs: Record<string, AttrValue> } | undefined): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(part?.attrs ?? {})) {
      if (value !== undefined && value !== false) out[key] = value === true ? "" : value;
    }
    return out;
  }

  const instance = virtualListPrimitive({ count, itemSize, overscan, height, label });
  const binding = createVirtualListBinding(instance.api, instance.options);
  let version = $state(0);
  const unsubscribe = instance.subscribe(() => {
    version += 1;
  });

  $effect(() => {
    instance.update({ count, itemSize, overscan, height, label });
  });

  const rendered = $derived.by(() => {
    version;
    const state = instance.get();
    const rows = [];
    for (let index = state.start; index < state.end; index += 1) {
      const part = instance.part("row", { index });
      if (part !== undefined) rows.push({ index, tag: part.tag, attrs: attrsOf(part) });
    }
    const spacer = instance.part("spacer");
    const empty = instance.part("empty");
    return {
      state,
      root: instance.part("root"),
      rows,
      spacer: spacer === undefined ? undefined : { tag: spacer.tag, attrs: attrsOf(spacer) },
      empty: empty === undefined ? undefined : { tag: empty.tag, attrs: attrsOf(empty) },
    };
  });

  $effect(() => {
    rendered.state;
    binding.measure();
  });

  function rowContent(index: number): unknown {
    if (renderRow === undefined) return `Row ${index}`;
    const content = renderRow(index);
    return Array.isArray(content) ? content.join("") : content;
  }

  function attach(node: HTMLElement): { destroy(): void } {
    binding.attach(node);
    binding.measure();
    return {
      destroy() {
        binding.attach(null);
      },
    };
  }

  onDestroy(() => {
    unsubscribe();
    binding.dispose();
    instance.dispose();
  });
</script>

{#if rendered.root}
  <div use:attach {...attrsOf(rendered.root)}>
    {#each rendered.rows as row (row.index)}
      <div {...row.attrs}>
        <slot name="row" index={row.index}>{rowContent(row.index)}</slot>
      </div>
    {/each}
    {#if rendered.spacer}
      <div {...rendered.spacer.attrs}></div>
    {/if}
    {#if rendered.empty}
      <div {...rendered.empty.attrs}><slot name="empty" /></div>
    {/if}
  </div>
{/if}
