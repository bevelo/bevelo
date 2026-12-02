// The Solid port of components/autocomplete/react/recent.tsx (autocomplete-recent): the same
// props and visible behaviour, using @bevelo/solid.
import { For } from "solid-js";
import { Autocomplete } from "@bevelo/solid";

const recent = ["react hooks", "tailwind grid", "web components", "vue v-model"];
const topics = [...recent, "react server components", "tailwind colors", "vue router"];
const recentSearches = [{ type: "group" as const, label: "Recent searches", items: recent }];

export function Example() {
  return (
    <Autocomplete
      label="Search docs"
      items={topics}
      emptyItems={recentSearches}
      emptyText="No topics found."
      item={(row) => (
        <For each={row.segments}>{(segment) => (segment.match ? <mark>{segment.text}</mark> : segment.text)}</For>
      )}
    />
  );
}
