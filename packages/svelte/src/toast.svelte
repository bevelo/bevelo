<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { PrimitiveToastItem, PrimitiveToastOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";
  import type { Toaster, ToasterItem } from "./toaster.js";

  /** The callbacks and toaster record the `item` snippet receives next to the item. */
  export interface ToastItemControls {
    /** Closes the toast, exactly like its close button. */
    readonly dismiss: () => void;
    /**
     * Reports the toast's action. With a toaster it also runs the message's
     * `onAction`, holds `pending` while a returned promise runs, then dismisses
     * the toast, or keeps it and sets `error` when the action throws.
     */
    readonly action: () => void;
    /** The toaster's record of the message: its `data`, `status` and callbacks. */
    readonly entry: ToasterItem | undefined;
    /** True while the action's promise runs. */
    readonly pending: boolean;
    /** What the last action threw, or null. */
    readonly error: unknown;
  }

  /** Props for `Toast`. Bind the instance with `bind:this` and call `api()` for the primitive's api. */
  export interface ToastProps
    extends PrimitiveProps<
      PrimitiveToastOptions,
      {
        /** A store from `createToaster`; the region renders its messages and routes dismiss and action back to it. */
        toaster?: Toaster | undefined;
        /** Renders a toast's whole content inside its toast part, in place of the built-in title, footer and close button. */
        item?: Snippet<[PrimitiveToastItem, ToastItemControls]> | undefined;
        /** The close button's content. */
        closeIcon?: string | Snippet | undefined;
      },
      HTMLElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Toast` on the headless path: the primitive owns
  // the queue, the timers and the dismissal graph; Svelte owns the region.
  // Enter and exit are the adapter's: a fresh toast begins its enter once its
  // element exists, a closing one settles when its transition ends.
  import { createSubscriber } from "svelte/reactivity";
  import { toastPrimitive, toastStatusGlyph } from "@bevelo/core";
  import type { Child, PrimitiveToastApi, ToastMessage } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps, portal, splitOptions } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  const NO_MESSAGES: readonly ToastMessage[] = [];

  let { toaster, item: itemSnippet, closeIcon = "×", ...rest }: ToastProps = $props();

  const split = $derived(splitOptions(toastPrimitive, rest));
  const trackToaster = $derived(
    toaster === undefined ? undefined : createSubscriber((update) => toaster.subscribe(update)),
  );
  const messages = $derived.by(() => {
    if (toaster === undefined) return split.options.messages ?? NO_MESSAGES;
    trackToaster?.();
    return toaster.messages();
  });

  function dismissed(id: string): void {
    toaster?.dismiss(id);
    split.options.onDismiss?.(id);
  }

  function acted(id: string): void {
    toaster?.action(id);
    split.options.onAction?.(id);
  }

  const entries = $derived.by(() => {
    trackToaster?.();
    return toaster?.items() ?? [];
  });
  let pending = $state<Record<string, boolean>>({});
  let errors = $state<Record<string, unknown>>({});

  async function runAction(id: string): Promise<void> {
    split.options.onAction?.(id);
    const run = toaster?.items().find((entry) => entry.id === id)?.action?.onAction;
    if (toaster === undefined || run === undefined) return;
    errors[id] = null;
    try {
      const result = run();
      if (result instanceof Promise) {
        pending[id] = true;
        await result;
        pending[id] = false;
      }
      toaster.dismiss(id, "action");
    } catch (caught) {
      pending[id] = false;
      errors[id] = caught;
    }
  }

  function controlsFor(id: string): ToastItemControls {
    return {
      dismiss: () => handle.api.dismiss(id),
      action: () => void runAction(id),
      entry: entries.find((entry) => entry.id === id),
      pending: pending[id] === true,
      error: errors[id] ?? null,
    };
  }

  const _uid = $props.id();
  const handle = usePrimitive(
    toastPrimitive,
    () => ({ ...split.options, messages, onDismiss: dismissed, onAction: acted }),
    _uid,
  );

  /** The primitive's api: dismiss, settle, the hover and focus holds, reconcile and cancel. */
  export function api(): PrimitiveToastApi {
    return handle.api;
  }

  const root = $derived(handle.part("root"));
  const items = $derived.by(() => {
    handle.revision;
    return (handle.state as { items?: readonly PrimitiveToastItem[] }).items ?? [];
  });
</script>

{#if root}
  <svelte:element this={root.tag} use:portal use:bindPartAction={{ handle, name: "root", revision: handle.revision }} {...partProps(root, split.attrs)}>
    {#each items as item, index (item.id)}
      {@const address = { index }}
      {@const toastPart = handle.part("toast", address)}
      {#if toastPart}
        <svelte:element this={toastPart.tag} use:bindPartAction={{ handle, name: "toast", address, revision: handle.revision }} {...partProps(toastPart)}>
          {#if itemSnippet}
            {@render itemSnippet(item, controlsFor(item.id))}
          {:else}
            {@const icon = handle.part("icon", address)}
            {@const title = handle.part("title", address)}
            {@const description = handle.part("description", address)}
            {@const footer = handle.part("footer", address)}
            {@const actions = handle.part("actions", address)}
            {@const ring = handle.part("timer-ring", address)}
            {@const ringFill = handle.part("timer-ring-fill", address)}
            {@const action = handle.part("action", address)}
            {@const progress = handle.part("progress", address)}
            {@const progressFill = handle.part("progress-fill", address)}
            {@const close = handle.part("close", address)}
            {#if title}
              <svelte:element this={title.tag} {...partProps(title)}>
                {#if icon}<svelte:element this={icon.tag} {...partProps(icon)}><Describe node={toastStatusGlyph(item.status) as Child} /></svelte:element>{/if}
                {item.message.title}
              </svelte:element>
            {/if}
            {#if description}<svelte:element this={description.tag} {...partProps(description)}>{item.message.description ?? ""}</svelte:element>{/if}
            {#if footer}
              <svelte:element this={footer.tag} {...partProps(footer)}>
                {#if actions}
                  <svelte:element this={actions.tag} {...partProps(actions)}>
                    {#if ring}
                      <svelte:element this={ring.tag} {...partProps(ring)}>
                        <svg viewBox="0 0 16 16" width="16" height="16" focusable="false">
                          <circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" stroke-width="2" opacity="0.25" />
                          {#if ringFill}
                            <svelte:element this={ringFill.tag} {...partProps(ringFill, { cx: "8", cy: "8", r: "7", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", pathLength: "100" })}></svelte:element>
                          {/if}
                        </svg>
                      </svelte:element>
                    {/if}
                    {#if action}<svelte:element this={action.tag} {...partProps(action)}>{item.message.action?.label ?? ""}</svelte:element>{/if}
                  </svelte:element>
                {/if}
                {#if progress}
                  <svelte:element this={progress.tag} {...partProps(progress)}>
                    {#if progressFill}<svelte:element this={progressFill.tag} {...partProps(progressFill)}></svelte:element>{/if}
                  </svelte:element>
                {/if}
              </svelte:element>
            {/if}
            {#if close}<svelte:element this={close.tag} {...partProps(close)}>{#if typeof closeIcon === "function"}{@render closeIcon()}{:else}{closeIcon}{/if}</svelte:element>{/if}
          {/if}
        </svelte:element>
      {/if}
    {/each}
  </svelte:element>
{/if}
