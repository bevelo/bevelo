<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";

  /** Props for `CommandShortcut`: the row's `shortcut`, hidden from assistive technology. */
  export interface CommandShortcutProps extends Omit<HTMLAttributes<HTMLSpanElement>, "children"> {
    children?: Snippet<[{ readonly text: string }]> | undefined;
  }
</script>

<script lang="ts">
  import { commandItem } from "./command-inline.svelte.js";

  let { children, ...rest }: CommandShortcutProps = $props();
  const item = commandItem();
  const text = $derived(item?.shortcut() ?? "");
</script>

<span data-part="option-shortcut" aria-hidden="true" {...rest}>{#if children}{@render children({ text })}{:else}{text}{/if}</span>
