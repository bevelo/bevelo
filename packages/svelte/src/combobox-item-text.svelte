<script module lang="ts">
  // @stable — follows semver.
</script>

<script lang="ts">
  // The row's label; the snippet receives the label split around the typed query.
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import { comboboxMatchSegments } from "@bevelo/core";
  import type { ComboboxMatchSegment } from "@bevelo/core";
  import { getComboboxScope, getItemScope } from "./combobox-compound.svelte.js";

  let {
    children,
    ...rest
  }: Omit<HTMLAttributes<HTMLSpanElement>, "children"> & {
    children?: Snippet<[{ readonly segments: readonly ComboboxMatchSegment[] }]> | undefined;
  } = $props();
  const scope = getComboboxScope();
  const item = getItemScope();
  const label = $derived.by(() => {
    scope?.track();
    return item?.label() ?? "";
  });
  const segments = $derived.by(() => {
    scope?.track();
    return comboboxMatchSegments(label, scope?.compound.query() ?? "");
  });
</script>

<span data-part="label" {...rest}>{#if children}{@render children({ segments })}{:else}{label}{/if}</span>
