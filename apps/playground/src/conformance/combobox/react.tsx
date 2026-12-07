// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import { useAsyncOptions } from "@bevelo/react/async-options";
import {
  Combobox,
  ComboboxChip,
  ComboboxChipRemove,
  ComboboxChips,
  ComboboxChipsOverflow,
  ComboboxClear,
  ComboboxContent,
  ComboboxCreate,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxGroupLabel,
  ComboboxInput,
  ComboboxItem,
  ComboboxItemIndicator,
  ComboboxItemText,
  ComboboxLabel,
  ComboboxList,
  ComboboxSelectAll,
  ComboboxSeparator,
  ComboboxStatus,
  ComboboxTrigger,
  ComboboxValue,
} from "@bevelo/react/combobox";
import type { ListData } from "@bevelo/react/listbox";
import * as React from "react";
import { createRoot } from "react-dom/client";
import {
  cancelsValue,
  changedItems,
  comboboxFixture as f,
  comboboxOptions,
  createDelay,
  searchCountries,
  searchCountryPages,
} from "../../../../../e2e/conformance/fixtures/combobox";
import { onItemsChange } from "../../../../../e2e/conformance/fixtures/items";
import "./styles.css";

type Entry = { value: string; label: string; keywords?: string[]; disabled?: boolean };

function serializeForm(form: HTMLFormElement): string {
  return new URLSearchParams(new FormData(form) as unknown as Record<string, string>).toString();
}

function Item({ value, label, keywords, disabled, highlight }: Entry & { highlight: boolean }) {
  return (
    <ComboboxItem className="item" value={value} label={label} keywords={keywords} disabled={disabled}>
      {highlight ? <ComboboxItemText>{label}</ComboboxItemText> : label}
      <ComboboxItemIndicator className="indicator">✓</ComboboxItemIndicator>
    </ComboboxItem>
  );
}

// The list's data, rendered like the composed list: items with their check, and groups with their labels.
function DataItems({ items, highlight }: { items: ListData; highlight: boolean }): React.ReactNode {
  return items.map((entry, index) => {
    if (typeof entry === "string") {
      return <Item key={entry} value={entry} label={entry} highlight={highlight} />;
    }
    if ("value" in entry) {
      return <Item key={entry.value} {...(entry as Entry)} highlight={highlight} />;
    }
    if (entry.type === "separator") {
      return <ComboboxSeparator key={`separator-${index}`} />;
    }
    return (
      <ComboboxGroup key={entry.label}>
        <ComboboxGroupLabel className="label">{entry.label}</ComboboxGroupLabel>
        <DataItems items={entry.items} highlight={highlight} />
      </ComboboxGroup>
    );
  });
}

