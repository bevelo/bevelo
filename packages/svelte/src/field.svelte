<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { Child, PrimitiveFieldOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /**
   * The attributes that wire a host's control to the field: spread them on the
   * control (`<input {...control} />`) so the caption's `for`, the messages'
   * ids and the field's state reach it.
   */
  export interface FieldControl {
    readonly id: string;
    readonly "aria-describedby": string | undefined;
    readonly "aria-invalid": "true" | undefined;
    readonly disabled: true | undefined;
    readonly required: true | undefined;
    readonly "data-slot": "field-control";
    readonly "data-part": "control";
  }

  /** Props for `Field`. */
  export interface FieldProps
    extends PrimitiveProps<
      PrimitiveFieldOptions,
      {
        /** The control the field captions: a snippet, which receives the control's wiring, or a description list. */
        children?: Snippet<[FieldControl]> | readonly Child[] | undefined;
        /** The mark after a required field's label. */
        requiredMarker?: string | Snippet | undefined;
        /** The caption's content in place of the `label` text. */
        labelContent?: Snippet | undefined;
        /** The hint's content in place of the `hint` text. */
        hintContent?: Snippet | undefined;
        /** The error message's content in place of the `error` text. */
        errorContent?: Snippet | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Field` on the headless path: the primitive owns
  // the wiring between label, control, hint and error; Svelte owns the layout.
  // The set variant frames grouped controls; the plain variant captions one.
  // The `children` snippet receives the control's wiring, the counterpart of
  // React's `FieldControl`.
  import { fieldPrimitive } from "@bevelo/core";
  import type { PrimitiveFieldApi } from "@bevelo/core";
  import { usePrimitive, partProps, setField, splitOptions } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  let {
    children,
    requiredMarker = "*",
    labelContent: labelSnippet,
    hintContent,
    errorContent,
    ...rest
  }: FieldProps = $props();

  const split = $derived(splitOptions(fieldPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(fieldPrimitive, () => split.options, _uid);
  setField(handle);

  /** The field's ids: the control's id, the caption's id and what describes the control. */
  export function api(): PrimitiveFieldApi {
    return handle.api as unknown as PrimitiveFieldApi;
  }

  interface FieldState {
    label: string;
    hint: string;
    error: string;
    required?: boolean;
    disabled?: boolean;
    invalid?: boolean;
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

  const control = $derived.by((): FieldControl => {
    const current = state;
    const ids = api();
    return {
      id: ids.controlId(),
      "aria-describedby": ids.describedBy() || undefined,
      "aria-invalid": current.invalid === true ? "true" : undefined,
      disabled: current.disabled === true ? true : undefined,
      required: current.required === true ? true : undefined,
      "data-slot": "field-control",
      "data-part": "control",
    };
  });

  const itemList = $derived(
    Array.isArray(split.options.items) ? (split.options.items as readonly Child[]) : undefined,
  );
</script>

{#snippet labelContent()}
  {#if labelSnippet}{@render labelSnippet()}{:else}{state.label}{/if}{#if state.required === true}<span aria-hidden="true" data-required-marker="">{#if typeof requiredMarker === "function"}{@render requiredMarker()}{:else}{requiredMarker}{/if}</span>{/if}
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
      {#if (shown(state, state.label) || labelSnippet) && labelPart}<svelte:element this={labelPart.tag} {...partProps(labelPart)}>{@render labelContent()}</svelte:element>{/if}
      {#if Array.isArray(children)}{#each children as child}<Describe node={child} />{/each}{:else if typeof children === "function"}{@render children(control)}{/if}
      {#if (shown(state, state.hint) || hintContent) && description}<svelte:element this={description.tag} {...partProps(description)}>{#if hintContent}{@render hintContent()}{:else}{state.hint}{/if}</svelte:element>{/if}
      {#if (shown(state, state.error) || errorContent) && errorPart}<svelte:element this={errorPart.tag} {...partProps(errorPart)}>{#if errorContent}{@render errorContent()}{:else}{state.error}{/if}</svelte:element>{/if}
    {/if}
  </svelte:element>
{/if}
