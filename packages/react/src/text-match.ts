// Does this text match what the user typed? The four searching surfaces must
// agree, so the filters are declared once in @ui-kit/core and re-exported here.
export {
  defaultAutocompleteFilter,
  defaultCommandFilter,
  defaultOptionFilter,
  filterCommandGroups,
  filterOptions,
  filterSuggestions,
} from "@ui-kit/core";
export type { AutocompleteFilter, CommandFilter, CommandMatch } from "@ui-kit/core";
