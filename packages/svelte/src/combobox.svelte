<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { ComboboxCompoundApi, ComboboxFilterSpec } from "@bevelo/core";
  import type { ComboboxProps as ComboboxOptionsProps } from "./combobox-options.svelte";
  import type { ComboboxListData } from "./combobox-compound.svelte.js";

  export type { ComboboxOptionState } from "./combobox-options.svelte";

  /** The imperative surface `api()` returns in either form. */
  export type ComboboxApi = ComboboxCompoundApi;

  /**
   * Props for `Combobox`. `value`, `open` and `inputValue` are bindable. With
   * `children` or `items` the combobox is composed from the parts and
   * `multiple`, `maxSelected`, `allowCustomValue`, `defaultQuery`, `readOnly`,
   * `loop` and `onHighlight` apply.
   */
  export type ComboboxProps = Omit<ComboboxOptionsProps, "value" | "defaultValue" | "onChange" | "filter" | "children"> & {
    value?: string | readonly string[] | null | undefined;
    defaultValue?: string | readonly string[] | null | undefined;
    onChange?: ((value: never, details: import("@bevelo/core").ChangeDetails<string>) => void) | undefined;
    filter?: ComboboxFilterSpec | undefined;
    multiple?: boolean | undefined;
    maxSelected?: number | undefined;
    allowCustomValue?: boolean | undefined;
    defaultQuery?: string | undefined;
    readOnly?: boolean | undefined;
    loop?: boolean | undefined;
    items?: ComboboxListData | undefined;
    emptyItems?: ComboboxListData | undefined;
    itemToLabel?: ((value: string) => string) | undefined;
    onHighlight?: ((value: string | undefined, details: { readonly index: number }) => void) | undefined;
    children?: Snippet | undefined;
  };
</script>

<script lang="ts">
  // `Combobox` picks its form once: composed from the host's parts when it has
  // children or `items`, otherwise rendered from `options`.
  import ComboboxCompoundRoot from "./combobox-compound-root.svelte";
  import ComboboxOptions from "./combobox-options.svelte";

  let { value = $bindable(), open = $bindable(), inputValue = $bindable(), ...rest }: ComboboxProps = $props();
  const composed = rest.children !== undefined || rest.items !== undefined;
  let compound: ComboboxCompoundRoot | undefined = $state();
  let options: ComboboxOptions | undefined = $state();

  /** The imperative surface: open, choose, set and read the value, set the query, focus. */
  export function api(): ComboboxApi {
    return (compound?.api() ?? options?.controller()) as unknown as ComboboxApi;
  }
</script>

{#if composed}
  <ComboboxCompoundRoot bind:this={compound} bind:value bind:open bind:inputValue {...(rest as Record<string, unknown>)} />
{:else}
  <ComboboxOptions bind:this={options} bind:value={value as never} bind:open bind:inputValue {...(rest as Record<string, unknown>)} />
{/if}
