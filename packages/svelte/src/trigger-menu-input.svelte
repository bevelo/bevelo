<script module lang="ts">
  // @stable — follows semver.
  import type { HTMLInputAttributes } from "svelte/elements";

  /** Props for `TriggerMenuInput`: the text field the menu reads when the host passes no `editor`. */
  export type TriggerMenuInputProps = HTMLInputAttributes;
</script>

<script lang="ts">
  import { triggerMenuEditor } from "./trigger-menu-inline.svelte.js";

  let { ...rest }: TriggerMenuInputProps = $props();
  const scope = triggerMenuEditor();
  let element = $state<HTMLInputElement>();
  $effect(() => {
    if (scope === undefined || element === undefined) return;
    scope.input = element;
    return () => {
      scope.input = null;
    };
  });
</script>

<input data-part="input" {...rest} bind:this={element} />
