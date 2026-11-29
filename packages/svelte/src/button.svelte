<script lang="ts">
  // The Svelte adapter for `Button` on the headless path: the primitive owns
  // the press machine, the attributes and the parts; Svelte owns every element.
  //
  // A host's `onclick`/`onPress` arrives in props (Svelte treats `onX` props as
  // ordinary values), so the wrapper lifts them into the primitive's options —
  // the kernel's own alias resolution feeds either name to the one machine, and
  // the handler receives the press details rather than a raw DOM event.
  import { buttonPrimitive } from "@ui-kit/core";
  import type { Child } from "@ui-kit/core";
  import { usePrimitive, partProps } from "./headless.svelte";
  import Describe from "./describe.svelte";

  /** Whether a value is the description channel rather than a snippet. */
  function isDescriptionList(value: unknown): value is readonly Child[] {
    return (
      Array.isArray(value) &&
      value.every(
        (child) =>
          child === null ||
          child === undefined ||
          child === false ||
          typeof child === "string" ||
          typeof child === "number" ||
          (typeof child === "object" && "tag" in (child as Record<string, unknown>)),
      )
    );
  }

  let {
    label = "",
    disabled = false,
    focusableWhenDisabled = undefined,
    type = undefined,
    variant = undefined,
    children = undefined,
    onclick = undefined,
    onpress = undefined,
    onClick = undefined,
    onPress = undefined,
    ...rest
  }: {
    label?: string;
    disabled?: boolean;
    focusableWhenDisabled?: boolean;
    type?: string;
    variant?: string;
    children?: import("svelte").Snippet | readonly Child[];
    onclick?: unknown;
    onpress?: unknown;
    onClick?: unknown;
    onPress?: unknown;
    [key: string]: unknown;
  } = $props();

  const handle = usePrimitive(buttonPrimitive, () => ({
    disabled,
    focusableWhenDisabled,
    type,
    variant,
    label,
    // The kernel wraps neither; it calls the handler with the press details.
    onClick: onClick ?? onclick,
    onPress: onPress ?? onpress,
  }));

  const root = $derived(handle.part("root"));
  const content = $derived(handle.part("content"));
  // The children prop is the description channel when it is a Child list, a
  // content snippet otherwise; the description wins over the label, as the
  // component documents.
  const description = $derived(isDescriptionList(children) ? children : undefined);
  const snippet = $derived(typeof children === "function" ? children : undefined);

  // Listeners the machine owns must not also bind as native listeners; the rest
  // of the host props spread onto the root element.
  const host = $derived.by(() => {
    const out: Record<string, unknown> = { ...rest };
    return out;
  });
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, host)}>
    {#if content}<svelte:element this={content.tag} {...partProps(content)}>{#if snippet}{@render snippet()}{/if}</svelte:element>{/if}{#if description}{#each description as child}<Describe node={child} />{/each}{:else if label !== ""}{label}{/if}
  </svelte:element>
{/if}
