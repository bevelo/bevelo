import { useState } from "react";
import { Autocomplete } from "@ui-kit/react";
import type { ComponentDoc } from "../types";

const fruits = ["Apple", "Apricot", "Banana", "Blueberry", "Cherry", "Date"];

export const doc: ComponentDoc = {
  name: "autocomplete",
  title: "Autocomplete",
  description:
    "A text field with a suggestion list, for a value the host already holds as plain strings. Focus stays in the input and the highlighted suggestion is published through aria-activedescendant, so the field remains one control.",
  spec: "APG: Combobox (list autocomplete)",
  keyboard: [
    {
      keys: "ArrowDown",
      does: "Opens the popup if needed and moves the highlight to the next suggestion, clamping at the last row.",
    },
    {
      keys: "ArrowUp",
      does: "Moves the highlight to the previous suggestion, or to the last row when nothing is highlighted.",
    },
    {
      keys: "Home",
      does: "Highlights the first suggestion and opens the popup; it does not move the text caret.",
    },
    {
      keys: "End",
      does: "Highlights the last suggestion and opens the popup.",
    },
    {
      keys: "Enter",
      does: "Chooses the highlighted suggestion, commits its value and closes the popup. With nothing highlighted it does nothing.",
    },
    {
      keys: "Escape",
      does: "Closes the popup and leaves the committed value alone.",
    },
    {
      keys: "Tab",
      does: "Leaves the field; losing focus closes the popup.",
    },
  ],
  notes: [
    "Text and value are separate facts. Typing reports onQueryChange, choosing reports onValueChange, and after a choice the search text opens up so reopening shows every option instead of the one just picked.",
    "value and query are controlled independently, the way dialog's open is. With a controlled query the host decides what the field shows after a choice; update query in onValueChange to keep the field in step.",
    "Home and End always act on the suggestion list, even while the popup is closed, and open it. They never move the text caret.",
    "The popup is a sibling of the input, not portalled, so an ancestor with overflow: hidden clips it.",
    "Ids are generated per instance; label names both the input and the listbox. disabled blocks typing, opening and choosing.",
    "loading replaces the rows with a role=status row, and a filter result of no rows renders a status row reading No suggestions.",
  ],
  examples: [
    {
      id: "autocomplete-basic",
      title: "Basic",
      description:
        "Type a letter to filter, then choose a suggestion with the pointer or Enter. The log shows the committed value, not the text.",
      render() {
        const [log, setLog] = useState("nothing chosen yet");
        return (
          <div className="stack">
            <Autocomplete label="Fruit" options={fruits} onValueChange={setLog} />
            <p data-log>{log}</p>
          </div>
        );
      },
    },
    {
      id: "autocomplete-controlled",
      title: "Controlled text and value",
      description:
        "Both query and value are held here. Choosing a suggestion reports the value, and the host writes it back into the query so the field and the list agree on the next search.",
      render() {
        const [query, setQuery] = useState("a");
        const [value, setValue] = useState("");
        return (
          <div className="stack">
            <Autocomplete
              label="Fruit"
              options={fruits}
              query={query}
              onQueryChange={setQuery}
              value={value}
              onValueChange={(next) => {
                setValue(next);
                setQuery(next);
              }}
            />
            <p className="muted">
              query: {query === "" ? "empty" : query} / value: {value === "" ? "empty" : value}
            </p>
          </div>
        );
      },
    },
    {
      id: "autocomplete-filter",
      title: "Custom filter",
      description:
        "filter replaces the default case-insensitive substring match. This one keeps suggestions that start with the text, so typing b shows no Apricot or Blueberry but does show Banana.",
      render() {
        return (
          <Autocomplete
            label="Fruit"
            options={fruits}
            filter={(option, query) => option.toLowerCase().startsWith(query.toLowerCase())}
          />
        );
      },
    },
    {
      id: "autocomplete-disabled",
      title: "Disabled",
      description:
        "disabled closes the field to typing, focus and selection, and marks the input aria-disabled. defaultValue fills both the text and the value without the host controlling either.",
      render() {
        return <Autocomplete label="Country" options={["Portugal", "Spain"]} defaultValue="Portugal" disabled />;
      },
    },
    {
      id: "autocomplete-loading",
      title: "Loading",
      description:
        "While loading is true the open popup shows one status row instead of suggestions. Focus the field to open it; the rows return when loading is false.",
      render() {
        return <Autocomplete label="City" options={[]} loading />;
      },
    },
  ],
};
