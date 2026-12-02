<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { Child, PrimitiveButtonOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `Button`. */
  export interface ButtonProps
    extends PrimitiveProps<
      PrimitiveButtonOptions,
      {
        /** Content inside the content part (a snippet), or a description list that replaces the label. */
        children?: Snippet | readonly Child[] | undefined;
      },
      HTMLButtonElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Button` on the headless path: the primitive owns
  // the press machine, the attributes and the parts; Svelte owns every element.
  // `onClick` receives the press details rather than a raw DOM event.
  import { buttonPrimitive, isDescriptionList } from "@bevelo/core";
  import { usePrimitive, partProps, splitOptions } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  let { children, ...rest }: ButtonProps = $props();

  const split = $derived(splitOptions(buttonPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(buttonPrimitive, () => split.options, _uid);

  const root = $derived(handle.part("root"));
  const content = $derived(handle.part("content"));
  const label = $derived(split.options.label ?? "");
  // A description list replaces the label; a snippet fills the content part.
  const description = $derived(isDescriptionList(children) ? children : undefined);
  const snippet = $derived(typeof children === "function" ? children : undefined);
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>
    {#if content}<svelte:element this={content.tag} {...partProps(content)}>{#if snippet}{@render snippet()}{/if}</svelte:element>{/if}{#if !content && snippet && !description}{@render snippet()}{:else if description}{#each description as child}<Describe node={child} />{/each}{:else if label !== ""}{label}{/if}
  </svelte:element>
{/if}
