<script lang="ts">
  // The hidden form carrier as a Svelte element: live `checked` binding (the
  // primitive's state, not the host's), `defaultChecked` stripped, and
  // `indeterminate` written as a property — it has no attribute. The
  // primitive's own listeners, above all `change`, bind like any other part's:
  // dropping them strands the machine — the box would paint but never answer.
  import type { PrimitivePart } from "@ui-kit/core";
  import { partProps } from "./headless.svelte";

  let { part }: { part: PrimitivePart<{ checked?: boolean; indeterminate?: boolean }> | undefined } = $props();

  const props = $derived.by(() => {
    if (part === undefined) return {};
    const merged = partProps(part);
    delete merged["defaultChecked"];
    merged["checked"] = part.state?.checked === true;
    return merged;
  });

  function indeterminate(node: HTMLElement): { update(next: boolean): void } {
    const write = (next: boolean): void => {
      if (node instanceof HTMLInputElement) {
        node.indeterminate = next;
      }
    };
    write(part?.state?.indeterminate === true);
    return {
      update() {
        write(part?.state?.indeterminate === true);
      },
    };
  }
</script>

{#if part}
  <svelte:element this={part.tag} {...props} use:indeterminate></svelte:element>
{/if}
