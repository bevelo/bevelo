// Does this text match what the user typed? The four searching surfaces must
// agree, so the filters are declared once in @bevelo/core and re-exported here.
export {
  defaultAutocompleteFilter,
  defaultCommandFilter,
  defaultOptionFilter,
  filterCommandGroups,
  fuzzyCommandFilter,
  filterOptions,
  filterSuggestions,
} from "@bevelo/core";
export type { AutocompleteFilter, CommandFilter, CommandMatch } from "@bevelo/core";
