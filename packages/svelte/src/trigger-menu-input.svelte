<script module lang="ts">
  // @stable — follows semver.
  import type { HTMLAttributes, HTMLInputAttributes, HTMLTextareaAttributes } from "svelte/elements";

  type TriggerMenuFieldElement = HTMLInputElement | HTMLTextAreaElement;
  type TriggerMenuFieldBaseAttributes = HTMLAttributes<TriggerMenuFieldElement>;
  type TriggerMenuNativeInputAttributes = Omit<HTMLInputAttributes, keyof TriggerMenuFieldBaseAttributes>;
  type TriggerMenuNativeTextareaAttributes = Pick<HTMLTextareaAttributes, "cols" | "rows" | "wrap">;

  /** Props for `TriggerMenuInput`: the text field the menu reads when the host passes no `editor`. */
  export type TriggerMenuInputProps = TriggerMenuFieldBaseAttributes &
    TriggerMenuNativeInputAttributes &
    TriggerMenuNativeTextareaAttributes & { readonly multiline?: boolean | undefined };
</script>

<script lang="ts">
  import { triggerMenuEditor } from "./trigger-menu-inline.svelte.js";

  let { multiline = false, ...rest }: TriggerMenuInputProps = $props();
  const scope = triggerMenuEditor();
  let element = $state<HTMLInputElement | HTMLTextAreaElement>();
  $effect(() => {
    if (scope === undefined || element === undefined) return;
    scope.input = element;
    return () => {
      if (scope.input === element) scope.input = null;
    };
  });
</script>

<svelte:element this={multiline ? "textarea" : "input"} data-part="input" data-slot="trigger-menu-input" {...rest} bind:this={element}></svelte:element>
