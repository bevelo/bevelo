<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { PrimitiveInputOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `Input`. `value` is bindable. */
  export interface InputProps
    extends PrimitiveProps<
      PrimitiveInputOptions,
      {
        /** The clear button's mark. */
        clearIcon?: string | Snippet | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Input` on the headless path: the primitive and its
  // Core bindings own the value machine, focus restoration, and keyboard
  // contract; Svelte owns the elements.
  import { inputPrimitive } from "@bevelo/core";
  import type { PrimitiveInputApi } from "@bevelo/core";
  import { fieldApi } from "./field-api.js";
  import { bindPartAction, usePrimitive, partProps, splitOptions } from "./headless.svelte.js";

  let { value = $bindable(), clearIcon = "×", ...rest }: InputProps = $props();

  const split = $derived(splitOptions(inputPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(inputPrimitive, () => {
    const report = split.options.onChange;
    return {
      ...split.options,
      value,
      onChange: (next: string) => {
        value = next;
        report?.(next);
      },
    };
  }, _uid);

  let controlElement = $state<HTMLElement | undefined>();

  /** The primitive's api plus `focus`; `clear` puts focus back in the field. */
  export function api(): PrimitiveInputApi & { focus(): void } {
    return fieldApi(handle.api as PrimitiveInputApi, () => controlElement);
  }

  const root = $derived(handle.part("root"));
  const control = $derived(handle.part("control"));
  const clear = $derived(handle.part("clear"));
  const clearIconPart = $derived(handle.part("clear-icon"));
</script>

{#snippet clearMark()}
  {#if typeof clearIcon === "function"}{@render clearIcon()}{:else}{clearIcon}{/if}
{/snippet}

{#if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>{#if control}<svelte:element this={control.tag} bind:this={controlElement} use:bindPartAction={{ handle, name: "control", revision: handle.revision }} {...partProps(control)}></svelte:element>{/if}{#if clear}<svelte:element this={clear.tag} use:bindPartAction={{ handle, name: "clear", revision: handle.revision }} {...partProps(clear)}>{#if clearIconPart}<svelte:element this={clearIconPart.tag} {...partProps(clearIconPart)}>{@render clearMark()}</svelte:element>{:else}{@render clearMark()}{/if}</svelte:element>{/if}</svelte:element>
{/if}
