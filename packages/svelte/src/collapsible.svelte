<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { Child, PrimitiveCollapsibleOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `Collapsible`. `open` is bindable. */
  export interface CollapsibleProps
    extends PrimitiveProps<
      PrimitiveCollapsibleOptions,
      {
        /** The panel's content: a snippet or a description list. */
        children?: Snippet | readonly Child[] | undefined;
        /** The trigger's content in place of `label`, with the open state. */
        trigger?: Snippet<[{ readonly open: boolean }]> | undefined;
      },
      HTMLDivElement
    > {}

  /** The imperative half of a `Collapsible`, returned by the instance's `api()`. */
  export interface CollapsibleApi {
    open(): void;
    close(): void;
    toggle(): void;
    setOpen(open: boolean): void;
  }
</script>

<script lang="ts">
  // The Svelte adapter for `Collapsible` on the headless path: the primitive
  // owns the open machine and the trigger's keyboard contract; Svelte owns the
  // elements and the panel's content.
  import { collapsiblePrimitive } from "@bevelo/core";
  import { usePrimitive, partProps, splitOptions } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  let { open = $bindable(), children, trigger: triggerContent, ...rest }: CollapsibleProps = $props();

  const split = $derived(splitOptions(collapsiblePrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(collapsiblePrimitive, () => {
    const report = split.options.onOpenChange;
    return {
      ...split.options,
      open,
      onOpenChange: (...args: Parameters<NonNullable<typeof report>>) => {
        open = args[0];
        report?.(...args);
      },
    };
  }, _uid);

  /** The host's channel to the open state: it writes the uncontrolled value and reports nothing. */
  export function api(): CollapsibleApi {
    return {
      open: () => handle.api.setOpen(true),
      close: () => handle.api.setOpen(false),
      toggle: () => handle.api.setOpen(!handle.api.isOpen()),
      setOpen: (next: boolean) => handle.api.setOpen(next),
    };
  }

  const root = $derived(handle.part("root"));
  const trigger = $derived(handle.part("trigger"));
  const panel = $derived(handle.part("panel"));
  const isOpen = $derived.by(() => {
    handle.revision;
    return handle.api.isOpen();
  });
  const description = $derived(Array.isArray(children) ? (children as readonly Child[]) : undefined);
  const snippet = $derived(typeof children === "function" ? children : undefined);
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>{#if trigger}<svelte:element this={trigger.tag} {...partProps(trigger)}>{#if triggerContent}{@render triggerContent({ open: isOpen })}{:else}{split.options.label}{/if}</svelte:element>{/if}{#if panel}<svelte:element this={panel.tag} {...partProps(panel)}>{#if description}{#each description as child}<Describe node={child} />{/each}{:else if snippet}{@render snippet()}{/if}</svelte:element>{/if}</svelte:element>
{/if}
