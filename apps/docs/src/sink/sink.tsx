import "./bento/bento.css";
import "./tiles/bevelo.css";
import { useMemo, useState } from "react";
import { Filter } from "./bento/filter";
import { tiles } from "./bento/registry";
import { Tile } from "./bento/tile";

type Mode = "any" | "all";

export function Sink() {
  const [selected, setSelected] = useState<string[]>([]);
  const [mode, setMode] = useState<Mode>("any");

  const chosen = useMemo(() => new Set(selected), [selected]);
  const matches = (tile: (typeof tiles)[number]) =>
    !selected.length
      ? true
      : mode === "all"
        ? selected.every((name) => tile.uses.includes(name))
        : tile.uses.some((name) => chosen.has(name));
  const shown = tiles.filter(matches);

  const toggle = (name: string, pressed: boolean) =>
    setSelected((current) =>
      pressed ? [...new Set([...current, name])] : current.filter((other) => other !== name),
    );

  return (
    <div className="sink">
      <h1 className="sr-only">Bevelo Kitchen Sink</h1>
      <main className="bento">
        {tiles.map((tile) => (
          <Tile
            key={tile.id}
            tile={tile}
            hidden={!matches(tile)}
            selected={chosen}
            onToggle={toggle}
          />
        ))}
      </main>
      <Filter
        selected={selected}
        onSelectedChange={setSelected}
        mode={mode}
        onModeChange={setMode}
        shown={shown.length}
      />
    </div>
  );
}
