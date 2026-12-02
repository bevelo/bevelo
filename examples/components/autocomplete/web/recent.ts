import "@bevelo/web/elements/autocomplete";
import { UiAutocompleteElement } from "@bevelo/web/elements/autocomplete";
import type { AutocompleteItem } from "@bevelo/web/elements/autocomplete";

const recent = ["react hooks", "tailwind grid", "web components", "vue v-model"];
const topics = [...recent, "react server components", "tailwind colors", "vue router"];

export function mount(root: HTMLElement) {
  const field = new UiAutocompleteElement();
  field.label = "Search docs";
  field.renderEmpty = () => "No topics found.";
  field.renderOption = (_option, state) =>
    state.segments.map((segment) => {
      if (!segment.match) return segment.text;
      const mark = document.createElement("mark");
      mark.textContent = segment.text;
      return mark;
    });
  const host = field as unknown as { items: AutocompleteItem[]; emptyItems: AutocompleteItem[] };
  host.items = topics;
  host.emptyItems = [{ type: "group", label: "Recent searches", items: recent }];
  root.append(field);
}
