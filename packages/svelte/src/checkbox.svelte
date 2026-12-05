<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { Child, PrimitiveCheckboxOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `Checkbox`. `checked` is bindable. */
  export interface CheckboxProps
    extends PrimitiveProps<
      PrimitiveCheckboxOptions,
      {
        /** The host's mark inside the box: a snippet or a description list. */
        indicator?: Snippet | readonly Child[] | undefined;
        /** The mark, when `indicator` is not given. */
        children?: Snippet | undefined;
        /** Inside a compound `CheckboxGroup`: the select-all box for the group's `allValues`. */
        parent?: boolean | undefined;
      },
      HTMLElement
    > {}
</script>

<script lang="ts">
  import type { ChangeDetails } from "@bevelo/core";
  // The Svelte adapter for `Checkbox` on the headless path: the primitive owns
  // the toggle machine, the indeterminate tri-state and the carrier; Svelte owns
  // the elements. `renderAsButton` swaps the native shape for a button control,
  // the readOnly-star case: same machine, an element that cannot be activated
  // by form machinery.
  import { checkboxPrimitive } from "@bevelo/core";
  import { getContext } from "svelte";
  import { CHECKBOX_GROUP_SCOPE } from "./checkbox-group-scope.js";
  import type { CheckboxGroupScope } from "./checkbox-group-scope.js";
  import { usePrimitive, partProps, splitOptions } from "./headless.svelte.js";
  import Describe from "./describe.svelte";
  import HiddenInput from "./hidden-input.svelte";

  let { checked = $bindable(), indicator, children, parent = false, ...rest }: CheckboxProps = $props();

  // Inside a compound group, a box with a `value` (or the `parent` box) takes
  // its state from the group and reports to it.
  const group = getContext<CheckboxGroupScope | undefined>(CHECKBOX_GROUP_SCOPE);

  const split = $derived(splitOptions(checkboxPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(checkboxPrimitive, () => {
    const report = split.options.onChange;
    const own = split.options.value ?? "";
    if (group !== undefined && (parent || own !== "")) {
      const parentState = parent ? group.parentState() : undefined;
      return {
        ...split.options,
        checked: parentState === undefined ? group.isChecked(own) : parentState === "checked",
        indeterminate: parentState === "indeterminate",
        disabled: split.options.disabled === true || group.disabled(),
        name: (split.options.name ?? "") !== "" ? split.options.name : group.name() ?? "",
        indicator: indicator !== undefined,
        onChange: () => (parent ? group.toggleAll() : group.toggle(own)),
      };
    }
    return {
      ...split.options,
      checked,
      indicator: indicator !== undefined,
      onChange: (next: boolean, details: ChangeDetails) => {
        report?.(next, details as never);
        if (!details.canceled) checked = next;
      },
    };
  }, _uid);

  const state = $derived(handle.instance.get() as { asButton?: boolean; labelled?: boolean });
  const asButton = $derived(state.asButton === true);
  const root = $derived(handle.part(asButton ? "control" : "root"));
  const labelPart = $derived(handle.part("label"));
  const labelText = $derived(handle.part("label-text"));
  const indicatorPart = $derived(handle.part("indicator"));
  const input = $derived(handle.part("input"));
  const mark = $derived(indicator ?? children);
  const label = $derived(split.options.label);
</script>

{#snippet controlBody()}
  {#if !asButton}<HiddenInput part={input} />{/if}{#if indicatorPart}<svelte:element this={indicatorPart.tag} {...partProps(indicatorPart)}>{#if Array.isArray(mark)}{#each mark as child}<Describe node={child} />{/each}{:else if typeof mark === "function"}{@render mark()}{/if}</svelte:element>{/if}
{/snippet}

{#if root}
  {#if state.labelled === true && labelPart}
    <svelte:element this={labelPart.tag} {...partProps(labelPart, split.attrs)}>{#if labelText}<svelte:element this={labelText.tag} {...partProps(labelText)}>{label}</svelte:element>{/if}<svelte:element this={root.tag} {...partProps(root)}>{@render controlBody()}</svelte:element></svelte:element>
  {:else}
    <svelte:element this={root.tag} {...partProps(root, split.attrs)}>{@render controlBody()}</svelte:element>
  {/if}
{/if}
