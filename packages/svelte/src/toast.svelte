<script lang="ts">
  // The Svelte adapter for `Toast` on the headless path: the primitive owns
  // the queue, the timers and the dismissal graph; Svelte owns the region.
  // Enter and exit are the adapter's: a fresh toast begins its enter once its
  // element exists, a closing one settles when its transition ends.
  import { toastPrimitive, toastStatusGlyph } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps, portal } from "./headless.svelte.js";
  import Describe from "./describe.svelte";
  import type { Child } from "@bevelo/core";

  const NO_MESSAGES: readonly never[] = [];

  let {
    messages = NO_MESSAGES, label = undefined, dismissLabel = undefined,
    position = undefined, schedule = undefined, now = undefined,
    ondismiss = undefined, onaction = undefined,
    onDismiss = undefined, onAction = undefined, ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(toastPrimitive, () => ({
    messages, label, dismissLabel, position, schedule, now,
    onDismiss: onDismiss ?? ondismiss,
    onAction: onAction ?? onaction,
  } as never), _uid);

  const root = $derived(handle.part("root"));
  const items = $derived.by(() => {
    handle.revision;
    return (handle.state as { items?: readonly { id: string; phase?: string; status: string; message: { title: string; description?: string; action?: { label: string } } }[] }).items ?? [];
  });
</script>

{#if root}
  <svelte:element this={root.tag} use:portal use:bindPartAction={{ handle: handle as never, name: "root", revision: handle.revision }} {...partProps(root, rest)}>
    {#each items as item, index (item.id)}
      {@const address = { index }}
      {@const toastPart = handle.part("toast", address)}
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
      {#if toastPart}
        <svelte:element this={toastPart.tag} use:bindPartAction={{ handle: handle as never, name: "toast", address, revision: handle.revision }} {...partProps(toastPart)}>
          {#if title}
            <svelte:element this={title.tag} {...partProps(title)}>
              {#if icon}<svelte:element this={icon.tag} {...partProps(icon)}><Describe node={toastStatusGlyph(item.status as never) as Child} /></svelte:element>{/if}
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
          {#if close}<svelte:element this={close.tag} {...partProps(close)}>×</svelte:element>{/if}
        </svelte:element>
      {/if}
    {/each}
  </svelte:element>
{/if}
