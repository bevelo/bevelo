<script module lang="ts">
  // @stable — follows semver.
  import type { PrimitiveLoaderOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `Loader`. */
  export interface LoaderProps extends PrimitiveProps<PrimitiveLoaderOptions, object, HTMLDivElement> {}
</script>

<script lang="ts">
  // The Svelte adapter for `Loader` on the headless path: `loaderPrimitive`
  // owns delay/min-duration timers and state transitions via `bindPartAction`.
  import { loaderPrimitive } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps, splitOptions } from "./headless.svelte.js";

  let { ...rest }: LoaderProps = $props();

  const split = $derived(splitOptions(loaderPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(loaderPrimitive, () => split.options, _uid);

  const labelText = $derived(split.options.label ?? loaderPrimitive.defaults.label ?? "");
  const root = $derived(handle.part("root"));
  const status = $derived(handle.part("status"));
  const spinner = $derived(handle.part("spinner"));
  const words = $derived(handle.part("label"));
</script>

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle, name: "root", revision: handle.revision }} {...partProps(root, split.attrs)}>
    {#if status}
      <svelte:element this={status.tag} {...partProps(status)}>
        {#if spinner}<svelte:element this={spinner.tag} {...partProps(spinner)}></svelte:element>{/if}
        {#if words}<svelte:element this={words.tag} {...partProps(words)}>{labelText}</svelte:element>{/if}
      </svelte:element>
    {/if}
  </svelte:element>
{/if}
