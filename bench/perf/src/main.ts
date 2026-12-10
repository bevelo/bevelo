// Loads the fixture `?f=<name>` names and mounts it. Each fixture is its own chunk, so a page
// parses only the library it measures.

import { start } from "./harness";
import type { Fixture } from "./harness";

const fixtures: Record<string, () => Promise<{ mount: Fixture }>> = {
  "dnd-list/bevelo": () => import("./fixtures/dnd-list-bevelo"),
  "dnd-list/dndkit": () => import("./fixtures/dnd-list-dndkit"),
  "dnd-list/axis": () => import("./fixtures/dnd-list-axis"),
  "dnd-editor/tree": () => import("./fixtures/dnd-editor-tree"),
  "dnd-editor/blocks": () => import("./fixtures/dnd-editor-blocks"),
  "dnd-board/bevelo": () => import("./fixtures/dnd-board-bevelo"),
  "dnd-board/dndkit": () => import("./fixtures/dnd-board-dndkit"),
  "dnd-virtual/bevelo": () => import("./fixtures/dnd-virtual-bevelo"),
  "dnd-virtual/dndkit": () => import("./fixtures/dnd-virtual-dndkit"),
  "virtual/bevelo": () => import("./fixtures/virtual-bevelo"),
  "virtual/tanstack": () => import("./fixtures/virtual-tanstack"),
  "chat/bevelo": () => import("./fixtures/chat-bevelo"),
  "chat/tanstack": () => import("./fixtures/chat-tanstack"),
  "presence/bevelo": () => import("./fixtures/presence-bevelo"),
  "presence/motion": () => import("./fixtures/presence-motion"),
};

const params = new URLSearchParams(location.search);
const name = params.get("f") ?? "";
const load = fixtures[name];
if (load === undefined) throw new Error(`unknown fixture "${name}"`);
const { mount } = await load();
void start(mount, params);
