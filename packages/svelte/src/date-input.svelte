<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type {
    DateGranularity,
    DateSegment,
    DateUnavailable,
    PrimitiveDateInputApi,
    PrimitiveDateInputOptions,
  } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** The kernel api plus the methods that need the elements Svelte owns. */
  export interface DateInputApi extends PrimitiveDateInputApi {
    focus(segment?: string): void;
    setValue(next: string | null): void;
    clear(): void;
  }

  /** Props for `DateInput`. `value` is bindable. */
  export interface DateInputProps
    extends PrimitiveProps<
      PrimitiveDateInputOptions,
      {
        /** A `CivilDate`, or ISO text for the segmented field (bindable). */
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- a `CivilDate`, or ISO text in the segmented field
        value?: any;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- a `CivilDate`, or ISO text in the segmented field
        defaultValue?: any;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- a `CivilDate`, or the ISO text (or `null`) the segmented field reports
        onChange?: ((value: any) => void) | undefined;
        /** The picker button's content. */
        pickerIcon?: string | Snippet | undefined;
        /** Segmented field: how much of a date-time it edits. */
        granularity?: DateGranularity | undefined;
        /** Segmented field: `12` adds the day period segment, `24` drops it. */
        hourCycle?: 12 | 24 | undefined;
        /** Segmented field: days that mark the field invalid. */
        unavailable?: DateUnavailable | undefined;
        /** Segmented field: a named field renders a hidden ISO input. */
        name?: string | undefined;
        required?: boolean | undefined;
        /** Segmented field: the host's own segment markup, usually one `DateInputSegment` each. */
        children?: Snippet<[{ segments: readonly DateSegment[] }]> | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `DateInput` on the headless path: the primitive owns
  // the parse/validate machine; Svelte owns the field and the picker button.
  // `id` lands on the field, the remaining attributes on the root.
  //
  // A `granularity`, `hourCycle`, `unavailable`, `name`, `required`, ISO text
  // or a `children` snippet asks for the segmented field instead: one input per
  // part of the locale's format, driven by the segment reducer in @bevelo/core.
  import { setContext } from "svelte";
  import {
    dateInputPrimitive,
    dateSegmentKey,
    dateSegmentList,
    dateSegmentsHour12,
    dateSegmentsInvalid,
    dateSegmentsIso,
    EMPTY_DATE_SEGMENTS,
    EMPTY_SEGMENT_BUFFER,
    parseDateSegments,
    toCivilDate,
  } from "@bevelo/core";
  import type { DateSegmentValues } from "@bevelo/core";
  import type { CivilDate } from "@bevelo/date";
  import { usePrimitive, partProps, splitOptions } from "./headless.svelte.js";
  import { bound } from "./bound.svelte.js";
  import DateInputSegment from "./date-input-segment.svelte";
  import { DATE_SEGMENTS, type DateSegmentsContext } from "./date-segments-context.js";

  let {
    value = $bindable(),
    defaultValue,
    onChange,
    pickerIcon = "▾",
    id,
    granularity,
    hourCycle,
    unavailable,
    name,
    required,
    children,
    ...rest
  }: DateInputProps = $props();

  const segmented = $derived(
    typeof value === "string" ||
      value === null ||
      typeof defaultValue === "string" ||
      typeof rest.min === "string" ||
      typeof rest.max === "string" ||
      children !== undefined ||
      granularity !== undefined ||
      hourCycle !== undefined ||
      unavailable !== undefined ||
      name !== undefined ||
      required !== undefined,
  );

  const civil = (input: unknown): CivilDate | undefined =>
    typeof input === "object" && input !== null ? (input as CivilDate) : undefined;
  const split = $derived(splitOptions(dateInputPrimitive, rest));
  const valueBound = bound(civil(value));
  const _uid = $props.id();
  const handle = usePrimitive(dateInputPrimitive, () => ({
    ...split.options,
    min: toCivilDate(split.options.min as never),
    max: toCivilDate(split.options.max as never),
    value: valueBound.option(civil(value) as never),
    defaultValue: (civil(value) ?? civil(defaultValue)) as never,
    onChange: (next) => {
      valueBound.reported(next);
      value = next;
      onChange?.(next);
    },
  }), _uid);

  const root = $derived(handle.part("root"));
  const input = $derived(handle.part("input"));
  const picker = $derived(handle.part("picker"));
  const pickerIconPart = $derived(handle.part("picker-icon"));

  const fieldGranularity = $derived(granularity ?? "day");
  const locale = $derived((rest.locale as string | undefined) ?? "en-US");
  let segmentValues = $state.raw<DateSegmentValues>(parseDateSegments(value ?? defaultValue));
  let ownIso = $state<string | null>(dateSegmentsIso(parseDateSegments(defaultValue), granularity ?? "day"));
  $effect.pre(() => {
    if (segmented && value !== undefined) segmentValues = parseDateSegments(value);
  });
  const currentIso = (): string | null =>
    value !== undefined ? dateSegmentsIso(parseDateSegments(value), fieldGranularity) : ownIso;
  const hour12 = $derived(dateSegmentsHour12(hourCycle, locale));
  const segments = $derived(dateSegmentList(segmentValues, { locale, granularity: fieldGranularity, hour12 }));
  const invalid = $derived(
    dateSegmentsInvalid(currentIso(), { min: rest.min as never, max: rest.max as never, unavailable }),
  );
  const inputs = new Map<string, HTMLInputElement>();
  let buffer = EMPTY_SEGMENT_BUFFER;

  function commit(next: DateSegmentValues): void {
    segmentValues = next;
    const iso = dateSegmentsIso(next, fieldGranularity);
    if (iso === currentIso()) return;
    if (value === undefined) ownIso = iso;
    else value = iso;
    onChange?.(iso);
  }
  const editable = (): string[] => segments.filter((s) => s.editable).map((s) => s.type);
  const focusSegment = (type: string | undefined): void => {
    if (type !== undefined) inputs.get(type)?.focus();
  };

  setContext<DateSegmentsContext>(DATE_SEGMENTS, {
    disabled: () => rest.disabled === true,
    register: (type, node) => {
      if (node === null) inputs.delete(type);
      else inputs.set(type, node);
    },
    keydown: (segment, event) => {
      if (rest.disabled === true || rest.readOnly === true) return;
      const result = dateSegmentKey(segmentValues, segment.type, event.key, buffer, hour12);
      if (result === undefined) return;
      event.preventDefault();
      buffer = result.buffer;
      if (result.changed) commit(result.values);
      if (result.move !== 0) {
        const order = editable();
        focusSegment(order[order.indexOf(segment.type) + result.move]);
      }
    },
  });

  let field: HTMLElement | undefined;
  function trackField(node: HTMLElement) {
    field = node;
    return () => {
      if (field === node) field = undefined;
    };
  }

  /** The field's api: the kernel's, plus focus, `setValue` and `clear`. */
  export function api(): DateInputApi {
    if (segmented) {
      const dateOf = () => toCivilDate(currentIso()?.slice(0, 10));
      return {
        value: dateOf,
        text: () => currentIso() ?? "",
        setText: (next) => commit(parseDateSegments(next)),
        setValue: (next) => commit(parseDateSegments(next)),
        clear: () => commit(EMPTY_DATE_SEGMENTS),
        commit: dateOf,
        step: dateOf,
        openPicker: () => {},
        isInvalid: () => invalid,
        focus: (segment) => focusSegment(segment ?? editable()[0]),
      };
    }
    const kernel = handle.api;
    return {
      ...kernel,
      setValue: (next) => kernel.setText(next ?? ""),
      clear: () => kernel.setText(""),
      focus: () => field?.focus(),
    };
  }
</script>

{#snippet icon()}
  {#if typeof pickerIcon === "function"}{@render pickerIcon()}{:else}{pickerIcon}{/if}
{/snippet}

{#if segmented}
  {@const iso = currentIso()}
  <div
    role="group"
    aria-label={(rest.label as string | undefined) ?? "Date"}
    aria-disabled={rest.disabled === true ? "true" : undefined}
    aria-invalid={invalid ? "true" : undefined}
    data-slot="date-input"
    data-part="input"
    data-state={iso ? "filled" : "empty"}
    data-disabled={rest.disabled === true ? "" : undefined}
    data-readonly={rest.readOnly === true ? "" : undefined}
    data-invalid={invalid ? "" : undefined}
    {id}
    {...split.attrs}
  >
    {#if children}{@render children({ segments })}{:else}{#each segments as segment (segment.key)}<DateInputSegment
          {segment}
        />{/each}{/if}{#if name !== undefined}<input
        type="hidden"
        {name}
        required={required === true || undefined}
        value={iso ?? ""}
      />{/if}
  </div>
{:else if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>{#if input}<svelte:element this={input.tag} {...partProps(input, id !== undefined ? { id } : {})} {@attach trackField}></svelte:element>{/if}{#if picker}<svelte:element this={picker.tag} {...partProps(picker)}>{#if pickerIconPart}<svelte:element this={pickerIconPart.tag} {...partProps(pickerIconPart)}>{@render icon()}</svelte:element>{:else}{@render icon()}{/if}</svelte:element>{/if}</svelte:element>
{/if}
