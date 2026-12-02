<script module lang="ts">
  import type { Snippet } from "svelte";
  import type { Child, PrimitiveInputGroupOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `InputGroup`. */
  export interface InputGroupProps
    extends PrimitiveProps<
      PrimitiveInputGroupOptions,
      {
        /** The control inside the group: a snippet or a description list. */
        children?: Snippet | readonly Child[] | undefined;
        /** The trailing button was pressed. */
        onButtonClick?: ((event: Event | undefined) => void) | undefined;
        /** Svelte's lowercase spelling of `onButtonClick`. */
        onbuttonclick?: ((event: Event | undefined) => void) | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `InputGroup` on the headless path: composes
  // `inputGroupPrimitive` with `buttonPrimitive` for the optional action button.
  import { buttonPrimitive, isDescriptionList } from "@bevelo/core";
  import { inputGroupPrimitive } from "@bevelo/core/primitives/button";
  import { onDestroy } from "svelte";
  import { usePrimitive, partProps, splitOptions } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  let { onButtonClick, onbuttonclick, children, ...rest }: InputGroupProps = $props();

  let disposed = false;
  onDestroy(() => {
    disposed = true;
  });

  const split = $derived(splitOptions(inputGroupPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(inputGroupPrimitive, () => split.options, _uid);

  const buttonHandle = usePrimitive(
    buttonPrimitive,
    () => ({
      disabled: split.options.buttonDisabled === true || split.options.disabled === true,
      label: split.options.buttonLabel,
      contentSlot: false,
      onClick: (event: unknown) => {
        if (disposed) return;
        const handler = onButtonClick ?? onbuttonclick;
        if (handler === undefined) return;
        handler(typeof Event !== "undefined" && event instanceof Event ? event : undefined);
      },
    }),
    `${_uid}-btn`,
  );

  const described = $derived(isDescriptionList(children) ? (children as readonly Child[]) : undefined);
  const snippet = $derived(typeof children === "function" ? children : undefined);
  const buttonLabel = $derived(split.options.buttonLabel);

  const root = $derived(handle.part("root"));
  const addonStartPart = $derived(handle.part("addon-start"));
  const control = $derived(handle.part("control"));
  const content = $derived(handle.part("content"));
  const addonEndPart = $derived(handle.part("addon-end"));
  const buttonMount = $derived(handle.part("button"));
  const buttonRoot = $derived(buttonHandle.part("root"));
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>
    {#if addonStartPart}
      <svelte:element this={addonStartPart.tag} {...partProps(addonStartPart)}>{split.options.addonStart ?? ""}</svelte:element>
    {/if}
    {#if control}
      <svelte:element this={control.tag} {...partProps(control)}>
        {#if content}
          <svelte:element this={content.tag} {...partProps(content)}>
            {#if snippet}{@render snippet()}{/if}
          </svelte:element>
        {/if}
        {#if described}
          {#each described as child}<Describe node={child} />{/each}
        {/if}
      </svelte:element>
    {/if}
    {#if addonEndPart}
      <svelte:element this={addonEndPart.tag} {...partProps(addonEndPart)}>{split.options.addonEnd ?? ""}</svelte:element>
    {/if}
    {#if buttonMount}
      <svelte:element this={buttonMount.tag} {...partProps(buttonMount)}>
        {#if buttonRoot}
          <svelte:element this={buttonRoot.tag} {...partProps(buttonRoot)}>
            {#if buttonLabel !== undefined && buttonLabel !== ""}{buttonLabel}{/if}
          </svelte:element>
        {/if}
      </svelte:element>
    {/if}
  </svelte:element>
{/if}
