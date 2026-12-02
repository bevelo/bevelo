import "@bevelo/web/elements/autocomplete";
import { UiAutocompleteElement } from "@bevelo/web/elements/autocomplete";
import { createAsyncOptionsLoader } from "@bevelo/web/async-options";

const cities = [
  "Amsterdam", "Athens", "Barcelona", "Berlin", "Boston", "Brussels", "Buenos Aires", "Cairo", "Chicago",
  "Copenhagen", "Dublin", "Lisbon", "London", "Los Angeles", "Madrid", "Paris", "Prague", "Rome", "Seoul", "Tokyo",
];

function searchCities(query: string, { signal }: { signal: AbortSignal }) {
  return new Promise<string[]>((resolve, reject) => {
    const timer = setTimeout(() => {
      const needle = query.trim().toLowerCase();
      resolve(cities.filter((city) => city.toLowerCase().startsWith(needle)));
    }, 300);
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    });
  });
}

export function mount(root: HTMLElement) {
  const field = new UiAutocompleteElement();
  field.label = "City";
  field.showLabel = true;
  field.filter = () => true;
  field.renderStatus = (state) =>
    state.loading ? "Searching…" : state.count ? `${state.count} ${state.count === 1 ? "city" : "cities"}` : "";
  field.renderEmpty = (state) => `No cities start with “${state.query}”.`;
  const loader = createAsyncOptionsLoader(searchCities, {
    debounce: 200,
    onChange: (state) => {
      (field as unknown as { items: string[] }).items = [...state.items];
      field.setAttribute("status", state.status);
    },
  });
  field.addEventListener("bevelo-input", (event) => loader.setQuery((event as CustomEvent<string>).detail));
  root.append(field);
}
