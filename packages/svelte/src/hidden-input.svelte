<script lang="ts">
  // The hidden form carrier as a Svelte element: live `checked` binding (the
  // primitive's state, not the host's), `defaultChecked` stripped, and the
  // primitive's own listeners, above all `change`, bound like any other part's.
  // It is also the input slot's binding attachment point, so slot bindings such
  // as checkbox's indeterminate sync cannot be stranded inside this helper.
  //
  // Internal: not exported from any public subpath.
  import type { PrimitivePart } from "@bevelo/core";
  import { partProps } from "./headless.svelte.js";

  let {
    part,
    extra = undefined,
  }: {
    part: PrimitivePart<{ checked?: boolean; indeterminate?: boolean }> | undefined;
    /** Attributes the wrapper adds that the primitive does not describe, such as `required`. */
    extra?: Readonly<Record<string, unknown>> | undefined;
  } = $props();

  function reassert(event: Event): void {
    const node = event.currentTarget;
    if (!(node instanceof HTMLInputElement) || part === undefined) return;
    const state = part.state ?? {};
    if ("checked" in state) node.checked = state.checked === true;
    if ("indeterminate" in state) node.indeterminate = state.indeterminate === true;
  }

  const inputProps = $derived.by(() => {
    if (part === undefined) return {};
    const merged = partProps(part, { ...extra, onchange: reassert });
    delete merged["defaultChecked"];
    if (part.state !== undefined && "checked" in part.state) {
      merged["checked"] = part.state.checked === true;
    }
    return merged;
  });
</script>

{#if part}
  <svelte:element this={part.tag} {...inputProps}></svelte:element>
{/if}
