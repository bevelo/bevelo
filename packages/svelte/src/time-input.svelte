<script module lang="ts">
  // @stable — follows semver.
  import type { PrimitiveTimeInputOptions, TimeValue } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** A time as a `TimeValue`, or as `"HH:MM"` text. */
  export type TimeInputValue = TimeValue | string | null;

  /** Props for `TimeInput`. `value` is bindable. */
  export interface TimeInputProps
    extends PrimitiveProps<
      PrimitiveTimeInputOptions,
      {
        /** Controlled time. Text in means text out: `onChange` then reports `"HH:MM"` or `null`. */
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- bindable to a `TimeValue` or to text
        value?: any;
        defaultValue?: TimeInputValue | undefined;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- a `TimeValue` or `"HH:MM"` text, following the value the host passed
        onChange?: ((value: any) => void) | undefined;
        /** `12` shows a 12-hour clock, `24` a 24-hour one; `hour12` wins when both are set. */
        hourCycle?: 12 | 24 | undefined;
        /** `"second"` submits `HH:MM:00`; the fields stay hour and minute. */
        granularity?: "hour" | "minute" | "second" | undefined;
        /** Form field name: a named time renders a hidden `HH:MM` input. */
        name?: string | undefined;
        required?: boolean | undefined;
        /** The text between the hour and minute fields. */
        separator?: string | undefined;
        /** The 12-hour period button's text before noon. */
        amLabel?: string | undefined;
        /** The 12-hour period button's text from noon on. */
        pmLabel?: string | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `TimeInput` on the headless path: the primitive owns
  // the segment machines; Svelte owns the elements — one field, or hour,
  // separator, minute and, on a 12-hour clock, the period button.
  import { parseTimeText, timeInputPrimitive, timeValueText } from "@bevelo/core";
  import type { PrimitiveInput } from "@bevelo/core";
  import { usePrimitive, partProps, splitOptions } from "./headless.svelte.js";
  import { bound } from "./bound.svelte.js";

  let {
    value = $bindable(),
    defaultValue,
    onChange,
    hourCycle,
    granularity,
    name,
    required = false,
    separator = ":",
    amLabel = "AM",
    pmLabel = "PM",
    ...rest
  }: TimeInputProps = $props();

  const toTime = (input: TimeInputValue | undefined): TimeValue | undefined =>
    input === undefined || input === null ? undefined : typeof input === "string" ? parseTimeText(input) : input;

  const split = $derived(splitOptions(timeInputPrimitive, rest));
  const valueBound = bound(toTime(value));
  const optionsOf = (): PrimitiveInput<PrimitiveTimeInputOptions> => {
    const textMode = typeof value === "string" || value === null || typeof defaultValue === "string";
    return {
      ...split.options,
      value: valueBound.option(toTime(value)),
      defaultValue: toTime(value) ?? toTime(defaultValue),
      hour12: split.options.hour12 ?? hourCycle === 12,
      onChange: (next) => {
        valueBound.reported(next);
        const reported = textMode ? (next === undefined ? null : timeValueText(next)) : next;
        value = reported;
        onChange?.(reported);
      },
    };
  };
  const _uid = $props.id();
  const handle = usePrimitive(timeInputPrimitive, optionsOf, _uid);

  // A time the host refused must show the host's value again. The primitive
  // keeps the typed text so invalid intermediate edits can exist, so the
  // adapter re-syncs the options after input/blur gestures. The chained
  // listener must run after the primitive's own listener, not through
  // partProps' host-first merge.
  function restoreControlled(): void {
    if (value === undefined) return;
    handle.instance.update(optionsOf() as never);
  }

  function afterPrimitive(part: Parameters<typeof partProps>[0]): Record<string, unknown> {
    const props = partProps(part);
    for (const key of ["oninput", "onblur"] as const) {
      const primitiveListener = props[key];
      props[key] = (event: Event) => {
        if (typeof primitiveListener === "function") primitiveListener(event);
        restoreControlled();
        if (value !== undefined && event.currentTarget instanceof HTMLInputElement) {
          const text = (part?.state as { text?: unknown } | undefined)?.text;
          if (typeof text === "string") event.currentTarget.value = text;
        }
      };
    }
    return props;
  }

  const root = $derived(handle.part("root"));
  const timeState = $derived(handle.state as { singleField?: boolean; value?: TimeValue });
  const input = $derived(handle.part("input"));
  const hour = $derived(handle.part("input-segment", { index: 0 }));
  const minute = $derived(handle.part("input-segment", { index: 1 }));
  const separatorPart = $derived(handle.part("separator"));
  const period = $derived(handle.part("period"));
  const pm = $derived((period?.state as { pm?: boolean } | undefined)?.pm === true);
</script>

{#snippet carrier()}{#if name !== undefined}<input type="hidden" {name} required={required || undefined} value={timeValueText(timeState.value, granularity === "second")} />{/if}{/snippet}

{#if root}
  {#if timeState.singleField === true}
    <svelte:element this={root.tag} {...partProps(root, split.attrs)}>{#if input}<svelte:element this={input.tag} {...afterPrimitive(input)}></svelte:element>{/if}{@render carrier()}</svelte:element>
  {:else}
    <svelte:element this={root.tag} {...partProps(root, split.attrs)}>{#if hour}<svelte:element this={hour.tag} {...afterPrimitive(hour)}></svelte:element>{/if}{#if separatorPart}<svelte:element this={separatorPart.tag} {...partProps(separatorPart)}>{separator}</svelte:element>{/if}{#if minute}<svelte:element this={minute.tag} {...afterPrimitive(minute)}></svelte:element>{/if}{#if period}<svelte:element this={period.tag} {...partProps(period)}>{pm ? pmLabel : amLabel}</svelte:element>{/if}{@render carrier()}</svelte:element>
  {/if}
{/if}
