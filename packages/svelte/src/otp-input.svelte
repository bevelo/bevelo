<script lang="ts">
  // The Svelte adapter for `OtpInput` on the headless path: the primitive owns
  // the cell machine; Svelte owns the cells. A rejected edit is re-asserted
  // back out of the DOM, and the primitive's focusRequest is carried out once
  // the cells exist — `focusRequest` is 0 until a gesture asks, so a mount
  // never steals focus.
  import { otpInputPrimitive } from "@ui-kit/core";
  import { bindPartAction, usePrimitive, partProps } from "./headless.svelte";
  import HiddenInput from "./hidden-input.svelte";

  let {
    value = undefined, defaultValue = undefined, length = 6, groupSize = 0,
    disabled = undefined, readOnly = undefined, label = undefined, name = undefined,
    type = undefined, id = undefined, mask = undefined, autocomplete = undefined, inputMode = undefined,
    oncomplete = undefined, onchange = undefined, onvaluechange = undefined,
    onComplete = undefined, onChange = undefined, onValueChange = undefined,
    ...rest
  }: Record<string, unknown> = $props();

  const handle = usePrimitive(otpInputPrimitive, () => ({
    value, defaultValue, length, groupSize, disabled, readOnly, label, name,
    type, id,
    onComplete: onComplete ?? oncomplete,
    onChange: onChange ?? onchange,
    onValueChange: onValueChange ?? onvaluechange,
  } as never));

  let rootNode = $state<HTMLElement | null>(null);

  // The primitive's request, carried out once the cells exist.
  $effect(() => {
    handle.revision;
    const state = handle.state as { focusRequest?: number; focusIndex?: number };
    if ((state.focusRequest ?? 0) === 0) {
      return;
    }
    const cell = rootNode?.querySelector<HTMLElement>(`[data-index="${state.focusIndex ?? 0}"]`);
    cell?.focus();
  });

  const root = $derived(handle.part("root"));
  const input = $derived(handle.part("input") as never);
  const state = $derived(handle.state as { length?: number; groupSize?: number });
  const count = $derived(state.length ?? (length as number));
  const grouping = $derived(state.groupSize ?? (groupSize as number));
  const indices = $derived(Array.from({ length: count }, (_, index) => index));
  const runs = $derived.by(() => {
    if (grouping > 0 && count > grouping) {
      const list: number[][] = [];
      for (let start = 0; start < count; start += grouping) {
        list.push(indices.slice(start, start + grouping));
      }
      return list;
    }
    return [indices];
  });
</script>

{#snippet cell(index: number)}
  {@const part = handle.part("cell", { index })}
  {#if part}
    <svelte:element this={part.tag} {...partProps(part)}></svelte:element>
  {/if}
{/snippet}

{#if root}
  <svelte:element this={root.tag} bind:this={rootNode} use:bindPartAction={{ handle: handle as never, name: "root", revision: handle.revision }} {...partProps(root, rest)}>
    {#if grouping > 0 && count > grouping}
      {#each runs as run, runIndex ("group-" + runIndex)}
        {#if runIndex > 0}
          {@const separator = handle.part("separator", { index: runIndex })}
          {#if separator}<svelte:element this={separator.tag} {...partProps(separator)}>–</svelte:element>{/if}
        {/if}
        {@const group = handle.part("group", { index: runIndex })}
        {#if group}
          <svelte:element this={group.tag} {...partProps(group)}>
            {#each run as index (index)}
              {@render cell(index)}
            {/each}
          </svelte:element>
        {/if}
      {/each}
    {:else}
      {#each indices as index (index)}
        {@render cell(index)}
      {/each}
    {/if}
    <HiddenInput part={input} handle={handle as never} />
  </svelte:element>
{/if}
