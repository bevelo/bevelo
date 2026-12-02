import { tiles as beveloTiles } from "../tiles/bevelo";
import type { TaggedTile } from "./types";

export const kindOf = (name: string) =>
  /^use[A-Z]/.test(name) ? "hook" : /^[A-Z]/.test(name) ? "component" : "helper";

export const tiles: TaggedTile[] = beveloTiles;
export const groupOf = new Map<string, string>(
  tiles.map((tile) => [tile.id, tile.id.split("-")[0] ?? "bevelo"]),
);
