// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import { useAsyncOptions } from "@bevelo/react/async-options";
import {
  Autocomplete,
  AutocompleteClear,
  AutocompleteContent,
  AutocompleteEmpty,
  AutocompleteGroup,
  AutocompleteGroupLabel,
  AutocompleteInput,
  AutocompleteItem,
  AutocompleteItemText,
  AutocompleteLabel,
  AutocompleteList,
  AutocompleteSeparator,
  AutocompleteStatus,
  AutocompleteTrigger,
} from "@bevelo/react/autocomplete";
import type { ListData } from "@bevelo/react/listbox";
import * as React from "react";
import { createRoot } from "react-dom/client";
import {
  autocompleteFixture as f,
  autocompleteOptions,
  changedItems,
  searchFruits,
} from "../../../../../e2e/conformance/fixtures/autocomplete";
import { onItemsChange } from "../../../../../e2e/conformance/fixtures/items";
import "../combobox/styles.css";

type Entry = { value: string; label: string; keywords?: string[]; disabled?: boolean };

function serializeForm(form: HTMLFormElement): string {
  return new URLSearchParams(new FormData(form) as unknown as Record<string, string>).toString();
}

// The list's data, rendered like the composed list: items, and groups with their labels.
function DataItems({ items, highlight }: { items: ListData; highlight: boolean }): React.ReactNode {
  return items.map((entry, index) => {
    if (typeof entry === "string") {
      return <DataItem key={entry} value={entry} label={entry} highlight={highlight} />;
    }
    if ("value" in entry) {
      return <DataItem key={entry.value} {...(entry as Entry)} highlight={highlight} />;
    }
    if (entry.type === "separator") {
      return <AutocompleteSeparator key={`separator-${index}`} />;
    }
    return (
      <AutocompleteGroup key={entry.label}>
        <AutocompleteGroupLabel className="label">{entry.label}</AutocompleteGroupLabel>
        <DataItems items={entry.items} highlight={highlight} />
      </AutocompleteGroup>
    );
  });
}

function DataItem({ highlight, ...item }: Entry & { highlight: boolean }) {
  return (
    <AutocompleteItem className="item" {...item}>
      {highlight ? <AutocompleteItemText>{item.label}</AutocompleteItemText> : item.label}
    </AutocompleteItem>
  );
}

function Fixture() {
  const {
    fieldset,
    grouped,
    async,
    late,
    container,
    highlight,
    recent,
    nostatus,
    presentation: _presentation,
    ...options
  } = autocompleteOptions() as ReturnType<typeof autocompleteOptions> & { presentation?: string };
  const [action, setAction] = React.useState("");
  const [submitted, setSubmitted] = React.useState("");
  const remote = useAsyncOptions(searchFruits, { immediate: async });
  const [list, setList] = React.useState<Entry[]>(f.items);
  // With ?late, there are no items until the first change.
  const [arrived, setArrived] = React.useState(false);
  React.useEffect(
    () =>
      onItemsChange(changedItems, (items) => {
        setList(items);
        setArrived(true);
      }),
    [],
  );
  const items: ListData = async
    ? remote.items
    : grouped
      ? f.groups.map((group) => ({ type: "group" as const, label: group.label, items: group.items }))
      : list;
  const control = (
    <Autocomplete
      {...options}
      name={f.name}
      container={container}
      items={late ? (arrived ? items : undefined) : async || recent ? items : undefined}
      emptyItems={recent ? f.recent : undefined}
      filter={async ? false : undefined}
      status={async ? remote.status : undefined}
      onChange={(value, details) => {
        setAction(`value:${value}:${details.reason}`);
        if (async) {
          remote.setQuery(value);
        }
      }}
      onSubmit={(value) => setAction(`submit:${value}`)}
    >
      <AutocompleteLabel className="label">{f.label}</AutocompleteLabel>
      <AutocompleteInput className="input" />
      <AutocompleteTrigger aria-label={f.trigger}>▾</AutocompleteTrigger>
      <AutocompleteClear>{f.clear}</AutocompleteClear>
      {late ? (
        <AutocompleteContent className="popup list-popup" />
      ) : (
        <AutocompleteContent className="popup list-popup">
          {!nostatus && (
            <AutocompleteStatus className="status">{(state) => (state.loading ? "Loading…" : "")}</AutocompleteStatus>
          )}
          <AutocompleteEmpty className="empty">{f.empty}</AutocompleteEmpty>
          <AutocompleteList>
            {async || recent
              ? (state) => <DataItems items={state.items} highlight={highlight} />
              : grouped
                ? f.groups.map((group) => (
                    <AutocompleteGroup key={group.label}>
                      <AutocompleteGroupLabel className="label">{group.label}</AutocompleteGroupLabel>
                      {group.items.map((item) => (
                        <AutocompleteItem key={item.value} className="item" value={item.value} label={item.label}>
                          {item.label}
                        </AutocompleteItem>
                      ))}
                    </AutocompleteGroup>
                  ))
                : list.map((item) => (
                    <AutocompleteItem
                      key={item.value}
                      className="item"
                      value={item.value}
                      label={item.label}
                      keywords={item.keywords}
                      disabled={item.disabled}
                    >
                      {highlight ? <AutocompleteItemText>{item.label}</AutocompleteItemText> : item.label}
                    </AutocompleteItem>
                  ))}
          </AutocompleteList>
        </AutocompleteContent>
      )}
    </Autocomplete>
  );
  return (
    <div className="fixture">
      <button>Before</button>
      <form
        className="select-form"
        aria-label={f.formLabel}
        onSubmit={(event) => {
          event.preventDefault();
          setSubmitted(serializeForm(event.currentTarget));
        }}
      >
        {fieldset ? <fieldset disabled>{control}</fieldset> : control}
        <button type="submit">Submit</button>
        <button type="reset">Reset</button>
      </form>
      <button>After</button>
      <output role="status" aria-label="Last action">
        {action}
      </output>
      <output role="status" aria-label="Submitted">
        {submitted}
      </output>
    </div>
  );
}

export function mount(root: HTMLElement): void {
  createRoot(root).render(
    <React.StrictMode>
      <Fixture />
    </React.StrictMode>,
  );
}
