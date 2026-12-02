<script lang="ts">
  // The Svelte adapter for `SegmentedControl` on the headless path: the
  // primitive owns the selection and the arrow-key machine (`directionForKey`
  // injected from @bevelo/dom, the RTL-aware probe); Svelte owns the row. A
  // prevented default on keydown is the machine saying it moved — the probe
  // puts focus on the active segment.
  import { segmentedControlPrimitive } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps } from "./headless.svelte.js";

  let {
    value = undefined, defaultValue = undefined, disabled = undefined,
    orientation = undefined, label = undefined, items = [],
    onchange = undefined, onvaluechange = undefined,
    onChange = undefined, onValueChange = undefined, ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(segmentedControlPrimitive, () => ({
    value, defaultValue: defaultValue ?? "", disabled, orientation, label, items,
    onChange: onChange ?? onchange,
    onValueChange: onValueChange ?? onvaluechange,
  } as never), _uid);

  const root = $derived(handle.part("root"));
  const rows = $derived(items as readonly { value: string; label: string }[]);
</script>

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle: handle as never, name: "root", revision: handle.revision }} {...partProps(root, rest)}>{#each rows as item, index (item.value)}{@const part = handle.part("control-item", { index })}{#if part}<svelte:element this={part.tag} {...partProps(part)}>{item.label}</svelte:element>{/if}{/each}</svelte:element>
{/if}
