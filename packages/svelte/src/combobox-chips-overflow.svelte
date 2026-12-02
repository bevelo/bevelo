<script module lang="ts">
  // @stable — follows semver.
</script>

<script lang="ts">
  // A count of chips the host chose not to draw; the snippet receives `{ count, labels }`.
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import { getComboboxScope } from "./combobox-compound.svelte.js";

  let {
    count,
    children,
    ...rest
  }: Omit<HTMLAttributes<HTMLSpanElement>, "children"> & {
    count?: number | undefined;
    children?: Snippet<[{ readonly count: number; readonly labels: readonly string[] }]> | undefined;
  } = $props();
  const scope = getComboboxScope();
  const view = $derived.by(() => {
    scope?.track();
    const labels = scope?.compound.labels() ?? [];
    return { count: count ?? labels.length, labels };
  });
</script>

<span data-part="chips-overflow" {...rest}>{@render children?.(view)}</span>
