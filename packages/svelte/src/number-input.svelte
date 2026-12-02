<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { PrimitiveNumberInputOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `NumberInput`. `value` is bindable. */
  export interface NumberInputProps
    extends PrimitiveProps<
      PrimitiveNumberInputOptions,
      {
        /** The steps one `{ large: true }` api call moves; defaults to ten steps. */
        largeStep?: number | undefined;
        /** The id of a form elsewhere in the page that the hidden carrier joins. */
        form?: string | undefined;
        /** Content inside the root before the field, such as a `NumberInputScrubArea`. */
        children?: Snippet | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `NumberInput` on the headless path: the primitive
  // and its Core bindings own the step machine, press-and-hold repeat, and
  // focus restoration; Svelte owns the elements.
  import { numberInputPrimitive } from "@bevelo/core";
  import type { PrimitiveNumberInputApi } from "@bevelo/core";
  import { setContext } from "svelte";
  import { SCRUB_TARGET } from "./number-input-scrub.js";
  import type { ScrubTarget } from "./number-input-scrub.js";
  import { bindPartAction, usePrimitive, partProps, splitOptions } from "./headless.svelte.js";
  import HiddenInput from "./hidden-input.svelte";

  let { value = $bindable(), largeStep, form, children, ...rest }: NumberInputProps = $props();

  const split = $derived(splitOptions(numberInputPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(numberInputPrimitive, () => {
    const report = split.options.onChange;
    return {
      ...split.options,
      value,
      onChange: (next: number | undefined) => {
        value = next;
        report?.(next);
      },
    };
  }, _uid);

  const kernel = handle.api as PrimitiveNumberInputApi;
  let controlElement: HTMLElement | undefined = $state();
  const stepsFor = (options: number | { readonly large?: boolean } | undefined): number => {
    if (typeof options === "number") return options;
    const step = split.options.step ?? 1;
    return options?.large === true ? Math.round((largeStep ?? step * 10) / (step || 1)) : 1;
  };

  /** The field's api: `increment`, `decrement` (a count or `{ large: true }`), `setValue`, `getValue` and `focus`. */
  export function api() {
    return {
      focus: () => controlElement?.focus(),
      increment: (options?: number | { readonly large?: boolean }) => kernel.step(stepsFor(options)),
      decrement: (options?: number | { readonly large?: boolean }) => kernel.step(-stepsFor(options)),
      setValue: (next: number | undefined) => kernel.setValue(next),
      getValue: () => (handle.instance.get() as { value?: number }).value,
    };
  }

  setContext<ScrubTarget>(SCRUB_TARGET, {
    step: (steps) => kernel.step(steps),
    blocked: () => split.options.disabled === true || split.options.readOnly === true,
  });

  const root = $derived(handle.part("root"));
  const group = $derived(handle.part("group"));
  const control = $derived(handle.part("control"));
  const decrement = $derived(handle.part("decrement"));
  const increment = $derived(handle.part("increment"));
  const input = $derived(handle.part("input"));
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>{@render children?.()}{#if group}<svelte:element this={group.tag} {...partProps(group)}>{#if control}<svelte:element this={control.tag} bind:this={controlElement} use:bindPartAction={{ handle, name: "control", revision: handle.revision }} {...partProps(control)}></svelte:element>{/if}{#if decrement}<svelte:element this={decrement.tag} use:bindPartAction={{ handle, name: "decrement", revision: handle.revision }} {...partProps(decrement)}></svelte:element>{/if}{#if increment}<svelte:element this={increment.tag} use:bindPartAction={{ handle, name: "increment", revision: handle.revision }} {...partProps(increment)}></svelte:element>{/if}</svelte:element>{/if}<HiddenInput part={input} {handle} extra={form === undefined ? undefined : { form }} /></svelte:element>
{/if}
