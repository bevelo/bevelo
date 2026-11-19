<script lang="ts">
  // One adapter for every component: the generated wrappers differ only in the
  // factory and the event aliases they pass, which is the whole point of a thin
  // layer. Everything that needs a lifecycle hook lives here.
  //
  // The element is rendered into a container Svelte owns. The instance's element
  // goes inside it on mount, and from then on the instance patches its own DOM;
  // Svelte never diffs the component's internals.
  //
  // Host content (a `children` snippet) is rendered in this adapter's own span
  // and then moved into the component's content slot. Svelte has no portal, and
  // moving the span keeps the snippet's anchor nodes inside it, so the content
  // stays live and reactive where the component needs it. A component without a
  // content slot leaves the span where it is: there is nowhere else to put
  // framework content, and description children (`Child[]`) use the prop channel
  // instead.
  import { onDestroy, onMount } from "svelte";
  import { flush } from "@ui-kit/core";
  import { contentSnippet, instanceProps } from "./component";

  let { factory, events = {}, children, ...rest } = $props();

  // The wrappers declare the aliases as an object (`{ onClick: "onPress" }`), the
  // same shape the React wrapper's `events` option takes; the adapter wants the
  // pairs. Computed once per render rather than stored: the object literal in a
  // generated wrapper is a new value on every parent render.
  const pairs = (): [string, string][] =>
    Object.entries(events as Record<string, string>);

  const instance = factory(instanceProps(factory, rest, pairs(), children));
  const snippet = $derived(contentSnippet(children));

  let host: HTMLElement;
  let content: HTMLElement;

  onMount(() => {
    const slot = instance.slots?.content;
    if (slot !== undefined && content !== undefined && content.firstChild !== null) {
      slot.appendChild(content);
    }
    host.replaceChildren(instance.element);
  });

  $effect(() => {
    instance.update(instanceProps(factory, rest, pairs(), children));
    // `update` only writes signals; the DOM follows on the next flush. Settling
    // it here means the element is already correct when a host measures layout
    // in its own effect.
    flush();
  });

  onDestroy(() => instance.dispose());
</script>

<div bind:this={host} data-ui-kit-container></div>
<span bind:this={content}>
  {#if snippet}
    {@render snippet()}
  {/if}
</span>