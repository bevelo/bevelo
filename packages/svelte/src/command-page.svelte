<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";

  /**
   * Props for `CommandPage`: rows for one page of the stack. `value` names the
   * page; a page without a value is the root, shown while the stack is empty.
   */
  export interface CommandPageProps {
    value?: string | undefined;
    id?: string | undefined;
    children?: Snippet | undefined;
  }
</script>

<script lang="ts">
  import { inlineCommand } from "./command-inline.svelte.js";

  let { value, id, children }: CommandPageProps = $props();
  const scope = inlineCommand();
  const shown = $derived(scope === undefined || scope.page === (id ?? value));
</script>

{#if shown && children}{@render children()}{/if}
