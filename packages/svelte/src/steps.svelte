<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { PrimitiveStepsOptions, StepItem, StepState } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** One step, as the `item` and `indicator` snippets receive it. */
  export interface StepsItemState {
    readonly item: StepItem;
    readonly index: number;
    readonly state: StepState;
  }

  /**
   * Props for `Steps`. `current` is bindable: a select writes it back, so it
   * moves only when the host passes `onSelect`, which makes the steps buttons.
   */
  export interface StepsProps
    extends PrimitiveProps<
      PrimitiveStepsOptions,
      {
        /** Renders a step's label; the label text when left out. */
        item?: Snippet<[StepsItemState]> | undefined;
        /** Renders a step's indicator; its 1-based number when left out. */
        indicator?: Snippet<[StepsItemState]> | undefined;
      },
      HTMLElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Steps` on the headless path: renders completed,
  // current, and upcoming steps and switches step tags when `onSelect` is set.
  import { stepsPrimitive } from "@bevelo/core";
  import { usePrimitive, partProps, splitOptions } from "./headless.svelte.js";

  const EMPTY_ITEMS: readonly StepItem[] = [];

  let { current = $bindable(), item: itemSnippet, indicator: indicatorSnippet, ...rest }: StepsProps = $props();

  const split = $derived(splitOptions(stepsPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(stepsPrimitive, () => {
    const report = split.options.onSelect;
    return {
      ...split.options,
      current,
      onSelect:
        report === undefined
          ? undefined
          : (id: string) => {
              current = id;
              report(id);
            },
    };
  }, _uid);

  const itemList = $derived(split.options.items ?? EMPTY_ITEMS);
  const interactive = $derived(split.options.onSelect !== undefined);
  const root = $derived(handle.part("root"));
  const list = $derived(handle.part("list"));
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>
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
            {@const view = { item, index, state: (itemPart.state as unknown as { state: StepState }).state }}
            <svelte:element this={itemPart.tag} {...partProps(itemPart)}>
              {#if stepPart}
                <svelte:element this={interactive ? "button" : "div"} {...partProps(stepPart)}>
                  {#if indicator}<svelte:element this={indicator.tag} {...partProps(indicator)}>{#if indicatorSnippet}{@render indicatorSnippet(view)}{:else}{index + 1}{/if}</svelte:element>{/if}
                  {#if labels}
                    <svelte:element this={labels.tag} {...partProps(labels)}>
                      {#if labelPart}<svelte:element this={labelPart.tag} {...partProps(labelPart)}>{#if itemSnippet}{@render itemSnippet(view)}{:else}{item.label}{/if}</svelte:element>{/if}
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
