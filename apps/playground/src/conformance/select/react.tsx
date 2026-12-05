// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import type { ListData } from "@bevelo/react/listbox";
import {
  createSelectController,
  Select,
  SelectClear,
  SelectContent,
  SelectEmpty,
  SelectGroup,
  SelectGroupLabel,
  SelectInput,
  SelectItem,
  SelectItemIndicator,
  SelectItemText,
  SelectLabel,
  SelectList,
  SelectSelectAll,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@bevelo/react/select";
import * as React from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { onItemsChange } from "../../../../../e2e/conformance/fixtures/items";
import { changedItems, selectFixture as f, selectOptions } from "../../../../../e2e/conformance/fixtures/select";
import "../combobox/styles.css";

const controller = createSelectController();

type Entry = { value: string; label: string; disabled?: boolean | undefined };

function serializeForm(form: HTMLFormElement): string {
  return new URLSearchParams(new FormData(form) as unknown as Record<string, string>).toString();
}

function Item({ value, label, disabled }: Entry) {
  return (
    <SelectItem className="item" value={value} disabled={disabled}>
      <SelectItemText>{label}</SelectItemText>
      <SelectItemIndicator className="indicator">✓</SelectItemIndicator>
    </SelectItem>
  );
}

// The list's data, rendered like the composed list: items with their check,
// groups with their labels, and separators.
function DataItems({ items }: { items: ListData }): React.ReactNode {
  return items.map((entry, index) => {
    if (typeof entry === "string") {
      return <Item key={entry} value={entry} label={entry} />;
    }
    if ("value" in entry) {
      return <Item key={entry.value} value={entry.value} label={entry.label ?? entry.value} disabled={entry.disabled} />;
    }
    if (entry.type === "separator") {
      return <SelectSeparator key={`separator-${index}`} className="separator" />;
    }
    return (
      <SelectGroup key={entry.label}>
        <SelectGroupLabel className="label">{entry.label}</SelectGroupLabel>
        <DataItems items={entry.items} />
      </SelectGroup>
    );
  });
}

// What the list holds: the items, grouped with ?grouped, each group with its
// own select-all row with ?select-all.
function renderItems({ list, grouped, selectAll }: { list: Entry[]; grouped: boolean; selectAll: boolean }) {
  if (!grouped) {
    return list.map((item) => <Item key={item.value} {...item} />);
  }
  return f.groups.map((group, index) => (
    <React.Fragment key={group.label}>
      {index > 0 && <SelectSeparator className="separator" />}
      <SelectGroup>
        <SelectGroupLabel className="label">{group.label}</SelectGroupLabel>
        {selectAll && (
          <SelectSelectAll className="item">
            {f.selectAll} {group.label}
          </SelectSelectAll>
        )}
        {group.items.map((item) => (
          <Item key={item.value} {...item} />
        ))}
      </SelectGroup>
    </React.Fragment>
  ));
}

// ?wrapped renders the data list through a content part wrapped in a
// component of the app's own, as a styled layer does. The select renders it
// and no list of its own.
function StyledContent() {
  return <SelectContent className="popup list-popup" />;
}

function Fixture() {
  const params = new URLSearchParams(location.search);
  const wrapped = params.has("wrapped");
  // ?flushed filters the list itself, in a search field's onChange that renders at once.
  const flushed = params.has("flushed");
  const [query, setQuery] = React.useState("");
  const {
    fieldset,
    field: _field,
    grouped,
    cancel,
    align,
    long: _long,
    container,
    search,
    selectAll,
    recent,
    max,
    presentation: _presentation,
    modal: _modal,
    ...options
  } = selectOptions() as ReturnType<typeof selectOptions> & { presentation?: unknown; modal?: unknown };
  const [action, setAction] = React.useState("");
  const [submitted, setSubmitted] = React.useState("");
  const [list, setList] = React.useState<Entry[]>(f.items);
  React.useEffect(() => onItemsChange(changedItems, setList), []);
  const shown = flushed ? list.filter((item) => item.label.toLowerCase().includes(query.toLowerCase())) : list;
  const data = recent || wrapped;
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
          <Select
            {...options}
            name={f.name}
            placeholder={f.placeholder}
            controller={controller}
            container={container}
            options={data ? list : undefined}
            {...(flushed && { filter: false })}
            emptyOptions={recent ? f.recent : undefined}
            onChange={(value, details) => {
              if (cancel) {
                return details.cancel();
              }
              setAction(`value:${Array.isArray(value) ? value.join(",") : String(value)}`);
            }}
          >
            <SelectLabel className="label">{f.label}</SelectLabel>
            <SelectTrigger className="trigger">
              <SelectValue className="value" maxLabels={max} />
              <span aria-hidden="true">▾</span>
            </SelectTrigger>
            <SelectClear>{f.clear}</SelectClear>
            {wrapped ? (
              <StyledContent />
            ) : search ? (
              <SelectContent className="popup list-popup" alignItemWithTrigger={align}>
                <SelectInput
                  className="input"
                  aria-label={f.search}
                  render={
                    flushed ? (
                      <input
                        value={query}
                        onChange={(event) => {
                          const next = event.currentTarget.value;
                          flushSync(() => setQuery(next));
                        }}
                      />
                    ) : undefined
                  }
                />
                <SelectEmpty className="empty">{f.empty}</SelectEmpty>
                <SelectList>
                  {(state) => (
                    <>
                      {selectAll && !grouped && <SelectSelectAll className="item">{f.selectAll}</SelectSelectAll>}
                      {data ? <DataItems items={state.items} /> : renderItems({ list: shown, grouped, selectAll })}
                    </>
                  )}
                </SelectList>
              </SelectContent>
            ) : (
              <SelectContent className="popup list-popup" alignItemWithTrigger={align}>
                {selectAll && !grouped && <SelectSelectAll className="item">{f.selectAll}</SelectSelectAll>}
                {renderItems({ list, grouped, selectAll })}
              </SelectContent>
            )}
          </Select>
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
      <button onClick={() => controller.open()}>Open with controller</button>
    </div>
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
