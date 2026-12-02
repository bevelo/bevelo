<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { Child, PrimitiveFieldOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `Field`. */
  export interface FieldProps
    extends PrimitiveProps<
      PrimitiveFieldOptions,
      {
        /** The control the field captions: a snippet or a description list. */
        children?: Snippet | readonly Child[] | undefined;
        /** The mark after a required field's label. */
        requiredMarker?: string | Snippet | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Field` on the headless path: the primitive owns
  // the wiring between label, control, hint and error; Svelte owns the layout.
  // The set variant frames grouped controls; the plain variant captions one.
  import { fieldPrimitive } from "@bevelo/core";
  import { usePrimitive, partProps, splitOptions } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  let { children, requiredMarker = "*", ...rest }: FieldProps = $props();

  const split = $derived(splitOptions(fieldPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(fieldPrimitive, () => split.options, _uid);

  interface FieldState {
    label: string;
    hint: string;
    error: string;
    required?: boolean;
    set?: boolean;
    composed?: boolean;
  }

  const state = $derived(handle.state as unknown as FieldState);

  /** Whether a part's element belongs in the whole component's markup. */
  function shown(st: FieldState, text: string): boolean {
    return st.composed === true || text !== "";
  }

  const root = $derived(handle.part("root"));
  const labelPart = $derived(handle.part("label"));
  const description = $derived(handle.part("description"));
  const errorPart = $derived(handle.part("error"));
  const legend = $derived(handle.part("legend"));
  const group = $derived(handle.part("group"));
  const setPart = $derived(handle.part("set"));

  const itemList = $derived(
    Array.isArray(split.options.items) ? (split.options.items as readonly Child[]) : undefined,
  );
</script>

{#snippet labelContent()}
  {state.label}{#if state.required === true}<span aria-hidden="true" data-required-marker="">{#if typeof requiredMarker === "function"}{@render requiredMarker()}{:else}{requiredMarker}{/if}</span>{/if}
{/snippet}

{#if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>
    {#if state.set === true}
      {#if setPart}
        <svelte:element this={setPart.tag} {...partProps(setPart)}>
          {#if legend}<svelte:element this={legend.tag} {...partProps(legend)}>{state.label}</svelte:element>{/if}
          {#if group}
            <svelte:element this={group.tag} {...partProps(group)}>
              {#if itemList}{#each itemList as child}<Describe node={child} />{/each}{/if}
            </svelte:element>
          {/if}
          {#if shown(state, state.hint) && description}<svelte:element this={description.tag} {...partProps(description)}>{state.hint}</svelte:element>{/if}
          {#if shown(state, state.error) && errorPart}<svelte:element this={errorPart.tag} {...partProps(errorPart)}>{state.error}</svelte:element>{/if}
        </svelte:element>
      {/if}
    {:else}
      {#if shown(state, state.label) && labelPart}<svelte:element this={labelPart.tag} {...partProps(labelPart)}>{@render labelContent()}</svelte:element>{/if}
      {#if Array.isArray(children)}{#each children as child}<Describe node={child} />{/each}{:else if typeof children === "function"}{@render children()}{/if}
      {#if shown(state, state.hint) && description}<svelte:element this={description.tag} {...partProps(description)}>{state.hint}</svelte:element>{/if}
      {#if shown(state, state.error) && errorPart}<svelte:element this={errorPart.tag} {...partProps(errorPart)}>{state.error}</svelte:element>{/if}
    {/if}
  </svelte:element>
{/if}
