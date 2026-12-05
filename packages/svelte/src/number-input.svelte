<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { PrimitiveNumberInputOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `NumberInput`. `value` is bindable. */
  export interface NumberInputProps
    extends PrimitiveProps<
      Omit<PrimitiveNumberInputOptions, "controlId">,
      {
        /** Content inside the root before the group, such as a `NumberInputScrubArea`. */
        children?: Snippet | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `NumberInput`: a group holding the decrement
  // button, the text field and the increment button, and the hidden input the
  // form submits. The primitive and core's bindings own the value, the text,
  // the keys, the press-and-hold repeat and the scrub.
  import { focusNumberInput, numberInputPrimitive, startNumberInputScrub } from "@bevelo/core";
  import type {
    NumberInputChangeDetails,
    NumberInputSetOptions,
    PrimitiveNumberInputApi,
  } from "@bevelo/core";
  import { setContext } from "svelte";
  import { SCRUB_TARGET } from "./number-input-scrub.js";
  import type { ScrubTarget } from "./number-input-scrub.js";
  import { usePrimitive, partProps, splitOptions } from "./headless.svelte.js";

  let { value = $bindable(), children, ...rest }: NumberInputProps = $props();

  const split = $derived(splitOptions(numberInputPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(numberInputPrimitive, () => {
    const report = split.options.onChange;
    return {
      ...split.options,
      value,
      onChange: (next: number | null, details: NumberInputChangeDetails) => {
        report?.(next, details);
        if (!details.canceled) {
          value = next;
        }
      },
    };
  }, _uid);

  const kernel = handle.api as PrimitiveNumberInputApi;
  type StepOptions = number | (NumberInputSetOptions & { readonly large?: boolean });
  const stepCall = (direction: 1 | -1, options: StepOptions | undefined): boolean =>
    typeof options === "number"
      ? kernel.step(direction * options)
      : direction > 0
        ? kernel.increment(options)
        : kernel.decrement(options);

  /** The field's api: `getValue`, `setValue`, `increment`, `decrement`, `focus`, and `scrub` for a scrub area outside it. */
  export function api() {
    return {
      getValue: () => kernel.getValue(),
      setValue: (next: number | null, options?: NumberInputSetOptions) => kernel.setValue(next, options),
      increment: (options?: StepOptions) => stepCall(1, options),
      decrement: (options?: StepOptions) => stepCall(-1, options),
      focus: () => focusNumberInput(kernel),
      scrub: (event: PointerEvent, area: HTMLElement) => startNumberInputScrub(kernel, event, area),
    };
  }

  setContext<ScrubTarget>(SCRUB_TARGET, { part: (name) => handle.part(name) });

  const root = $derived(handle.part("root"));
  const group = $derived(handle.part("group"));
  const control = $derived(handle.part("control"));
  const decrement = $derived(handle.part("decrement"));
  const increment = $derived(handle.part("increment"));
  const input = $derived(handle.part("input"));
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>{@render children?.()}{#if group}<svelte:element this={group.tag} {...partProps(group)}>{#if decrement}<svelte:element this={decrement.tag} {...partProps(decrement)}></svelte:element>{/if}{#if control}<svelte:element this={control.tag} {...partProps(control)}></svelte:element>{/if}{#if increment}<svelte:element this={increment.tag} {...partProps(increment)}></svelte:element>{/if}</svelte:element>{/if}{#if input}<svelte:element this={input.tag} {...partProps(input)}></svelte:element>{/if}</svelte:element>
{/if}
