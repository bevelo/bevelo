<script lang="ts">
  // The hidden form carrier as a Svelte element: live `checked` binding (the
  // primitive's state, not the host's), `defaultChecked` stripped, and the
  // primitive's own listeners, above all `change`, bound like any other part's.
  // It is also the input slot's binding attachment point, so slot bindings such
  // as checkbox's indeterminate sync cannot be stranded inside this helper.
  import type { PrimitivePart, PartAddress } from "@bevelo/core";
  import { bindPartAction, partProps } from "./headless.svelte.js";
  import type { PrimitiveHandle } from "./headless.svelte.js";

  let {
    part,
    handle,
    name = "input",
    address = undefined,
  }: {
    part: PrimitivePart<{ checked?: boolean; indeterminate?: boolean }> | undefined;
    handle: PrimitiveHandle<unknown>;
    name?: string;
    address?: PartAddress;
  } = $props();

  function reassert(event: Event): void {
    const node = event.currentTarget;
    if (!(node instanceof HTMLInputElement) || part === undefined) return;
    const state = part.state ?? {};
    if ("checked" in state) node.checked = state.checked === true;
    if ("indeterminate" in state) node.indeterminate = state.indeterminate === true;
  }

  const props = $derived.by(() => {
    if (part === undefined) return {};
    const merged = partProps(part, { onchange: reassert });
    delete merged["defaultChecked"];
    if (part.state !== undefined && "checked" in part.state) {
      merged["checked"] = part.state.checked === true;
    }
    return merged;
  });
</script>

{#if part}
  <svelte:element this={part.tag} use:bindPartAction={{ handle: handle as never, name, address, revision: handle.revision }} {...props}></svelte:element>
{/if}
