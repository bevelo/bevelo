<script module lang="ts">
  // @stable — follows semver.
</script>

<script lang="ts">
  // A row offering the typed text; a promise from `onCreate` marks it pending until it settles.
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import { chain, getComboboxScope } from "./combobox-compound.svelte.js";
  import type { ComboboxCreateState } from "./combobox-compound.svelte.js";

  let {
    minLength = 1,
    onCreate,
    children,
    ...rest
  }: Omit<HTMLAttributes<HTMLDivElement>, "children"> & {
    minLength?: number | undefined;
    onCreate?: ((query: string) => unknown) | undefined;
    children?: Snippet<[ComboboxCreateState]> | undefined;
  } = $props();
  const scope = getComboboxScope();
  let pending = $state(false);
  let error: unknown = $state(undefined);
  const query = $derived.by(() => {
    scope?.track();
    return scope?.compound.query().trim() ?? "";
  });
  const create = (): void => {
    try {
      const result = onCreate?.(query);
      if (result !== null && typeof result === "object" && typeof (result as Promise<unknown>).then === "function") {
        pending = true;
        error = undefined;
        (result as Promise<unknown>).then(
          () => {
            pending = false;
          },
          (reason: unknown) => {
            pending = false;
            error = reason;
          },
        );
      }
    } catch (reason) {
      error = reason;
    }
  };
</script>

{#if scope === undefined || query.length >= minLength}
  <div
    role="option"
    aria-selected="false"
    aria-busy={pending ? "true" : undefined}
    data-part="create"
    {...rest}
    onclick={(event) => {
      create();
      chain(rest.onclick, event);
    }}
  >{@render children?.({ query, pending, error })}</div>
{/if}
