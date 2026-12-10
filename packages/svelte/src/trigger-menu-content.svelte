<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";

  /** Props for `TriggerMenuContent`: the panel, in the page only while the menu is open. */
  export interface TriggerMenuContentProps extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
    /** Keeps the content in the page while the menu is closed. */
    keepMounted?: boolean | undefined;
    children?: Snippet | undefined;
  }
</script>

<script lang="ts">
  import { triggerMenuEditor } from "./trigger-menu-inline.svelte.js";

  let { keepMounted = false, children, onpointerdown, ...rest }: TriggerMenuContentProps = $props();
  const scope = triggerMenuEditor();
  const shown = $derived(scope === undefined || scope.open || keepMounted);
  let element = $state<HTMLDivElement>();
  $effect(() => {
    if (scope === undefined || element === undefined) return;
    scope.panel = element;
    return () => {
      if (scope.panel === element) scope.panel = null;
    };
  });
</script>

{#if shown}
  <div
    data-slot="content"
    id={scope === undefined ? undefined : `${scope.id}-content`}
    onpointerdown={(event) => {
      event.preventDefault();
      onpointerdown?.(event);
    }}
    {...rest}
    bind:this={element}
  >{#if children}{@render children()}{/if}</div>
{/if}
