// The Solid port of components/autocomplete/react/async.tsx (autocomplete-async): the same
// props and visible behaviour, using @bevelo/solid.
import { Autocomplete } from "@bevelo/solid";
import { createAsyncOptions } from "@bevelo/solid/async-options";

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

export function Example() {
  const results = createAsyncOptions(searchCities, { debounce: 200 });
  return (
    <Autocomplete
      label="City"
      showLabel
      items={results.items}
      filter={() => true}
      status={results.status}
      onInput={results.setQuery}
      statusText={(state) => (
        <>{state.loading ? "Searching…" : state.count ? `${state.count} ${state.count === 1 ? "city" : "cities"}` : ""}</>
      )}
      emptyText={(state) => <>No cities start with “{state.query}”.</>}
    />
  );
}
