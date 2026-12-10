<script module lang="ts">
  // Internal: `TriggerMenu` renders this in its editor mode.
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import type { TriggerMenuEditorOptions } from "./trigger-menu-inline.svelte.js";

  /** Props for the editor mode's wrapper. */
  export interface TriggerMenuEditorProps
    extends TriggerMenuEditorOptions,
      Omit<HTMLAttributes<HTMLDivElement>, "children" | "onselect"> {
    children?: Snippet | undefined;
  }
</script>

<script lang="ts">
  import { onDestroy } from "svelte";
  import { TriggerMenuEditorScope, provideTriggerMenuEditor } from "./trigger-menu-inline.svelte.js";
  import type { TriggerMenuApi } from "./trigger-menu-inline.svelte.js";

  let {
    open,
    editor,
    triggers,
    autoHighlight,
    onSelect,
    onQueryChange,
    onOpenChange,
    children,
    ...rest
  }: TriggerMenuEditorProps = $props();

  const uid = $props.id();
  const scope = new TriggerMenuEditorScope(
    () => ({ open, editor, triggers, autoHighlight, onSelect, onQueryChange, onOpenChange }),
    `bevelo-trigger-menu-${uid.replace(/[^A-Za-z0-9_-]/gu, "")}`,
  );
  provideTriggerMenuEditor(scope);

  $effect(() => scope.attach());
  $effect(() => scope.fixedAria());
  $effect(() => scope.liveAria());
  $effect(() => {
    scope.syncPanel();
  });
  onDestroy(() => scope.dispose());

  /** The editor mode's api: open state, focus and insert. */
  export function api(): TriggerMenuApi {
    return scope.api;
  }
</script>

<div data-slot="trigger-menu" {...rest}>{#if children}{@render children()}{/if}</div>
