import { useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { entityZones, selection } from "@bevelo/dnd/dom";
import type { EntityZoneRank } from "@bevelo/dnd/entities";
import { useDnd, useDragItem, useDropZone, type Dnd } from "@bevelo/react/dnd";
import { applyBoard, boardText, label, type Columns } from "../shared";

const GROUPS: Columns = {
  todo: ["task-1", "task-2"],
  doing: ["task-3", "task-4"],
  done: ["task-5"],
};
const GROUP_IDS = ["todo", "doing", "done"] as const;
const SELECTED = ["task-2", "task-3"];
const ROW_ENTITY = { type: "collection-row", scope: "collection-1" } as const;
const GROUP_ENTITY = { type: "collection-group", scope: "collection-1" } as const;

const rank: EntityZoneRank = (source, target) =>
  source?.entity?.type === "collection-row" && target?.type === "collection-group" && target.scope === source.entity.scope ? 0 : null;

function Row({ dnd, id }: { readonly dnd: Dnd<"move">; readonly id: string }) {
  const item = useDragItem(dnd, id, { entity: ROW_ENTITY });
  return (
    <li ref={item.ref} data-key={id} className="e2e-row" data-selected={SELECTED.includes(id) ? "" : undefined}>
      <span ref={item.handleRef} {...item.attrs} data-handle="" className="e2e-handle" aria-label={"Move " + id}>
        ⠿
      </span>
      <span>{id}</span>
    </li>
  );
}

function Group({ dnd, id, rows }: { readonly dnd: Dnd<"move">; readonly id: string; readonly rows: readonly string[] }) {
  const zone = useDropZone(dnd, { id, items: rows, entity: GROUP_ENTITY });
  return (
    <section className="e2e-collection-group">
      <h3>{id}</h3>
      <ul ref={zone.ref} data-zone={id} className="e2e-zone e2e-column">
        {rows.map((row) => (
          <Row key={row} dnd={dnd} id={row} />
        ))}
      </ul>
    </section>
  );
}

function CollectionGroups() {
  const [groups, setGroups] = useState<Columns>(GROUPS);
  const plugins = useMemo(() => [entityZones({ rank, mainAxisOverflow: "sequence" }), selection(() => SELECTED)] as const, []);
  const dnd = useDnd({ plugins, label, onDrop: (result) => setGroups((current) => applyBoard(current, result)) });
  return (
    <>
      <div className="e2e-collection-groups">
        {GROUP_IDS.map((id) => (
          <Group key={id} dnd={dnd} id={id} rows={groups[id] ?? []} />
        ))}
      </div>
      <output data-state-text="">{boardText(groups)}</output>
    </>
  );
}

export function mount(root: HTMLElement): void {
  createRoot(root).render(<CollectionGroups />);
}
