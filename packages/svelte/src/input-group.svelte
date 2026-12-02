<script lang="ts">
  // The Svelte adapter for `InputGroup` on the headless path: composes
  // `inputGroupPrimitive` with `buttonPrimitive` for the optional action button.
  import { buttonPrimitive, isDescriptionList } from "@bevelo/core";
  import { inputGroupPrimitive } from "@bevelo/core/primitives/button";
  import type { Child } from "@bevelo/core";
  import type { Snippet } from "svelte";
  import { onDestroy } from "svelte";
  import { usePrimitive, partProps } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  let {
    addonStart = undefined,
    addonEnd = undefined,
    buttonLabel = undefined,
    buttonDisabled = undefined,
    label = undefined,
    disabled = undefined,
    invalid = undefined,
    onButtonClick = undefined,
    onbuttonclick = undefined,
    children = undefined,
    ...rest
  }: Record<string, unknown> = $props();

  let disposed = false;
  onDestroy(() => {
    disposed = true;
  });

  const _uid = $props.id();
  const handle = usePrimitive(
    inputGroupPrimitive as never,
    () => ({
      addonStart,
      addonEnd,
      buttonLabel,
      buttonDisabled,
      label,
      disabled,
      invalid,
    }),
    _uid,
  );

  const buttonHandle = usePrimitive(
    buttonPrimitive as never,
    () => ({
      disabled: buttonDisabled === true || disabled === true,
      label: buttonLabel,
      contentSlot: false,
      onClick: (event: unknown) => {
        if (disposed) return;
        const handler = (onButtonClick ?? onbuttonclick) as ((ev: Event | undefined) => void) | undefined;
        if (handler === undefined) return;
        handler(typeof Event !== "undefined" && event instanceof Event ? event : undefined);
      },
    }),
    `${_uid}-btn`,
  );

  const described = $derived(isDescriptionList(children) ? (children as readonly Child[]) : undefined);
  const snippet = $derived(typeof children === "function" ? (children as Snippet) : undefined);

  const root = $derived(handle.part("root"));
  const addonStartPart = $derived(handle.part("addon-start"));
  const control = $derived(handle.part("control"));
  const content = $derived(handle.part("content"));
  const addonEndPart = $derived(handle.part("addon-end"));
  const buttonMount = $derived(handle.part("button"));
  const buttonRoot = $derived(buttonHandle.part("root"));
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, rest)}>
    {#if addonStartPart}
      <svelte:element this={addonStartPart.tag} {...partProps(addonStartPart)}>{addonStart ?? ""}</svelte:element>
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
      <svelte:element this={addonEndPart.tag} {...partProps(addonEndPart)}>{addonEnd ?? ""}</svelte:element>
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
