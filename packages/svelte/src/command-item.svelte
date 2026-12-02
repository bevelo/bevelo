<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import type { CommandItemState } from "./command-inline.svelte.js";

  /**
   * Props for `CommandItem`: one row. Its value is `value`, else its label; its
   * label is `label`, else the text it first renders.
   */
  export interface CommandItemProps extends Omit<HTMLAttributes<HTMLDivElement>, "children" | "onselect"> {
    value?: string | undefined;
    label?: string | undefined;
    keywords?: readonly string[] | undefined;
    shortcut?: string | undefined;
    /** Pushes this page onto the list's stack when the row is chosen. */
    page?: string | undefined;
    disabled?: boolean | undefined;
    /** Runs when the row is chosen; a returned promise marks the row pending until it settles. */
    onSelect?: ((value: string) => unknown) | undefined;
    children?: Snippet<[CommandItemState]> | undefined;
  }
</script>

<script lang="ts">
  import { onMount } from "svelte";
  import { commandGroups, inlineCommand, provideItem, visibleText } from "./command-inline.svelte.js";

  let {
    value, label, keywords, shortcut = "", page, disabled = false, onSelect, onclick, children, ...rest
  }: CommandItemProps = $props();

  const scope = inlineCommand();
  const groups = commandGroups();
  let pending = $state(false);
  let error = $state<unknown>(undefined);
  let text = $state("");
  const ownLabel = $derived(label ?? (text === "" ? (value ?? "") : text));
  const ownValue = $derived(value ?? ownLabel);

  function choose(): void {
    if (disabled) return;
    if (page !== undefined) scope?.push(page);
    if (onSelect !== undefined) {
      try {
        const result = onSelect(ownValue);
        if (result instanceof Promise) {
          pending = true;
          error = undefined;
          result.then(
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
    }
    scope?.report(ownValue);
  }

  const key = Symbol("item");
  if (scope !== undefined) {
    scope.register(key, () => ({ value: ownValue, label: ownLabel, keywords, disabled, groups, run: choose }));
    onMount(() => () => scope.unregister(key));
  }
  provideItem({ label: () => ownLabel, shortcut: () => shortcut });

  const visible = $derived(scope === undefined || scope.matches({ value: ownValue, label: ownLabel, keywords }));
  const active = $derived(scope?.highlighted === ownValue);
  const itemState: CommandItemState = $derived({ highlighted: active, selected: active, disabled, pending, error });

  // Without a `label`, the row's text is read once from what it first renders,
  // the way a reader would hear it. Reading it on every change would feed a
  // row's own state text (a spinner's label, a `<CommandItemText>` that renders
  // the label) back into its label.
  let element = $state<HTMLDivElement>();
  onMount(() => {
    if (label === undefined && element !== undefined) text = visibleText(element);
  });
</script>

{#if visible}
  <div
    bind:this={element}
    role="option"
    tabindex="-1"
    data-part="option"
    data-value={ownValue}
    aria-selected={active ? "true" : "false"}
    data-active={active ? "" : undefined}
    data-highlighted={active ? "" : undefined}
    data-pending={pending ? "" : undefined}
    aria-disabled={disabled ? "true" : undefined}
    data-disabled={disabled ? "" : undefined}
    {...rest}
    onpointermove={() => {
      if (scope !== undefined && !disabled && !active) scope.highlight(ownValue);
    }}
    onclick={(event) => {
      choose();
      onclick?.(event);
    }}
  >{#if children}{@render children(itemState)}{/if}</div>
{/if}
