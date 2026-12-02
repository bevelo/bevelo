<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";

  /**
   * Props for `TriggerMenuItem`: one item. Choosing it writes `label` (else
   * `value`) over the trigger and its query, closes the menu and reports
   * `onSelect` on the menu; its own `onSelect` runs first with an `insert`.
   */
  export interface TriggerMenuItemProps extends Omit<HTMLAttributes<HTMLDivElement>, "children" | "onselect"> {
    value?: string | undefined;
    label?: string | undefined;
    disabled?: boolean | undefined;
    onSelect?: ((value: string, details: { readonly insert: (text: string) => void }) => void) | undefined;
    children?: Snippet | undefined;
  }
</script>

<script lang="ts">
  import { triggerMenuEditor } from "./trigger-menu-inline.svelte.js";

  let { value = "", label, disabled = false, onSelect, onclick, children, ...rest }: TriggerMenuItemProps = $props();
  const scope = triggerMenuEditor();
</script>

<div
  role="option"
  data-part="option"
  aria-disabled={disabled ? "true" : undefined}
  data-disabled={disabled ? "" : undefined}
  {...rest}
  onclick={(event) => {
    if (!disabled) {
      onSelect?.(value, { insert: scope?.insert ?? (() => {}) });
      scope?.choose(value, label);
    }
    onclick?.(event);
  }}
>{#if children}{@render children()}{/if}</div>
