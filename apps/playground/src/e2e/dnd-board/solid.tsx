import { createSignal, For } from "solid-js";
import { render } from "solid-js/web";
import { boardZones, clonePreview, operations, selection } from "@bevelo/dnd/dom";
import { createDragDrop, createDragItem, createDropZone, type Dnd } from "@bevelo/solid/dnd";
import { altCopies, applyBoard, BOARD, boardText, label, type Columns } from "../shared";

type Op = "move" | "copy";

function Card(props: { readonly dnd: Dnd<Op>; readonly id: string; readonly selected: boolean; readonly toggle: (id: string) => void }) {
  const item = createDragItem(props.dnd, () => props.id);
  return (
    <li ref={item.ref} data-key={props.id} data-selected={props.selected ? "" : undefined} class="e2e-row" onClick={() => props.toggle(props.id)}>
      <span ref={item.handleRef} {...item.attrs()} data-handle="" class="e2e-handle" aria-label={"Move " + props.id}>
        ⠿
      </span>
      <span>{props.id}</span>
    </li>
  );
}

function Column(props: { readonly dnd: Dnd<Op>; readonly id: string; readonly cards: readonly string[]; readonly selected: ReadonlySet<string>; readonly toggle: (id: string) => void }) {
  const zone = createDropZone(props.dnd, () => ({ id: props.id, items: props.cards }));
  return (
    <ul ref={zone.ref} data-zone={props.id} data-operation={zone.operation() ?? undefined} class="e2e-zone e2e-column" aria-label={props.id}>
      <For each={props.cards}>{(card) => <Card dnd={props.dnd} id={card} selected={props.selected.has(card)} toggle={props.toggle} />}</For>
    </ul>
  );
}

function Board() {
  const [columns, setColumns] = createSignal<Columns>(BOARD);
  const [selected, setSelected] = createSignal<ReadonlySet<string>>(new Set());
  const plugins = [boardZones(), operations<Op>(["move", "copy"]), selection(() => selected())] as const;
  const dnd = createDragDrop(() => ({
    plugins,
    label,
    preview: clonePreview,
    policy: altCopies,
    onDrop: (result) => {
      setColumns((current) => applyBoard(current, result));
      setSelected(new Set<string>());
    },
  }));
  const toggle = (id: string): void =>
    setSelected((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  return (
    <>
      <For each={Object.keys(columns())}>{(id) => <Column dnd={dnd} id={id} cards={columns()[id] ?? []} selected={selected()} toggle={toggle} />}</For>
      <output data-state-text="">{boardText(columns())}</output>
    </>
  );
}

export function mount(root: HTMLElement): void {
  render(() => <Board />, root);
}
