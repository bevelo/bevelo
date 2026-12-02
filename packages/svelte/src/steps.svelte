<script lang="ts">
  // The Svelte adapter for `Steps` on the headless path: renders completed,
  // current, and upcoming steps and switches step tags when `onSelect` is set.
  import { stepsPrimitive } from "@bevelo/core";
  import type { StepItem } from "@bevelo/core";
  import { usePrimitive, partProps } from "./headless.svelte.js";

  const EMPTY_ITEMS: readonly StepItem[] = [];

  let {
    items = undefined,
    current = undefined,
    orientation = undefined,
    label = undefined,
    onSelect = undefined,
    onselect = undefined,
    ...rest
  }: Record<string, unknown> = $props();

  const selectHandler = $derived(onSelect ?? onselect);

  const _uid = $props.id();
  const handle = usePrimitive(
    stepsPrimitive,
    () => {
      const options: Record<string, unknown> = {};
      if (items !== undefined) options["items"] = items;
      if (current !== undefined) options["current"] = current;
      if (orientation !== undefined) options["orientation"] = orientation;
      if (label !== undefined) options["label"] = label;
      if (selectHandler !== undefined) options["onSelect"] = selectHandler;
      return options as never;
    },
    _uid,
  );

  const itemList = $derived((items as readonly StepItem[] | undefined) ?? EMPTY_ITEMS);
  const interactive = $derived(selectHandler !== undefined);
  const root = $derived(handle.part("root"));
  const list = $derived(handle.part("list"));
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, rest)}>
    {#if list}
      <svelte:element this={list.tag} {...partProps(list)}>
        {#each itemList as item, index (item.id || index)}
          {@const itemPart = handle.part("item", { index })}
          {@const stepPart = handle.part("step", { index })}
          {@const indicator = handle.part("indicator", { index })}
          {@const labels = handle.part("labels", { index })}
          {@const labelPart = handle.part("label", { index })}
          {@const descriptionPart = handle.part("description", { index })}
          {#if itemPart}
            <svelte:element this={itemPart.tag} {...partProps(itemPart)}>
              {#if stepPart}
                <svelte:element this={interactive ? "button" : "div"} {...partProps(stepPart)}>
                  {#if indicator}<svelte:element this={indicator.tag} {...partProps(indicator)}>{index + 1}</svelte:element>{/if}
                  {#if labels}
                    <svelte:element this={labels.tag} {...partProps(labels)}>
                      {#if labelPart}<svelte:element this={labelPart.tag} {...partProps(labelPart)}>{item.label}</svelte:element>{/if}
                      {#if descriptionPart}<svelte:element this={descriptionPart.tag} {...partProps(descriptionPart)}>{item.description ?? ""}</svelte:element>{/if}
                    </svelte:element>
                  {/if}
                </svelte:element>
              {/if}
            </svelte:element>
          {/if}
        {/each}
      </svelte:element>
    {/if}
  </svelte:element>
{/if}
