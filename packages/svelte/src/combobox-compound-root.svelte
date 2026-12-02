<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import type { ChangeDetails, ComboboxCompoundApi, ComboboxFilterSpec } from "@bevelo/core";
  import type { ComboboxListData } from "./combobox-compound.svelte.js";

  /** Props of the composed combobox root. `value`, `open` and `inputValue` are bindable. */
  export interface ComboboxCompoundRootProps
    extends Omit<HTMLAttributes<HTMLDivElement>, "onchange" | "oninput" | "children"> {
    value?: string | readonly string[] | null | undefined;
    defaultValue?: string | readonly string[] | null | undefined;
    open?: boolean | undefined;
    defaultOpen?: boolean | undefined;
    inputValue?: string | undefined;
    defaultQuery?: string | undefined;
    multiple?: boolean | undefined;
    maxSelected?: number | undefined;
    allowCustomValue?: boolean | undefined;
    disabled?: boolean | undefined;
    readOnly?: boolean | undefined;
    loop?: boolean | undefined;
    label?: string | undefined;
    status?: string | undefined;
    items?: ComboboxListData | undefined;
    emptyItems?: ComboboxListData | undefined;
    itemToLabel?: ((value: string) => string) | undefined;
    filter?: ComboboxFilterSpec | undefined;
    onChange?: ((value: never, details: ChangeDetails<string>) => void) | undefined;
    onOpenChange?: ((open: boolean, details: ChangeDetails<string>) => void) | undefined;
    onInput?: ((text: string) => void) | undefined;
    onHighlight?: ((value: string | undefined, details: { readonly index: number }) => void) | undefined;
    children?: Snippet | undefined;
  }
</script>

<script lang="ts">
  // The composed root: creates the shared object, gives it to the parts through
  // context and renders the root element that handles the field's keys.
  import { onDestroy } from "svelte";
  import { createComboboxCompound, createDetails } from "@bevelo/core";
  import type { ComboboxReport } from "@bevelo/core";
  import { createTracker, setComboboxScope } from "./combobox-compound.svelte.js";

  let {
    value = $bindable(),
    open = $bindable(),
    inputValue = $bindable(),
    defaultValue,
    defaultOpen,
    defaultQuery,
    multiple,
    maxSelected,
    allowCustomValue,
    disabled,
    readOnly,
    loop,
    label,
    status,
    items,
    emptyItems,
    itemToLabel,
    filter,
    onChange,
    onOpenChange,
    onInput,
    onHighlight,
    children,
    ...rest
  }: ComboboxCompoundRootProps = $props();

  // Every report writes the bindable field, so a `bind:` host follows it and
  // a plain prop is replaced locally until the host passes a new one.
  const tracker = createTracker();
  const onReport = (report: ComboboxReport): void => {
    switch (report.kind) {
      case "value": {
        const next = multiple === true ? [...report.values] : report.values[0];
        value = next;
        onChange?.(next as never, createDetails({ reason: report.reason, source: "programmatic" }));
        break;
      }
      case "open":
        open = report.open;
        onOpenChange?.(report.open, createDetails({ reason: report.reason, source: "programmatic" }));
        break;
      case "query":
        inputValue = report.query;
        onInput?.(report.query);
        break;
      case "highlight":
        onHighlight?.(report.value, { index: report.index });
        break;
    }
  };
  const uid = $props.id();
  const compound = createComboboxCompound({
    id: `bevelo-combobox-${uid}`,
    init: { defaultValue: value ?? defaultValue, defaultOpen: open ?? defaultOpen, defaultQuery, multiple, itemToLabel },
    read: () => ({
      value,
      open,
      inputValue,
      multiple,
      maxSelected,
      allowCustomValue,
      disabled,
      readOnly,
      loop,
      itemToLabel,
      filter,
    }),
    onReport,
  });
  onDestroy(compound.subscribe(tracker.bump));
  $effect(() => {
    void [value, open, inputValue, disabled, readOnly, multiple, maxSelected];
    tracker.bump();
  });

  let root: HTMLDivElement | undefined = $state();
  const handle = compound.api(() => root?.ownerDocument.getElementById(compound.inputId)?.focus());

  /** The imperative surface: open, set and read the value, set the query, focus. */
  export function api(): ComboboxCompoundApi {
    return handle;
  }

  setComboboxScope({
    compound,
    track: tracker.track,
    status: () => status ?? "idle",
    items: () => (compound.query().trim() === "" && emptyItems !== undefined ? emptyItems : (items ?? [])),
  });
</script>

<div
  bind:this={root}
  data-slot="combobox"
  aria-label={label || undefined}
  data-disabled={disabled ? "" : undefined}
  data-readonly={readOnly ? "" : undefined}
  {...rest}
  onkeydown={(event) => {
    if (compound.key(event.key)) event.preventDefault();
    (rest.onkeydown as ((event: KeyboardEvent) => void) | undefined)?.(event);
  }}
>
  {@render children?.()}
</div>
