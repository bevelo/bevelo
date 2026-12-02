<script lang="ts">
  // The Svelte adapter for `Loader` on the headless path: `loaderPrimitive`
  // owns delay/min-duration timers and state transitions via `bindPartAction`.
  import { loaderPrimitive } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps } from "./headless.svelte.js";

  let {
    loading = false,
    label = undefined,
    delay = undefined,
    minDuration = undefined,
    now = undefined,
    size = undefined,
    schedule = undefined,
    onVisibleChange = undefined,
    onvisiblechange = undefined,
    ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(
    loaderPrimitive,
    () => {
      const options: Record<string, unknown> = { loading: loading === true };
      if (label !== undefined) options["label"] = label;
      if (delay !== undefined) options["delay"] = delay;
      if (minDuration !== undefined) options["minDuration"] = minDuration;
      if (now !== undefined) options["now"] = now;
      if (size !== undefined) options["size"] = size;
      if (schedule !== undefined) options["schedule"] = schedule;
      const visibleHandler = onVisibleChange ?? onvisiblechange;
      if (visibleHandler !== undefined) options["onVisibleChange"] = visibleHandler;
      return options as never;
    },
    _uid,
  );

  const labelText = $derived(
    (label as string | undefined) ?? (loaderPrimitive.defaults.label as string | undefined) ?? "",
  );
  const root = $derived(handle.part("root"));
  const status = $derived(handle.part("status"));
  const spinner = $derived(handle.part("spinner"));
  const words = $derived(handle.part("label"));
</script>

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle: handle as never, name: "root", revision: handle.revision }} {...partProps(root, rest)}>
    {#if status}
      <svelte:element this={status.tag} {...partProps(status)}>
        {#if spinner}<svelte:element this={spinner.tag} {...partProps(spinner)}></svelte:element>{/if}
        {#if words}<svelte:element this={words.tag} {...partProps(words)}>{labelText}</svelte:element>{/if}
      </svelte:element>
    {/if}
  </svelte:element>
{/if}