function Fixture() {
  const {
    fieldset,
    grouped,
    create,
    slow,
    async,
    late,
    container,
    highlight,
    recent,
    selectAll,
    overflow,
    pages,
    nostatus,
    summary,
    labelsFromItems,
    cancel,
    multiple,
    defaultValue,
    maxSelected,
    required,
    readOnly,
    disabled,
    autoHighlight,
    modal: _modal,
    presentation: _presentation,
  } = comboboxOptions() as ReturnType<typeof comboboxOptions> & { modal?: false; presentation?: string };
  const [action, setAction] = React.useState("");
  const [submitted, setSubmitted] = React.useState("");
  const [created, setCreated] = React.useState<Entry[]>([]);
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
  const remote = useAsyncOptions(pages ? searchCountryPages : searchCountries, { immediate: async || pages });
  const fromData = async || pages || recent;
  const items: ListData = async || pages ? remote.items : [...list, ...created];
  const onCreate = async (query: string) => {
    setAction(`create:${query}`);
    await createDelay(slow);
    setCreated((entries) => [...entries, { value: query.toLowerCase(), label: query }]);
  };
  const labels = new Map([...f.items, ...list, ...created].map((item) => [item.value, item.label]));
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
        <Wrap fieldset={fieldset}>
          <Combobox
            multiple={multiple}
            {...(defaultValue === undefined ? {} : { defaultValue })}
            {...(maxSelected === undefined ? {} : { maxSelected })}
            required={required}
            readOnly={readOnly}
            disabled={disabled}
            autoHighlight={autoHighlight}
            name={f.name}
            container={container}
            items={late ? (arrived ? items : undefined) : fromData ? items : undefined}
            emptyItems={recent ? f.recent : undefined}
            filter={async || pages ? false : undefined}
            status={async || pages ? remote.status : undefined}
            onLoadMore={pages && remote.hasMore ? remote.loadMore : undefined}
            itemToLabel={labelsFromItems ? undefined : (value: string) => labels.get(value) ?? value}
            onChange={(value: string | string[] | null | undefined, details: { cancel(): void }) => {
              if (cancelsValue(value, cancel)) {
                details.cancel();
                return;
              }
              setAction(`value:${Array.isArray(value) ? value.join(",") : String(value)}`);
            }}
            onInput={(query: string) => {
              if (async || pages) remote.setQuery(query);
            }}
          >
            <ComboboxLabel className="label">{f.label}</ComboboxLabel>
            {multiple ? (
              <ComboboxChips className={overflow ? "chips chips-line" : "chips"}>
                <Chips labels={labels} />
                {overflow && <ComboboxChipsOverflow className="chips-overflow" />}
                <ComboboxInput className="input" />
              </ComboboxChips>
            ) : (
              <ComboboxInput className="input" />
            )}
            {summary !== undefined && (
              <output aria-label={f.summary}>
                <ComboboxValue maxLabels={summary} />
              </output>
            )}
            <ComboboxTrigger aria-label={f.trigger}>▾</ComboboxTrigger>
            <ComboboxClear>{f.clear}</ComboboxClear>
            {late ? (
              <ComboboxContent className="popup list-popup" />
            ) : (
              <ComboboxContent className={pages ? "popup list-popup list-short" : "popup list-popup"}>
                {!nostatus && (
                  <ComboboxStatus className="status">
                    {(state) => (state.loading && !pages ? "Loading…" : "")}
                  </ComboboxStatus>
                )}
                <ComboboxEmpty className="empty">{f.empty}</ComboboxEmpty>
                {fromData ? (
                  <ComboboxList>
                    {(state) => (
                      <>
                        {selectAll && <ComboboxSelectAll className="item">{f.selectAll}</ComboboxSelectAll>}
                        <DataItems items={state.items} highlight={highlight} />
                        {create && <ComboboxCreate className="item" onCreate={onCreate} />}
                      </>
                    )}
                  </ComboboxList>
                ) : (
                  <ComboboxList>
                    {selectAll && !grouped && <ComboboxSelectAll className="item">{f.selectAll}</ComboboxSelectAll>}
                    {grouped
                      ? f.groups.map((group) => (
                          <ComboboxGroup key={group.label}>
                            <ComboboxGroupLabel className="label">{group.label}</ComboboxGroupLabel>
                            {selectAll && (
                              <ComboboxSelectAll className="item">
                                {f.selectAll} {group.label}
                              </ComboboxSelectAll>
                            )}
                            {group.items.map((item) => (
                              <Item key={item.value} {...item} highlight={highlight} />
                            ))}
                          </ComboboxGroup>
                        ))
                      : [...list, ...created].map((item) => <Item key={item.value} {...item} highlight={highlight} />)}
                    {create && <ComboboxCreate className="item" onCreate={onCreate} />}
                  </ComboboxList>
                )}
              </ComboboxContent>
            )}
          </Combobox>
        </Wrap>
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

// One chip per selected value.
function Chips({ labels }: { labels: Map<string, string> }) {
  return (
    <ComboboxValue>
      {({ value }) =>
        (value as string[]).map((item) => (
          <ComboboxChip key={item} className="chip" value={item}>
            {labels.get(item) ?? item}
            <ComboboxChipRemove aria-label={`Remove ${labels.get(item) ?? item}`}>×</ComboboxChipRemove>
          </ComboboxChip>
        ))
      }
    </ComboboxValue>
  );
}

// A disabled fieldset around the control, with ?fieldset.
function Wrap({ fieldset, children }: { fieldset: boolean; children: React.ReactNode }) {
  return fieldset ? <fieldset disabled>{children}</fieldset> : <>{children}</>;
}

export function mount(root: HTMLElement): void {
  createRoot(root).render(
    <React.StrictMode>
      <Fixture />
    </React.StrictMode>,
  );
}
