<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";

  /**
   * Props for `TriggerMenuItem`: one item. Choosing it writes it over the
   * trigger and its query, closes the menu and reports `onSelect` on the menu;
   * its own `onSelect` runs first with an `insert`.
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
  import { triggerMenuEditor, triggerMenuIdPart } from "./trigger-menu-inline.svelte.js";

  let {
    value = "",
    label: _label,
    disabled = false,
    onSelect,
    onclick,
    onpointermove,
    children,
    ...rest
  }: TriggerMenuItemProps = $props();
  const scope = triggerMenuEditor();
  const highlighted = $derived(scope !== undefined && scope.state.highlighted === value);
</script>

<div
  role="option"
  data-part="option"
  id={scope === undefined ? undefined : `${scope.id}-option-${triggerMenuIdPart(value)}`}
  aria-selected={highlighted ? "true" : "false"}
  aria-disabled={disabled ? "true" : undefined}
  data-disabled={disabled ? "" : undefined}
  data-highlighted={highlighted ? "" : undefined}
  {...rest}
  onpointermove={(event) => {
    if (!disabled) scope?.session.highlight(value);
    onpointermove?.(event);
  }}
  onclick={(event) => {
    if (!disabled) {
      onSelect?.(value, { insert: (text: string) => scope?.session.insert(text) });
      scope?.session.choose(value, event);
    }
    onclick?.(event);
  }}
>{#if children}{@render children()}{/if}</div>
