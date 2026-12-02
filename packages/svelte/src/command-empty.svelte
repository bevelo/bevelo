<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import type { CommandListState } from "./command-inline.svelte.js";

  /**
   * Props for `CommandEmpty`: shown while no row matches. Its snippet receives
   * the list's state; set `when` to decide visibility from the state instead
   * (`when={(state) => state.empty && !state.loading}`).
   */
  export interface CommandEmptyProps extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
    children?: Snippet<[CommandListState]> | undefined;
    when?: ((state: CommandListState) => boolean) | undefined;
  }
</script>

<script lang="ts">
  import { inlineCommand } from "./command-inline.svelte.js";

  let { children, when, ...rest }: CommandEmptyProps = $props();
  const scope = inlineCommand();
  const state = $derived(scope?.state ?? { empty: true, loading: false, count: 0, query: "", status: "idle" });
  const shown = $derived(when === undefined ? state.empty : when(state));
</script>

{#if shown}
  <div data-part="empty" {...rest}>{#if children}{@render children(state)}{/if}</div>
{/if}
