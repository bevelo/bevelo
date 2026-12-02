<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { PrimitiveTextareaOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `Textarea`. `value` is bindable. */
  export interface TextareaProps
    extends PrimitiveProps<
      PrimitiveTextareaOptions,
      {
        /** The clear button's mark. */
        clearIcon?: string | Snippet | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Textarea` on the headless path: the primitive and its
  // Core bindings own the value machine, focus restoration, count, and
  // autosize; Svelte owns the elements.
  import { textareaPrimitive } from "@bevelo/core";
  import type { PrimitiveTextareaApi } from "@bevelo/core";
  import { fieldApi } from "./field-api.js";
  import { bindPartAction, usePrimitive, partProps, splitOptions } from "./headless.svelte.js";

  let { value = $bindable(), clearIcon = "×", ...rest }: TextareaProps = $props();

  const split = $derived(splitOptions(textareaPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(textareaPrimitive, () => {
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
  export function api(): PrimitiveTextareaApi & { focus(): void } {
    return fieldApi(handle.api as PrimitiveTextareaApi, () => controlElement);
  }

  const root = $derived(handle.part("root"));
  const control = $derived(handle.part("control"));
  const clear = $derived(handle.part("clear"));
  const clearIconPart = $derived(handle.part("clear-icon"));
  const counter = $derived(handle.part("counter"));
  const counterState = $derived(counter?.state as { text?: string } | undefined);
</script>

{#snippet clearMark()}
  {#if typeof clearIcon === "function"}{@render clearIcon()}{:else}{clearIcon}{/if}
{/snippet}

{#if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>{#if control}<svelte:element this={control.tag} bind:this={controlElement} use:bindPartAction={{ handle, name: "control", revision: handle.revision }} {...partProps(control)}></svelte:element>{/if}{#if clear}<svelte:element this={clear.tag} use:bindPartAction={{ handle, name: "clear", revision: handle.revision }} {...partProps(clear)}>{#if clearIconPart}<svelte:element this={clearIconPart.tag} {...partProps(clearIconPart)}>{@render clearMark()}</svelte:element>{:else}{@render clearMark()}{/if}</svelte:element>{/if}{#if counter}<svelte:element this={counter.tag} {...partProps(counter)}>{counterState?.text ?? ""}</svelte:element>{/if}</svelte:element>
{/if}
