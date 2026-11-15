// The sink's filter, ported from the reference's app/sink/bento/filter.tsx.
//
// The reference filtered tiles by the primitives each one uses (a generated
// uses list) with an any/all mode. This kit's tiles carry a hand-written uses
// list instead, so the same control filters on two axes at once:
//
//   - family: the seven chips, one per family, multiple at a time;
//   - keyword: free text matched against the tile's id, title, blurb, family and
//     uses names, with the any/all mode deciding between "some word" and "every
//     word".
//
// Structure follows the reference: one bar with the chips, the search field, the
// match mode, a live count and a clear button. The reference collapsed the chips
// into a panel behind a trigger; the kit's Collapsible renders description
// children rather than React content, so the chips stay visible and the panel is
// gone. That is the one structural change.

import { Button, Input, SegmentedControl, ToggleGroup } from "@ui-kit/react";
import type { Tile } from "./tiles";

/** What the filter is looking for. One object so the page and the grid agree. */
export interface TileMatchOptions {
  query: string;
  families: readonly string[];
  mode: "any" | "all";
}

/** The words a tile can be found by: its names, not its prose alone. */
function haystack(tile: Tile): string {
  return [tile.id, tile.title, tile.blurb, tile.family, ...tile.uses].join(" ").toLowerCase();
}

/**
 * Does one tile survive the filter? Family first (a tile has exactly one), then
 * the keyword against the tile's own names. An empty query keeps every tile in
 * the selected families, which is what makes the chips usable on their own.
 */
export function matches(tile: Tile, options: TileMatchOptions): boolean {
  if (options.families.length > 0 && !options.families.includes(tile.family)) {
    return false;
  }
  const words = options.query.toLowerCase().split(/\s+/).filter((word) => word !== "");
  if (words.length === 0) {
    return true;
  }
  const text = haystack(tile);
  return options.mode === "all"
    ? words.every((word) => text.includes(word))
    : words.some((word) => text.includes(word));
}

export interface FilterProps {
  /** The families, with the label the chips show. */
  families: readonly { id: string; label: string }[];
  /** How many tiles each family has, for the chip counts. */
  counts: ReadonlyMap<string, number>;
  selected: readonly string[];
  onSelectedChange: (names: string[]) => void;
  query: string;
  onQueryChange: (query: string) => void;
  mode: "any" | "all";
  onModeChange: (mode: "any" | "all") => void;
  /** Tiles currently shown, and the whole set, for the live count. */
  shown: number;
  total: number;
}

export function Filter({
  families,
  counts,
  selected,
  onSelectedChange,
  query,
  onQueryChange,
  mode,
  onModeChange,
  shown,
  total,
}: FilterProps) {
  return (
    <section className="sink-filter" aria-label="Filter tiles">
      <div className="sink-bar">
        <div className="sink-chips">
          <ToggleGroup
            label="Families"
            type="multiple"
            value={selected}
            items={families.map((family) => ({
              value: family.id,
              label: family.label + " " + (counts.get(family.id) ?? 0),
            }))}
            onValueChange={onSelectedChange}
          />
        </div>
        <div className="sink-search">
          <Input
            label="Find a tile"
            type="search"
            placeholder="Find a tile, or a component it uses"
            clearable
            value={query}
            onValueChange={onQueryChange}
          />
        </div>
        <div className="sink-mode">
          <SegmentedControl
            label="Match"
            value={mode}
            items={[
              { value: "any", label: "Any word" },
              { value: "all", label: "All words" },
            ]}
            onValueChange={(value) => {
              if (value === "any" || value === "all") {
                onModeChange(value);
              }
            }}
          />
        </div>
        <p className="sink-count" aria-live="polite">
          {shown === total ? total + " tiles" : shown + " of " + total + " tiles"}
        </p>
        {selected.length > 0 || query !== "" ? (
          <Button
            label="Clear"
            onPress={() => {
              onSelectedChange([]);
              onQueryChange("");
            }}
          />
        ) : null}
      </div>
    </section>
  );
}
