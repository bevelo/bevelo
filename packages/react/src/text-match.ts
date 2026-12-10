/** @stable */
// Does this text match what the user typed? The four searching surfaces must
// agree, so the filters are declared once in @bevelo/core and re-exported here.
import { matchSegments } from "@bevelo/core";

export {
  defaultAutocompleteFilter,
  defaultCommandFilter,
  defaultOptionFilter,
  filterCommandGroups,
  fuzzyCommandFilter,
  filterOptions,
  filterSuggestions,
  fuzzyScore,
  matchSegments,
} from "@bevelo/core";
export type {
  AutocompleteFilter,
  CommandFilter,
  CommandMatch,
  MatchSegment,
} from "@bevelo/core";

export interface MatchRange {
  readonly start: number;
  readonly end: number;
}

/** The matched stretches of `text`, as offsets into the original string. */
export function matchRanges(
  text: string,
  query: string,
  _mode?: "contains" | "startsWith" | "fuzzy",
): MatchRange[] {
  let at = 0;
  const ranges: MatchRange[] = [];
  for (const segment of matchSegments(text, query)) {
    if (segment.match) {
      ranges.push({ start: at, end: at + segment.text.length });
    }
    at += segment.text.length;
  }
  return ranges;
}
