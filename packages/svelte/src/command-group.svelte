<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";

  /** Props for `CommandGroup`: a titled set of rows. */
  export interface CommandGroupProps extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
    label?: string | undefined;
    heading?: string | undefined;
    children?: Snippet | undefined;
  }
</script>

<script lang="ts">
  // The group hides rather than unmounts while a query leaves none of its rows
  // matching: its rows stay registered, so it comes back when a later query
  // matches one of them.
  import { inlineCommand, provideGroup } from "./command-inline.svelte.js";

  let { label, heading, children, ...rest }: CommandGroupProps = $props();
  const scope = inlineCommand();
  const id = Symbol("group");
  provideGroup(id);
  const hidden = $derived(scope !== undefined && scope.query !== "" && !scope.groupMatches(id));
  const title = $derived(label ?? heading);
</script>

<div role="group" data-part="group" {...rest} {hidden}>
  {#if title !== undefined}<div data-part="group-label">{title}</div>{/if}
  {#if children}{@render children()}{/if}
</div>
