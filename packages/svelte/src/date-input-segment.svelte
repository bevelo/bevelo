<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { DateSegment } from "@bevelo/core";
  import type { HTMLInputAttributes } from "svelte/elements";

  /** Props for `DateInputSegment`: the segment, plus attributes for its input. */
  export interface DateInputSegmentProps extends Omit<HTMLInputAttributes, "value" | "children"> {
    segment: DateSegment;
    /** A literal segment's content in place of its text. */
    children?: Snippet | undefined;
  }
</script>

<script lang="ts">
  // One segment of a segmented `DateInput`: an input for an editable part, a
  // hidden span for a literal. The keyboard and focus come from the enclosing
  // field through context, so a host's own markup keeps the field's contract.
  import { getContext } from "svelte";
  import { DATE_SEGMENTS, type DateSegmentsContext } from "./date-segments-context.js";

  let { segment, children, ...rest }: DateInputSegmentProps = $props();
  const scope = getContext<DateSegmentsContext | undefined>(DATE_SEGMENTS);

  function register(node: HTMLInputElement) {
    const type = segment.type;
    scope?.register(type, node);
    return () => scope?.register(type, null);
  }
</script>

{#if !segment.editable}
  <span data-slot="date-input-segment" data-type="literal" aria-hidden="true"
    >{#if children}{@render children()}{:else}{segment.text}{/if}</span
  >
{:else}
  <input
    type="text"
    inputmode={segment.type === "dayPeriod" ? "text" : "numeric"}
    readonly
    aria-label={segment.type}
    data-slot="date-input-segment"
    data-type={segment.type}
    placeholder={segment.placeholder}
    value={segment.text}
    disabled={scope?.disabled() === true ? true : undefined}
    {@attach register}
    onkeydown={(event) => scope?.keydown(segment, event)}
    {...rest}
  />
{/if}
