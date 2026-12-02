<script lang="ts">
  // The Svelte adapter for `TimeInput` on the headless path: the primitive owns
  // the segment machines; Svelte owns the elements — one field, or hour,
  // separator, minute.
  import { timeInputPrimitive } from "@bevelo/core";
  import { usePrimitive, partProps } from "./headless.svelte.js";

  let {
    value = undefined, defaultValue = undefined, minuteStep = undefined,
    disabled = undefined, readOnly = undefined, label = undefined,
    hour12 = undefined, singleField = undefined,
    onchange = undefined, onvaluechange = undefined,
    onChange = undefined, onValueChange = undefined, ...rest
  }: Record<string, unknown> = $props();

  const optionsOf = () => ({
    value, defaultValue, minuteStep, disabled, readOnly, label, hour12, singleField,
    onChange: onChange ?? onchange,
    onValueChange: onValueChange ?? onvaluechange,
  } as never);
  const _uid = $props.id();
  const handle = usePrimitive(timeInputPrimitive, optionsOf, _uid);

  // A controlled time the host refused must show the host's value again. The
  // primitive keeps the typed text so invalid intermediate edits can exist, so
  // the adapter re-syncs the controlled options after input/blur gestures. The
  // chained listener must run after the primitive's own listener, not through
  // partProps' host-first merge.
  function restoreControlled(): void {
    if (value === undefined) return;
    handle.instance.update(optionsOf());
  }

  function afterPrimitive(part: Parameters<typeof partProps>[0]): Record<string, unknown> {
    const props = partProps(part);
    for (const key of ["oninput", "onblur"] as const) {
      const primitiveListener = props[key];
      props[key] = (event: Event) => {
        if (typeof primitiveListener === "function") primitiveListener(event);
        restoreControlled();
        if (value !== undefined && event.currentTarget instanceof HTMLInputElement) {
          const text = (part?.state as { text?: unknown } | undefined)?.text;
          if (typeof text === "string") event.currentTarget.value = text;
        }
      };
    }
    return props;
  }

  const root = $derived(handle.part("root"));
  const state = $derived(handle.state as { singleField?: boolean });
  const input = $derived(handle.part("input"));
  const hour = $derived(handle.part("input-segment", { index: 0 }));
  const minute = $derived(handle.part("input-segment", { index: 1 }));
  const separator = $derived(handle.part("separator"));
</script>

{#if root}
  {#if state.singleField === true}
    <svelte:element this={root.tag} {...partProps(root, rest)}>{#if input}<svelte:element this={input.tag} {...afterPrimitive(input)}></svelte:element>{/if}</svelte:element>
  {:else}
    <svelte:element this={root.tag} {...partProps(root, rest)}>{#if hour}<svelte:element this={hour.tag} {...afterPrimitive(hour)}></svelte:element>{/if}{#if separator}<svelte:element this={separator.tag} {...partProps(separator)}>:</svelte:element>{/if}{#if minute}<svelte:element this={minute.tag} {...afterPrimitive(minute)}></svelte:element>{/if}</svelte:element>
  {/if}
{/if}
